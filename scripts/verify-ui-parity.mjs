// 界面一致性验收（07 §29 界面原型 02 严格实装）：把「发行产品」与 docs/prototypes/2026-11-22-ui/index.html
// 在同一 headless Chrome、同一 1440×900 视口下渲染，逐项比对壳层几何（顶栏 40 / 工作区头 60 / 侧栏 248 /
// 检视栏 300 / 画布工具条 40 / 纸张会话带 80 / 快速记录 72 / 纸面 6px 外边距 + 1px 边框）、主题 token、
// 选中行/主按钮/节点卡片等视觉值与字体族，并输出浅/深两态截图到 scripts/out/ui-parity/ 供人工复核。
//
// 用法：
//   node scripts/verify-ui-parity.mjs                 # 默认对打包态 http://127.0.0.1:17860
//   node scripts/verify-ui-parity.mjs --base=http://localhost:5173   # 开发态 Vite
//   node scripts/verify-ui-parity.mjs --no-seed       # 复用已有演示数据（不自动灌/清理）
// 前置：后端已启动；脚本会用 REST 创建演示工作区「TrailMind 开发」（与原型同构数据），结束时自动删除。
//
// 纯函数单测：scripts/test/verify-ui-parity.test.mjs（compareMetric/tokenChecks/summarizeParity）。
import fs from 'node:fs'
import path from 'node:path'
import { execSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PROTOTYPE = path.join(ROOT, 'docs', 'prototypes', '2026-11-22-ui', 'index.html')
const OUT_DIR = path.join(ROOT, 'scripts', 'out', 'ui-parity')
const DEMO_WS_NAME = 'TrailMind 开发'
const LEGACY_PORT = 17860
const CDP_PORT = 9231

const argv = process.argv.slice(2)
const baseArg = argv.find((a) => a.startsWith('--base='))
const BASE = (baseArg ? baseArg.slice('--base='.length) : `http://127.0.0.1:${LEGACY_PORT}`).replace(/\/+$/, '')
const NO_SEED = argv.includes('--no-seed')

// ---------------- 纯函数（单测覆盖） ----------------

/** 数值近似比较（浮点布局取 0.75px 容差；返回 true 表示通过）。 */
export function within(a, b, tolerance = 0.75) {
  return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tolerance
}

/** 单条数值一致项。 */
export function compareMetric(label, actual, expected, tolerance = 0.75) {
  const ok = within(actual, expected, tolerance)
  return { name: label, ok, detail: ok ? `${actual} = ${expected}` : `产品 ${actual} ≠ 原型 ${expected}` }
}

/** 单条字符串/颜色一致项（归一化去空白与大小写）。 */
export function compareValue(label, actual, expected) {
  const norm = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  const a = norm(actual)
  const ok = a === norm(expected) && a !== ''
  return { name: label, ok, detail: ok ? a : `产品 ${actual} ≠ 原型 ${expected}` }
}

/** token 集合一致项：names 中每个 CSS 变量产品/原型取值一致。 */
export function tokenChecks(protoTokens, appTokens, names, themeLabel = '浅色') {
  return names.map((t) => compareValue(`${themeLabel} token ${t}`, appTokens?.[t], protoTokens?.[t]))
}

/**
 * 由两页采集的 metrics 生成全部一致项。
 * metrics 形如 { rects: { titlebar: {height, width}, ... }, tokens, computed: {nodeTitleFontSize...} }。
 */
export function buildParityChecks(proto, app) {
  const checks = []
  const rect = (m, sel) => m?.rects?.[sel] ?? null
  const pair = (label, sel, dim, expectedTolerance) =>
    checks.push(compareMetric(`${label}（${sel} ${dim}）`, rect(app, sel)?.[dim], rect(proto, sel)?.[dim], expectedTolerance))

  // 1. 壳层几何（设计规格 §2；与原型同一数值）
  pair('顶栏高度', '.titlebar', 'height')
  pair('工作区头高度', '.workspace', 'height')
  pair('侧栏宽度', '.sidebar', 'width')
  pair('检视栏宽度', '.inspector', 'width')
  pair('画布工具条高度', '.canvas-bar', 'height')
  pair('纸张会话带高度', '.tape', 'height')
  pair('快速记录条高度', '.capture', 'height')
  checks.push(compareMetric('纸面外边距（bottom）', proto?.appMarginBottom, app?.appMarginBottom))
  checks.push(compareMetric('纸面边框（top，1px）', proto?.appBorderTop, app?.appBorderTop))

  // 2. 字体与控件细节
  checks.push(compareValue('正文字体族', app?.bodyFont, proto?.bodyFont))
  checks.push(compareValue('节点标题字号', app?.nodeTitleFontSize, proto?.nodeTitleFontSize))
  checks.push(compareValue('节点摘句字体样式（serif italic）', app?.nodeNoteFontStyle, proto?.nodeNoteFontStyle))
  checks.push(compareValue('节点卡片圆角', app?.nodeRadius, proto?.nodeRadius))
  checks.push(compareValue('快速记录输入框字号', app?.capInputFontSize, proto?.capInputFontSize))

  // 3. 选中行 / 主按钮 / 节点底色（主题语义一致）
  checks.push(compareValue('侧栏选中行底色', app?.selectedRowBg, proto?.selectedRowBg))
  checks.push(compareValue('主按钮底色', app?.primaryBg, proto?.primaryBg))
  checks.push(compareValue('根节点卡片底色', app?.rootNodeBg, proto?.rootNodeBg))
  checks.push(compareValue('普通节点卡片底色', app?.plainNodeBg, proto?.plainNodeBg))

  // 4. 主题 token（浅色）
  checks.push(
    ...tokenChecks(proto?.tokens ?? {}, app?.tokens ?? {}, [
      '--bg',
      '--paper',
      '--surface',
      '--surface-2',
      '--ink',
      '--ink-2',
      '--ink-3',
      '--line',
      '--line-strong',
      '--accent',
      '--accent-soft',
      '--blue',
      '--clay',
    ]),
  )

  // 5. 导图实际渲染连线断言（防「Handle 未挂载导致连线全丢仍 50/50 通过」假阳性）
  if (typeof app?.edgePathCount === 'number' && typeof proto?.edgePathCount === 'number') {
    checks.push({
      name: '导图连线渲染数量（>= 原型连线数）',
      ok: app.edgePathCount >= proto.edgePathCount && app.edgePathCount > 0,
      detail:
        app.edgePathCount >= proto.edgePathCount && app.edgePathCount > 0
          ? `${app.edgePathCount} >= ${proto.edgePathCount}`
          : `产品 ${app.edgePathCount} < 原型 ${proto.edgePathCount}`,
    })
  }

  // 6. 无动画/过渡（原型 README §2/§9：全站无 animation/transition）
  for (const sel of ['.titlebar', '.workspace', '.sidebar', '.capture', '.tape', '.canvas-bar']) {
    const item = app?.motion?.[sel]
    if (!item) continue
    checks.push(
      compareValue(
        `无动画（${sel}）`,
        `${item.animationName}/${item.transitionDuration}`,
        'none/0s',
      ),
    )
  }
  return checks
}

/** 汇总：全部通过返回 ALL PASS，否则列出失败项。 */
export function summarizeParity(checks, label = 'UI-PARITY') {
  const failed = checks.filter((c) => !c.ok)
  const lines = checks.map((c) => `  ${c.ok ? '✓' : '✗'} ${c.name}${c.ok ? '' : ' — ' + c.detail}`)
  return {
    pass: failed.length === 0,
    passCount: checks.length - failed.length,
    total: checks.length,
    message: `${failed.length === 0 ? `${label}: ALL PASS` : `${label}: FAILED`}（${checks.length - failed.length}/${checks.length}）\n${lines.join('\n')}`,
  }
}

// ---------------- 浏览器 / CDP（零依赖） ----------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean)
  return candidates.find((p) => fs.existsSync(p)) ?? null
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl)
    this.nextId = 1
    this.pending = new Map()
  }
  async open() {
    await new Promise((resolve, reject) => {
      this.ws.onopen = resolve
      this.ws.onerror = () => reject(new Error('CDP WebSocket 连接失败'))
    })
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result)
      }
    }
  }
  send(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id)
          reject(new Error(`CDP 超时：${method}`))
        }
      }, 30000)
    })
  }
  close() {
    try {
      this.ws.close()
    } catch {
      /* ignore */
    }
  }
}

async function withCdp(fn) {
  const chromePath = findChrome()
  if (!chromePath) throw new Error('未找到 Chrome/Edge（可设 CHROME_PATH）')
  const userDataDir = path.join(OUT_DIR, `profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  fs.mkdirSync(userDataDir, { recursive: true })
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  chrome.on('exit', () => {})
  try {
    let page = null
    const deadline = Date.now() + 30000
    while (Date.now() < deadline) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()
        page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
        if (page) break
      } catch {
        /* 等 Chrome 就绪 */
      }
      await sleep(250)
    }
    if (!page) throw new Error('等待 Chrome CDP 超时')
    const cdp = new Cdp(page.webSocketDebuggerUrl)
    await cdp.open()
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    try {
      return await fn(cdp)
    } finally {
      cdp.close()
    }
  } finally {
    try {
      chrome.kill()
    } catch {
      /* ignore */
    }
  }
}

const PAGE_HELPERS = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, label, timeout = 25000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      try { const v = fn(); if (v) return v; } catch {}
      await sleep(150);
    }
    throw new Error('等待超时：' + label);
  };
  const clickText = (selector, text) => {
    const el = [...document.querySelectorAll(selector)].find((x) => (x.textContent || '').includes(text));
    if (!el) return false;
    el.click();
    return true;
  };
`

/** 在页面内执行采集函数（返回 metrics）。 */
async function evaluate(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) {
    throw new Error(`页面执行异常：${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description ?? ''}`)
  }
  return r.result?.value
}

const COLLECT_METRICS = `(() => {
  const rect = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  };
  const cs = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el) : null; };
  const app = document.querySelector('.app');
  const appCs = app ? getComputedStyle(app) : null;
  const bodyCs = getComputedStyle(document.body);
  const nodeTitle = document.querySelector('.node-title, .mm-node-title, .mm-node-text');
  const nodeNote = document.querySelector('.node-note, .mm-node-note');
  // 节点卡片视觉层：原型 .node；产品为 .mm-node-body（外层 .mm-node 只是 React Flow 定位容器）
  const nodeCard = document.querySelector('.node, .mm-node-body');
  const rootNodeCard = document.querySelector('.node.root, .mm-node.root .mm-node-body');
  const plainNodeCard = document.querySelector('.node:not(.root), .mm-node:not(.root) .mm-node-body');
  const selectedRow = document.querySelector('.tree-item[aria-current="true"], .sess-item[aria-current="true"]');
  const primary = document.querySelector('.primary, .primary-btn');
  const tokens = {};
  // 主题变量宿主：原型在 .desktop[data-theme]，产品在 :root[data-theme]；.desktop 继承后取值等价。
  const tokenHost = document.querySelector('.desktop') ?? document.documentElement;
  const rootCs = getComputedStyle(tokenHost);
  for (const name of ['--bg','--paper','--surface','--surface-2','--ink','--ink-2','--ink-3','--line','--line-strong','--accent','--accent-soft','--blue','--clay']) {
    tokens[name] = rootCs.getPropertyValue(name).trim();
  }
  const motion = {};
  for (const sel of ['.titlebar', '.workspace', '.sidebar', '.capture', '.tape', '.canvas-bar']) {
    const c = cs(sel);
    if (c) motion[sel] = { animationName: c.animationName, transitionDuration: c.transitionDuration };
  }
  return {
    url: location.href,
    theme: document.documentElement.dataset.theme || document.querySelector('.desktop')?.dataset.theme || '',
    rects: {
      '.titlebar': rect('.titlebar'),
      '.workspace': rect('.workspace'),
      '.sidebar': rect('.sidebar'),
      '.inspector': rect('.inspector'),
      '.canvas-bar': rect('.canvas-bar'),
      '.tape': rect('.tape'),
      '.capture': rect('.capture'),
    },
    appMarginBottom: parseFloat(appCs?.marginBottom || '0'),
    appBorderTop: parseFloat(appCs?.borderTopWidth || '0'),
    bodyFont: bodyCs.fontFamily,
    nodeTitleFontSize: nodeTitle ? getComputedStyle(nodeTitle).fontSize : null,
    nodeNoteFontStyle: nodeNote ? getComputedStyle(nodeNote).fontStyle : null,
    nodeRadius: nodeCard ? getComputedStyle(nodeCard).borderTopLeftRadius : null,
    capInputFontSize: cs('.cap-input')?.fontSize ?? null,
    selectedRowBg: selectedRow ? getComputedStyle(selectedRow).backgroundColor : null,
    primaryBg: primary ? getComputedStyle(primary).backgroundColor : null,
    nodeBg: nodeCard ? getComputedStyle(nodeCard).backgroundColor : null,
    rootNodeBg: rootNodeCard ? getComputedStyle(rootNodeCard).backgroundColor : null,
    plainNodeBg: plainNodeCard ? getComputedStyle(plainNodeCard).backgroundColor : null,
    tokens,
    motion,
    edgePathCount: document.querySelectorAll('.react-flow__edge path.react-flow__edge-path, svg.edges path.edge').length,
  };
})()`

async function navigate(cdp, url) {
  await cdp.send('Page.navigate', { url })
  await sleep(1500)
}

async function screenshot(cdp, name) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' })
  const file = path.join(OUT_DIR, `${name}.png`)
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'))
  return file
}

// ---------------- 演示数据（与原型同构；结束清理） ----------------

const API = `${BASE}/api/v1`

async function api(method, pathname, body) {
  const res = await fetch(`${API}${pathname}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => null)
  if (!res.ok || (json && json.code !== 0)) throw new Error(`${method} ${pathname} -> ${res.status}`)
  return json?.data
}

async function cleanupDemo() {
  for (const w of await api('GET', '/workspaces')) {
    if (w.name === DEMO_WS_NAME) await api('DELETE', `/workspaces/${w.id}`)
  }
}

async function seedDemo() {
  await cleanupDemo()
  const ws = await api('POST', '/workspaces', { name: DEMO_WS_NAME, repoPath: ROOT.replace(/\\/g, '/') })
  const style = { color: 'default', bold: false, shape: 'rounded' }
  const node = (id, text, note, parentId, tags = []) => ({
    id,
    text,
    note,
    style: { ...style },
    tags,
    parentId,
    layout: null,
    collapsed: false,
    sticky: false,
  })
  const mm = await api('POST', `/workspaces/${ws.id}/mindmaps`, { name: '产品全景' })
  await api('PUT', `/mindmaps/${mm.id}`, {
    contentJson: JSON.stringify({
      version: 1,
      rootNodeId: 'root',
      edges: [],
      nodes: {
        root: node('root', '产品全景', '记录、思考、检索、交付。', null, ['v1.2']),
        n1: node('n1', '工作区', '一个项目，一束可回放的轨迹。', 'root', ['基础']),
        n2: node('n2', '双模式画布', '树状结构与自由连线，共用一份数据。', 'root', ['M2']),
        n3: node('n3', '过程记录', '会话是时间线，条目是最小记录单元，Git 提交是证据。', 'root', ['核心', 'P0']),
        n4: node('n4', '检索与交付', '搜索、标签、导出、备份。', 'root', ['M4']),
        n5: node('n5', 'Git 绑定', '每条记录都能指向一个真实 commit。', 'n3', ['C3']),
      },
    }),
  })
  // 先建「打包复验」再建「接手清理」：后者是最新会话 → 侧栏第一行 / 本次会话纸张带（与原型一致）
  await api('POST', `/workspaces/${ws.id}/sessions`, { title: '打包复验' })
  const s = await api('POST', `/workspaces/${ws.id}/sessions`, { title: '接手清理' })
  const entries = [
    ['goal', '接手清理：先净化，再修复', ['v1.2'], '2026-11-22T09:12:00'],
    ['decision', '保留 Wails，继续自包含打包', ['v1.2', '协议'], '2026-11-22T09:40:00'],
    ['error', '只读 exe 卡住 mvn clean', ['P0'], '2026-11-22T10:05:00'],
    ['artifact', 'e0de9e0 · 修复打包链路', ['v1.2', '已验收'], '2026-11-22T10:22:00'],
    ['review', '四个缺陷都指向第二次打包', ['协议', '已验收'], '2026-11-22T10:40:00'],
  ]
  const ids = []
  for (const [type, contentMd, tags, createdAt] of entries) {
    ids.push((await api('POST', `/sessions/${s.id}/entries`, { type, contentMd, tags, createdAt })).id)
  }
  // 条目 ↔ Git 提交绑定（检视栏「关联提交」块，原型中过程记录节点关联 e0de9e0）
  try {
    const head = execSync('git rev-parse HEAD', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
    if (head) await api('POST', `/entries/${ids[3]}/commits`, { commitHashes: [head] })
  } catch {
    /* 非 Git 仓库/绑定失败不阻塞视觉验收 */
  }
  // 其余导图（侧栏列表密度与原型一致：3 张）
  for (const name of ['验收路径', '打包链路']) {
    const extra = await api('POST', `/workspaces/${ws.id}/mindmaps`, { name })
    await api('PUT', `/mindmaps/${extra.id}`, {
      contentJson: JSON.stringify({
        version: 1,
        rootNodeId: 'root',
        edges: [],
        nodes: { root: node('root', name, '验收与打包链路的索引。', null, ['验收']) },
      }),
    })
  }
  const links = {
    root: ids,
    n1: [ids[1]],
    n2: [ids[2]],
    n3: [ids[3], ids[4]],
    n4: [ids[0]],
    n5: [ids[3]],
  }
  for (const [nodeId, entryIds] of Object.entries(links)) {
    await api('PUT', `/mindmaps/${mm.id}/nodes/${nodeId}/links`, { entryIds })
  }
  return { workspaceId: ws.id, mindmapId: mm.id, sessionId: s.id }
}

// ---------------- 主流程 ----------------

async function collectPrototype() {
  const light = await withCdp(async (cdp) => {
    await navigate(cdp, `file:///${PROTOTYPE.replace(/\\/g, '/')}`)
    await sleep(800)
    const metrics = await evaluate(cdp, COLLECT_METRICS)
    const shot = await screenshot(cdp, 'prototype-light')
    return { metrics, shot }
  })
  const dark = await withCdp(async (cdp) => {
    await navigate(cdp, `file:///${PROTOTYPE.replace(/\\/g, '/')}`)
    await sleep(500)
    await evaluate(cdp, `document.querySelector('.desktop').dataset.theme = 'dim'`)
    await sleep(300)
    const metrics = await evaluate(cdp, COLLECT_METRICS)
    const shot = await screenshot(cdp, 'prototype-dark')
    return { metrics, shot }
  })
  return { light, dark }
}

async function collectApp() {
  const enter = `${PAGE_HELPERS}
    await waitFor(() => document.querySelector('.app'), '应用壳');
    await sleep(800);
    document.querySelector('.side-ws-btn').click();
    await waitFor(() => document.querySelector('.ws-menu-item'), '工作区菜单');
    if (!clickText('.ws-menu-item', ${JSON.stringify(DEMO_WS_NAME)})) throw new Error('未找到演示工作区');
    await sleep(1200);
    await waitFor(() => document.querySelector('.tree-item'), '导图列表');
    if (!clickText('.tree-item', '产品全景')) throw new Error('未找到演示导图');
    await waitFor(() => document.querySelector('.mm-editor'), '导图编辑器');
    await sleep(2500);
    const nodes = [...document.querySelectorAll('.react-flow__node')];
    const target = nodes.find((n) => (n.textContent || '').includes('过程记录'));
    if (target) target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    await sleep(800);
    return { ok: true, url: location.href };`
  const light = await withCdp(async (cdp) => {
    await navigate(cdp, BASE)
    await evaluate(cdp, `(async () => { ${enter} })()`)
    const metrics = await evaluate(cdp, COLLECT_METRICS)
    const shot = await screenshot(cdp, 'app-light')
    return { metrics, shot }
  })
  const dark = await withCdp(async (cdp) => {
    await navigate(cdp, BASE)
    await evaluate(cdp, `(async () => { ${enter} })()`)
    await evaluate(cdp, `document.documentElement.dataset.theme = 'dark'`)
    await sleep(500)
    const metrics = await evaluate(cdp, COLLECT_METRICS)
    const shot = await screenshot(cdp, 'app-dark')
    return { metrics, shot }
  })
  return { light, dark }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  console.log(`[ui-parity] 原型：${path.relative(ROOT, PROTOTYPE)}`)
  console.log(`[ui-parity] 产品：${BASE}`)
  const checks = []
  try {
    if (!NO_SEED) {
      console.log('[ui-parity] 灌入演示数据（结束自动清理）…')
      await seedDemo()
    }
    const proto = await collectPrototype()
    const app = await collectApp()

    checks.push(...buildParityChecks(proto.light.metrics, app.light.metrics))
    // 深色主题：token 与选中行/主按钮语义（同一套层级）
    const darkNames = ['--bg', '--paper', '--surface', '--ink', '--ink-2', '--line', '--accent', '--accent-soft']
    checks.push(...tokenChecks(proto.dark.metrics.tokens, app.dark.metrics.tokens, darkNames, '深色'))
    checks.push(compareValue('深色侧栏选中行底色', app.dark.metrics.selectedRowBg, proto.dark.metrics.selectedRowBg))
    checks.push(compareValue('深色主按钮底色', app.dark.metrics.primaryBg, proto.dark.metrics.primaryBg))
    checks.push(compareValue('深色根节点卡片底色', app.dark.metrics.rootNodeBg, proto.dark.metrics.rootNodeBg))
    checks.push(compareValue('深色普通节点卡片底色', app.dark.metrics.plainNodeBg, proto.dark.metrics.plainNodeBg))
    checks.push(compareValue('深色节点卡片圆角', app.dark.metrics.nodeRadius, proto.dark.metrics.nodeRadius))

    const summary = summarizeParity(checks)
    console.log('\n' + summary.message)
    console.log(
      `[ui-parity] 截图：${['prototype-light', 'prototype-dark', 'app-light', 'app-dark'].map((n) => path.join(OUT_DIR, `${n}.png`)).join('\n           ')}`,
    )
    if (!summary.pass) process.exitCode = 1
  } finally {
    if (!NO_SEED) {
      try {
        await cleanupDemo()
      } catch (e) {
        console.warn('[ui-parity] 清理演示数据失败：', e.message)
      }
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error('[ui-parity] 失败：', e)
    process.exit(1)
  })
}
