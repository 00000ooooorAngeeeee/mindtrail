// 开发态：让 Wails 壳加载你刚改的前端。
//
// 链路（镜像打包态，避免「改了源码却跑 stale 产物」这类坑）：
//   ① 前端 vite build → frontend/dist
//   ② 复制 dist/* → backend/src/main/resources/static/（后端同源服务前端，04 §26 Phase 0）
//   ③ 后端 mvn package → jar（前端已打进 jar）
//   ④ 后端 app-image（jpackage，jar 被装进 app-image/app/；壳实际拉起的是它）
//   ⑤ 同步 app-image 到 release/trailmind-backend（壳按 %APPDIR% 定位，必须与壳同级）
//   ⑥ 起 release 里的壳（壳自拉便携 MySQL + 后端）
// 若只想改前端并马上看效果，用 `npm run dev`（vite 热更新 + 浏览器）；本脚本用于验证「打包态壳里的表现」。
//
// 2026-11 修复：
//   - 原实现「app-image 仅在缺失时构建」→ build.mjs 的新 jar 进不了 app-image，壳里仍是旧产物；
//   - 原实现只重建 backend/target 却起 release 壳 → 壳读的是 release/trailmind-backend，同样是旧产物。
//   现每次重建 app-image 并同步进 release；release 缺壳/便携库时明确要求先 npm run package。
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync } from 'node:fs'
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

// ①+②+③ 前端构建 → 复制进后端 static → jar
run('node scripts/build.mjs')

// ④ 后端 app-image（壳实际拉起的是它；jar 打进 app-image 后，新前端/新后端才真正生效）
run('node scripts/package-backend.mjs')

// ⑤ 同步进 release（壳按 %APPDIR%\trailmind-backend 定位；只重建 target 而不复制 = 壳仍跑旧产物）。
// 用覆盖复制而非先删目录：构建中间产物不必做递归删除（缺省多出的旧文件不影响运行，npm run package 会重建整份 release）。
if (!existsSync(path.join(RELEASE, 'mysql', 'bin', 'mysqld.exe'))) {
  console.error('[dev:shell] release 缺便携 MySQL（release/mysql/bin/mysqld.exe），请先执行 npm run package')
  process.exit(1)
}
cpSync(APP_IMAGE_SRC, APP_IMAGE_DST, { recursive: true, force: true })
console.log(`[dev:shell] 已同步后端 app-image → ${path.relative(ROOT, APP_IMAGE_DST)}`)

const shell = resolveShellExe(ROOT)
if (!shell) {
  console.error('[dev:shell] 未找到壳 exe：请先跑 npm run package（完整打包）或 cd desktop/wails && wails build')
  process.exit(1)
}
console.log(`[dev:shell] 起壳（加载刚构建的前端产物）：${shell}`)
run(`"${shell}"`, { cwd: path.dirname(shell) })
