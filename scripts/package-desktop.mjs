// 打包桌面端（C 档位：内嵌单文件 SQLite，彻底移除便携 MySQL 下载与组装）。
// 全流程：① build（前端+后端 jar）② 后端 app-image（jdeps→jlink→jpackage，复用 package-backend.mjs）
// ③ 复制图标 + wails build 出壳 exe ④ 组装 release/（壳 exe + 后端 app-image）。
// 前置：JDK 21+；Go + Wails + 64 位 mingw-w64（wails build 需 CGO）。
// 关键逻辑（纯函数）单测见 scripts/test/package-desktop.test.mjs。
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// —— 常量与纯函数（单测覆盖）——

// Wails 壳应用名，决定壳 exe 名。
export const SHELL_APP_NAME = 'TrailMind'

// Wails 壳图标位置（打包前从 branding/icon.ico 复制到此，wails build 读取它）。
export function resolveShellIcon(root) {
  return path.join(root, 'desktop', 'wails', 'build', 'windows', 'icon.ico')
}

// Wails 壳通用应用图标（同步覆盖内置默认 appicon.png，避免残留 Wails 默认图）。
export function resolveShellAppIconPng(root) {
  return path.join(root, 'desktop', 'wails', 'build', 'appicon.png')
}

export function resolveShellBuildDir(root) {
  return path.join(root, 'desktop', 'wails', 'build')
}

export function resolveShellExe(buildDir) {
  return path.join(buildDir, 'bin', `${SHELL_APP_NAME}.exe`)
}

export function resolveBackendAppImage(root) {
  return path.join(root, 'backend', 'target', 'trailmind-backend')
}

export function resolveMcpDir(root) {
  return path.join(root, 'mcp')
}

export function shouldCopyMcpEntry(src) {
  const norm = src.replace(/\\/g, '/')
  if (/\/mcp\/test(\/|$)/.test(norm)) return false
  if (norm.endsWith('.log') || norm.endsWith('.tmp')) return false
  return true
}

export function resolveReleaseDir(root) {
  return path.join(root, 'release')
}

// release 组装清单（相对 release 根）：壳 exe + 后端 app-image + mcp 服务（单文件 SQLite 运行期落 %APPDATA%\TrailMind\trailmind.db）。
export function buildReleaseLayout({ shellExe, backendAppImage, mcpDir }) {
  const items = [
    { from: shellExe, to: `${SHELL_APP_NAME}.exe`, isDir: false },
    { from: backendAppImage, to: 'trailmind-backend', isDir: true },
  ]
  if (mcpDir) items.push({ from: mcpDir, to: 'mcp', isDir: true, filter: shouldCopyMcpEntry })
  return items
}

// —— 编排 ——

function run(command, opts = {}) {
  console.log(`\n[package-desktop] ${command}`)
  const r = spawnSync(command, { shell: true, stdio: 'inherit', windowsHide: true, ...opts })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

function copyShellIcon() {
  const src = path.join(ROOT, 'branding', 'icon.ico')
  const dst = resolveShellIcon(ROOT)
  if (!existsSync(src)) {
    console.error(`[package-desktop] 缺少约定图标 ${src}（branding/icon.ico）`)
    process.exit(1)
  }
  mkdirSync(path.dirname(dst), { recursive: true })
  copyFileSync(src, dst)
  console.log(`[package-desktop] 图标已复制 ${path.relative(ROOT, src)} → ${path.relative(ROOT, dst)}`)

  const pngSrc = path.join(ROOT, 'branding', 'icon-256.png')
  const pngDst = resolveShellAppIconPng(ROOT)
  if (existsSync(pngSrc)) {
    mkdirSync(path.dirname(pngDst), { recursive: true })
    copyFileSync(pngSrc, pngDst)
    console.log(`[package-desktop] 图标已复制 ${path.relative(ROOT, pngSrc)} → ${path.relative(ROOT, pngDst)}`)
  }
}

function assembleRelease() {
  const shellExe = resolveShellExe(resolveShellBuildDir(ROOT))
  const backendAppImage = resolveBackendAppImage(ROOT)
  const mcpDir = resolveMcpDir(ROOT)
  const mcpNodeModules = path.join(mcpDir, 'node_modules')
  if (!existsSync(mcpNodeModules)) {
    console.error(`[package-desktop] 缺少 MCP 依赖：${mcpNodeModules}`)
    console.error('[package-desktop] 请先执行 npm --prefix mcp install')
    process.exit(1)
  }
  const releaseDir = resolveReleaseDir(ROOT)
  if (existsSync(releaseDir)) {
    try {
      rmSync(releaseDir, { recursive: true, force: true })
    } catch (e) {
      console.error(`[package-desktop] 无法清空 ${releaseDir}：${e.message}`)
      console.error('[package-desktop] 请先手动删除 release/ 再重跑 npm run package（普通终端不会遇到此限制）')
      process.exit(1)
    }
  }
  mkdirSync(releaseDir, { recursive: true })
  for (const { from, to, isDir, filter } of buildReleaseLayout({ shellExe, backendAppImage, mcpDir })) {
    if (!existsSync(from)) {
      console.error(`[package-desktop] 组装失败：缺少 ${from}（前序步骤未产出）`)
      process.exit(1)
    }
    const dest = path.join(releaseDir, to)
    if (isDir) cpSync(from, dest, { recursive: true, ...(filter ? { filter } : {}) })
    else copyFileSync(from, dest)
    console.log(`[package-desktop] 组装 ${to}`)
  }
  console.log(`\n[package-desktop] 完成：release/ 自包含产物（双击 ${SHELL_APP_NAME}.exe，内嵌 SQLite，无需预装 Java/MySQL）`)
}

function main() {
  run('node scripts/build.mjs')
  run('node scripts/package-backend.mjs')
  copyShellIcon()
  run('wails build', { cwd: path.join(ROOT, 'desktop', 'wails') })
  assembleRelease()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
