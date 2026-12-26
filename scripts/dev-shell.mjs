// 开发态桌面壳直连 Vite 热更新（零 jpackage / 零后端打包）。
//
// 链路：
//   ① 仅在壳 exe 缺失、Go 壳源码新于 exe 或传入 --rebuild-shell 时运行 `wails build`（约 3–4s）
//   ② 探测 127.0.0.1:17860（后端）与 127.0.0.1:5173（Vite），已运行则直接复用，否则按需拉起
//   ③ 注入 TRAILMIND_DEV_URL=http://127.0.0.1:5173 启动 Wails 壳，桌面窗口内毫秒级热刷新
//   ④ 关窗或 Ctrl+C 时仅清理本脚本拉起的子进程（不杀复用的外部服务）
//
// 关键纯函数单测见 scripts/test/dev-shell.test.mjs。
import { spawn, spawnSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { killProcessTree } from './lib/proc.mjs'
import { resolveBuildOutputPath } from './lib/shell-launcher.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const WAILS_DIR = path.join(ROOT, 'desktop', 'wails')

export const DEV_FRONTEND_URL = 'http://127.0.0.1:5173'
export const DEV_BACKEND_HEALTH_URL = 'http://127.0.0.1:17860/api/v1/health'

// —— 纯函数（单测覆盖）——

/**
 * 判定开发态壳 exe 是否需要重编：exe 不存在，或任一源码文件 mtime 新于 exe 时返回 true。
 */
export function needsShellBuild(shellExePath, sourceFiles, statFn = statSync) {
  let exeMtime
  try {
    exeMtime = statFn(shellExePath).mtimeMs
  } catch {
    return true
  }
  for (const file of sourceFiles) {
    let srcMtime
    try {
      srcMtime = statFn(file).mtimeMs
    } catch {
      continue
    }
    if (srcMtime > exeMtime) return true
  }
  return false
}

/** 构造开发直连模式壳环境变量（注入 TRAILMIND_DEV_URL）。 */
export function buildDevShellEnv(baseEnv, devUrl = DEV_FRONTEND_URL) {
  return {
    ...baseEnv,
    TRAILMIND_DEV_URL: devUrl,
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 轮询目标 URL 直到返回 HTTP < 500；超时抛错。 */
export async function waitForHttpReady(url, { timeoutMs = 120000, intervalMs = 500, fetchImpl = fetch } = {}) {
  const deadline = Date.now() + timeoutMs
  let lastErr = null
  while (Date.now() < deadline) {
    try {
      const res = await fetchImpl(url)
      if (res && typeof res.status === 'number' && res.status < 500) {
        return true
      }
      lastErr = new Error(`HTTP ${res?.status ?? 'unknown'}`)
    } catch (e) {
      lastErr = e
    }
    await sleep(intervalMs)
  }
  const detail = lastErr instanceof Error ? `（最后错误：${lastErr.message}）` : ''
  throw new Error(`等待服务就绪超时：${url}${detail}`)
}

// —— 编排 ——

function collectShellSources(wailsDir) {
  const files = [path.join(wailsDir, 'wails.json')]
  const scan = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === 'build' || entry.name === 'frontend') continue
        scan(full)
      } else if (entry.name.endsWith('.go') && !entry.name.endsWith('_test.go')) {
        files.push(full)
      }
    }
  }
  scan(wailsDir)
  return files
}

async function isHttpReady(url, timeoutMs = 800) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    return res.status < 500
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

function spawnService(command, cwd, label, ownedChildren) {
  console.log(`[dev:shell] 启动${label}：${command}`)
  const child = spawn(command, { cwd, shell: true, windowsHide: true, stdio: 'inherit' })
  ownedChildren.push(child)
  return child
}

async function cleanupOwned(ownedChildren) {
  await Promise.all(
    ownedChildren.map((c) => (c.pid && c.exitCode === null ? killProcessTree(c.pid) : Promise.resolve())),
  )
}

async function main() {
  const forceRebuild = process.argv.includes('--rebuild-shell')
  const shellExe = resolveBuildOutputPath(ROOT)
  const sources = collectShellSources(WAILS_DIR)

  if (forceRebuild || needsShellBuild(shellExe, sources)) {
    console.log(`[dev:shell] ${forceRebuild ? '强制重编' : '检测到壳缺失或源码更新'}：wails build（仅编 Go 壳，零 jpackage）`)
    const r = spawnSync('wails build', { cwd: WAILS_DIR, shell: true, stdio: 'inherit', windowsHide: true })
    if (r.status !== 0) process.exit(r.status ?? 1)
  } else {
    console.log('[dev:shell] 复用现有 Wails 壳产物（传入 --rebuild-shell 可强制重编）')
  }

  const ownedChildren = []
  let cleaning = false
  const shutdown = async (code = 0) => {
    if (cleaning) return
    cleaning = true
    if (ownedChildren.length > 0) {
      console.log('\n[dev:shell] 正在清理本脚本启动的开发服务…')
      await cleanupOwned(ownedChildren)
    }
    process.exit(code)
  }

  process.on('SIGINT', () => void shutdown(0))
  process.on('SIGTERM', () => void shutdown(0))

  try {
    const backendUp = await isHttpReady(DEV_BACKEND_HEALTH_URL)
    if (backendUp) {
      console.log(`[dev:shell] 复用已运行的后端：${DEV_BACKEND_HEALTH_URL}`)
    } else {
      spawnService('mvn spring-boot:run', path.join(ROOT, 'backend'), '后端', ownedChildren)
    }

    const frontendUp = await isHttpReady(DEV_FRONTEND_URL)
    if (frontendUp) {
      console.log(`[dev:shell] 复用已运行的 Vite：${DEV_FRONTEND_URL}`)
    } else {
      spawnService('npm run dev', path.join(ROOT, 'frontend'), 'Vite 前端', ownedChildren)
    }

    if (!backendUp) await waitForHttpReady(DEV_BACKEND_HEALTH_URL, { timeoutMs: 120000 })
    if (!frontendUp) await waitForHttpReady(DEV_FRONTEND_URL, { timeoutMs: 60000 })

    console.log(`[dev:shell] 启动桌面壳（直连 ${DEV_FRONTEND_URL}，改前端实时热刷新）：${shellExe}`)
    const shell = spawn(shellExe, [], {
      cwd: path.dirname(shellExe),
      env: buildDevShellEnv(process.env, DEV_FRONTEND_URL),
      stdio: 'inherit',
    })
    const code = await new Promise((resolve) => {
      shell.on('exit', (c) => resolve(c ?? 0))
      shell.on('error', (err) => {
        console.error(`[dev:shell] 启动壳失败：${err.message}`)
        resolve(1)
      })
    })
    await shutdown(code)
  } catch (err) {
    console.error(`[dev:shell] ${err instanceof Error ? err.message : String(err)}`)
    await shutdown(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main()
}
