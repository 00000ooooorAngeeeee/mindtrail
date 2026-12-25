// 一键拉起 Wails 桌面端（C 档位：内嵌单文件 SQLite，无需便携 MySQL）。
//
// 流程：直接运行自包含产物 release/trailmind-shell.exe——
// 壳自行拉起后端 app-image（bundled JRE + 注入 TRAILMIND_DB_PATH）→ 开 WebView2 窗口加载
// http://wails.localhost/（壳内 AssetServer 同源反代 17860）→ 关窗优雅停止后端。
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { killProcessTree, loadEnvFile } from './lib/proc.mjs'
import { resolveReleaseShellPath, resolveShellExe } from './lib/shell-launcher.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
loadEnvFile(ROOT)

const children = []
let shuttingDown = false

async function shutdown(code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  console.log('\n[launch] 正在终止进程树（壳会一并停掉后端）…')
  await Promise.all(children.map((c) => (c.pid && c.exitCode === null ? killProcessTree(c.pid) : Promise.resolve())))
  process.exit(code)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

const exe = resolveShellExe(ROOT)
if (!exe) {
  console.error('[launch] 未找到壳产物，请先执行：')
  console.error('         npm run package          # 完整自包含打包（前端+后端 app-image+壳）')
  console.error(`         期望位置：${resolveReleaseShellPath(ROOT)} 或 desktop/wails/build/bin/trailmind-shell.exe`)
  process.exit(1)
}

const appDir = path.dirname(exe)
if (!existsSync(path.join(appDir, 'trailmind-backend', 'trailmind-backend.exe'))) {
  console.warn('[launch] 警告：后端 app-image 未就位（trailmind-backend/trailmind-backend.exe）——壳启动会失败，请先 npm run package')
}

console.log('[launch] 拉起 Wails 桌面端：' + exe)
console.log('[launch] 壳将自行启动后端(17860，内嵌 SQLite)，窗口经 wails.localhost 同源反代加载；无需 vite/浏览器')
const child = spawn(exe, [], { cwd: appDir, stdio: 'inherit', windowsHide: false })
children.push(child)
child.on('exit', (code) => {
  console.log(`[launch] 桌面端已退出（code=${code}）。`)
  void shutdown(code ?? 0)
})
