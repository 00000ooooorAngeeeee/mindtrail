// S2 端到端自包含验证（C 档位：内嵌单文件 SQLite + FTS5，彻底无 MySQL）。
// 步骤：起 release/trailmind-backend/trailmind-backend.exe（注入 TRAILMIND_DB_PATH）→
//       /api/v1/health → 同源返回前端 → SQLite 单文件落盘 → 建工作区/导图 →
//       中文 FTS5 搜索命中 → 优雅 shutdown 无残留进程。
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const APP_DIR = path.join(ROOT, 'release')
const BACKEND_EXE = path.join(APP_DIR, 'trailmind-backend', 'trailmind-backend.exe')
const APPDATA_ROOT = process.env.E2E_APPDATA_ROOT || path.join(os.tmpdir(), 'trailmind-e2e-appdata')
const DB_FILE = path.join(APPDATA_ROOT, 'TrailMind', 'trailmind.db')
const BE_PORT = 17860

const log = (...a) => console.log('[e2e]', ...a)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function alive(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return false
  try {
    process.kill(child.pid, 0)
    return true
  } catch {
    return false
  }
}

async function waitFor(check, timeoutMs, label, aliveCheck) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    if (await check()) return true
    if (aliveCheck && !aliveCheck()) throw new Error(`${label} 失败：进程已退出`)
    await sleep(500)
  }
  throw new Error(`${label} 超时（${timeoutMs}ms）`)
}

async function httpGet(url) {
  const res = await fetch(url)
  const text = await res.text()
  return { status: res.status, text }
}

const results = []
let backend = null

try {
  if (!existsSync(BACKEND_EXE)) throw new Error(`缺少后端 app-image：${BACKEND_EXE}（先执行 npm run package）`)
  rmSync(APPDATA_ROOT, { recursive: true, force: true })
  mkdirSync(path.dirname(DB_FILE), { recursive: true })
  log('仓库根', ROOT)
  log('测试数据库', DB_FILE)

  log('启动 trailmind-backend.exe（SQLite）…')
  backend = spawn(BACKEND_EXE, [], {
    stdio: 'ignore',
    windowsHide: true,
    detached: false,
    env: { ...process.env, TRAILMIND_DB_PATH: DB_FILE },
  })
  const t0 = Date.now()
  await waitFor(async () => {
    try {
      const r = await httpGet(`http://127.0.0.1:${BE_PORT}/api/v1/health`)
      return r.status === 200
    } catch {
      return false
    }
  }, 90000, '后端 /api/v1/health', () => alive(backend))
  results.push(['① 后端 app-image 启动（bundled JRE + SQLite）+ /api/v1/health 200', 'PASS', `${Date.now() - t0}ms`])

  if (!existsSync(DB_FILE)) throw new Error(`未生成 SQLite 文件：${DB_FILE}`)
  results.push(['② 自动生成单文件 SQLite 数据库', 'PASS', DB_FILE])

  const root = await httpGet(`http://127.0.0.1:${BE_PORT}/`)
  if (root.status !== 200 || !/<\/html>/i.test(root.text)) throw new Error(`根路径未返回 SPA：${root.status}`)
  results.push(['③ 后端同源服务前端（/ → index.html）', 'PASS', `${root.text.length}B`])

  const api = async (method, url, body) => {
    const res = await fetch(`http://127.0.0.1:${BE_PORT}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    const json = await res.json()
    if (json.code !== 0) throw new Error(`${method} ${url} → code=${json.code} ${json.message}`)
    return json.data
  }
  const settings = await api('GET', '/api/v1/settings')
  if (settings.database?.host !== 'sqlite') throw new Error(`数据库类型异常：${JSON.stringify(settings.database)}`)
  results.push(['④ 数据源确认 sqlite', 'PASS', settings.database.database])

  const ws = await api('POST', '/api/v1/workspaces', { name: 'S2 端到端验证工作区', description: 'SQLite 自包含验证' })
  const mm = await api('POST', `/api/v1/workspaces/${ws.id}/mindmaps`, { name: 'SQLite 验证导图' })
  await api('PUT', `/api/v1/mindmaps/${mm.id}`, {
    contentJson: JSON.stringify({
      version: 1,
      rootNodeId: 'n1',
      nodes: {
        n1: { id: 'n1', text: '端到端自包含验证节点', note: '', style: { color: 'default', bold: false }, tags: [], parentId: null, layout: null, collapsed: false },
      },
      edges: [],
    }),
  })
  const found = await api('GET', `/api/v1/search?q=${encodeURIComponent('端到端自包含')}&workspaceId=${ws.id}`)
  const hit = (found.mindmaps ?? [])[0]
  if (!hit || hit.nodeId !== 'n1') throw new Error(`中文 FTS5 搜索未命中：${JSON.stringify(found).slice(0, 300)}`)
  results.push(['⑤ 中文 FTS5 全文搜索命中（含片段与节点定位）', 'PASS', `snippet=${hit.snippet}`])
} catch (e) {
  results.push(['ERROR', 'FAIL', e.message])
  console.error('[e2e] 失败：', e.message)
} finally {
  if (backend) {
    try { await fetch(`http://127.0.0.1:${BE_PORT}/api/v1/shutdown`, { method: 'POST' }) } catch {}
    await sleep(2000)
    try { process.kill(backend.pid) } catch {}
  }
  await sleep(1000)
  const left = alive(backend)
  results.push(['⑥ 退出后无残留 trailmind-backend.exe', left ? 'FAIL' : 'PASS', left ? `pid ${backend?.pid} 仍存活` : '0 残留'])

  console.log('\n================ S2 E2E 结果 ================')
  let fail = 0
  for (const [what, verdict, detail] of results) {
    if (verdict === 'FAIL') fail++
    console.log(`${verdict === 'PASS' ? '✓' : verdict === 'INFO' ? '·' : '✗'} ${what}${detail ? ' ｜ ' + detail : ''}`)
  }
  console.log(`\nS2 E2E: ${fail === 0 ? 'ALL PASS' : `${fail} FAIL`}（${results.filter((r) => r[1] === 'PASS').length} 项通过）`)
}
