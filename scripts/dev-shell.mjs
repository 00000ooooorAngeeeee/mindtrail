// 开发态：让 Wails 壳加载你刚改的前端。
//
// 链路：
//   ① 前端 vite build → frontend/dist
//   ② 复制 dist/* → backend/src/main/resources/static/（后端同源服务前端）
//   ③ 后端 mvn package → jar（前端已打进 jar）
//   ④ 后端 app-image（jpackage）
//   ⑤ 同步 app-image 到 release/trailmind-backend
//   ⑥ 起 release 里的壳（壳自拉后端，内嵌 SQLite）
import { spawnSync } from 'node:child_process'
import { cpSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveShellExe } from './lib/shell-launcher.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RELEASE = path.join(ROOT, 'release')
const APP_IMAGE_SRC = path.join(ROOT, 'backend', 'target', 'trailmind-backend')
const APP_IMAGE_DST = path.join(RELEASE, 'trailmind-backend')

function run(command, opts = {}) {
  console.log(`\n[dev:shell] ${command}`)
  const r = spawnSync(command, { shell: true, stdio: 'inherit', windowsHide: true, cwd: ROOT, ...opts })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

run('node scripts/build.mjs')
run('node scripts/package-backend.mjs')

cpSync(APP_IMAGE_SRC, APP_IMAGE_DST, { recursive: true, force: true })
console.log(`[dev:shell] 已同步后端 app-image → ${path.relative(ROOT, APP_IMAGE_DST)}`)

const shell = resolveShellExe(ROOT)
if (!shell) {
  console.error('[dev:shell] 未找到壳 exe：请先跑 npm run package（完整打包）或 cd desktop/wails && wails build')
  process.exit(1)
}
console.log(`[dev:shell] 起壳（加载刚构建的前端产物）：${shell}`)
run(`"${shell}"`, { cwd: path.dirname(shell) })
