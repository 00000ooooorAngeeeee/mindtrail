// 构建：前端 vite build（含 tsc 类型检查）→ 复制 dist 进后端静态资源（同源服务前端）
// + 后端 mvn clean package（含测试）。产出 frontend/dist 与 backend/target/trailmind-backend-<版本>.jar（jar 含同源前端）。
// 数据层（C 档位）为内嵌单文件 SQLite，无需外部 MySQL 或 db-credentials.properties。
import { spawnSync } from 'node:child_process'
import { cpSync, rmSync, existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'frontend', 'dist')
const STATIC = path.join(ROOT, 'backend', 'src', 'main', 'resources', 'static')

function run(command) {
  console.log(`\n[build] ${command}`)
  const r = spawnSync(command, { shell: true, stdio: 'inherit', windowsHide: true })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

run('npm --prefix frontend run build')

// 复制前端产物进后端 classpath:/static/（同源服务前端：/ → index.html、/assets/* → 静态）。
// static/ 已 gitignore（构建产物不入库）；mvn clean 不触及 src/，故 clean package 仍会纳入 jar。
if (existsSync(STATIC)) rmSync(STATIC, { recursive: true, force: true })
cpSync(DIST, STATIC, { recursive: true })
console.log(`[build] 已复制 ${path.relative(ROOT, DIST)} → ${path.relative(ROOT, STATIC)}`)

run('mvn -f backend/pom.xml clean package')
const version = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '0.0.0'
console.log(`\n[build] 完成：frontend/dist + backend/target/trailmind-backend-${version}.jar（jar 含同源前端）`)
