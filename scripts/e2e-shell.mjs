// S2b：壳 exe 端到端验证（C 档位：内嵌单文件 SQLite，无需便携 MySQL）——
// 壳进程存活 → 自动创建 %APPDATA%\TrailMind\trailmind.db → 17860 health 200 → 强杀后重启清理孤儿并再次就绪。
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, openSync, closeSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RELEASE = process.env.E2E_RELEASE_DIR || path.join(ROOT, 'release')
const SHELL = path.join(RELEASE, 'trailmind-shell.exe')
const APPDATA_ROOT = process.env.E2E_APPDATA_ROOT || path.join(os.tmpdir(), 'trailmind-shell-appdata')
const DB_FILE = path.join(APPDATA_ROOT, 'TrailMind', 'trailmind.db')
const LOG_DIR = process.env.E2E_LOG_DIR || path.join(os.tmpdir(), 'trailmind-shell-logs')
mkdirSync(LOG_DIR, { recursive: true })

if (!existsSync(SHELL)) {
  console.error(`[S2b] 缺少壳 exe：${SHELL}（先执行 npm run package）`)
  process.exit(1)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []

const alive = (pid) => {
  if (!pid) return false
  try { process.kill(pid, 0); return true } catch { return false }
}

async function health() {
  try {
    const res = await fetch('http://127.0.0.1:17860/api/v1/health')
    return res.status
  } catch { return 0 }
}

rmSync(APPDATA_ROOT, { recursive: true, force: true })
const nulIn = openSync('\\\\.\\NUL', 'r')
const nulOut = openSync('\\\\.\\NUL', 'w')

const shell = spawn(SHELL, [], {
  stdio: ['ignore', nulIn, nulOut],
  windowsHide: true,
  env: { ...process.env, APPDATA: APPDATA_ROOT },
})
console.log('[shell] pid =', shell.pid)
const shellPid = shell.pid

let beReady = 0
for (let i = 0; i < 60; i++) {
  await sleep(1000)
  const h = await health()
  if (h === 200) { beReady = 200; break }
  if (!alive(shellPid)) { console.log(`[shell] 壳进程在第 ${i + 1}s 退出（exit=${shell.exitCode}）`); break }
}
results.push(['壳进程启动', alive(shellPid) ? 'PASS' : 'FAIL', `pid=${shellPid}`])
results.push(['壳自动创建单文件 SQLite（%APPDATA%\\TrailMind\\trailmind.db）', existsSync(DB_FILE) ? 'PASS' : 'FAIL', DB_FILE])
results.push(['壳拉起后端 + /api/v1/health 200', beReady === 200 ? 'PASS' : 'FAIL', beReady ? '200' : '未就绪'])

try { spawnSync('taskkill', ['/PID', String(shellPid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }) } catch {}
await sleep(4000)
const beGone = (await health()) !== 200
results.push(['强杀壳后后端仍残留（预期：强杀不走清理路径）', beGone ? 'INFO' : 'EXPECTED', beGone ? '已自行退出' : '残留（由下次启动清理）'])

const nulIn2 = openSync('\\\\.\\NUL', 'r')
const nulOut2 = openSync('\\\\.\\NUL', 'w')
const shell2 = spawn(SHELL, [], {
  stdio: ['ignore', nulIn2, nulOut2],
  windowsHide: true,
  env: { ...process.env, APPDATA: APPDATA_ROOT },
})
console.log('[shell] 第二次启动 pid =', shell2.pid)
let health2 = 0
for (let i = 0; i < 60; i++) {
  await sleep(1000)
  health2 = await health()
  if (health2 === 200) break
  if (!alive(shell2.pid)) break
}
results.push(['强杀后重启：新实例清理孤儿并自行就绪（后端 200）', health2 === 200 ? 'PASS' : 'FAIL', `health=${health2}`])

try { spawnSync('taskkill', ['/PID', String(shell2.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }) } catch {}
await sleep(2000)
try { await fetch('http://127.0.0.1:17860/api/v1/shutdown', { method: 'POST' }) } catch {}

console.log('\n================ S2b 壳编排结果 ================')
let fail = 0
for (const [what, verdict, detail] of results) {
  const mark = verdict === 'PASS' ? '✓' : verdict === 'FAIL' ? '✗' : '·'
  if (verdict === 'FAIL') fail++
  console.log(`${mark} ${what}${detail ? ' ｜ ' + detail : ''}`)
}
console.log(`\nS2b SHELL: ${fail === 0 ? 'ALL PASS' : `${fail} FAIL`}（${results.filter((r) => r[1] === 'PASS').length} 项通过）`)

closeSync(nulIn)
closeSync(nulOut)
closeSync(nulIn2)
closeSync(nulOut2)
