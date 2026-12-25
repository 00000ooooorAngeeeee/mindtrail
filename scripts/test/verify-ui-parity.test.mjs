// 界面一致性验收脚本纯函数单测（node:test）：几何/颜色/token 比较与汇总。
import { test } from 'node:test'
import assert from 'node:assert'
import {
  buildParityChecks,
  compareMetric,
  compareValue,
  summarizeParity,
  tokenChecks,
  within,
} from '../verify-ui-parity.mjs'

test('within：容差内为真', () => {
  assert.strictEqual(within(40, 40), true)
  assert.strictEqual(within(40.5, 40, 0.75), true)
  assert.strictEqual(within(41, 40, 0.75), false)
  assert.strictEqual(within(undefined, 40), false)
})

test('compareMetric：命中/不一致的 detail 文案', () => {
  const ok = compareMetric('顶栏高度', 40, 40)
  assert.strictEqual(ok.ok, true)
  const bad = compareMetric('顶栏高度', 37, 40)
  assert.strictEqual(bad.ok, false)
  assert.match(bad.detail, /产品 37 ≠ 原型 40/)
})

test('compareValue：归一化大小写与空白；空值不通过', () => {
  assert.strictEqual(compareValue('字体', 'Georgia, serif', ' georgia,  serif ').ok, true)
  assert.strictEqual(compareValue('字体', '', '').ok, false)
  assert.strictEqual(compareValue('字体', 'A', 'B').ok, false)
})

test('tokenChecks：逐 token 比对', () => {
  const proto = { '--bg': '#F1EFE9', '--accent': '#6D7A56' }
  const app = { '--bg': '#f1efe9', '--accent': '#5D6949' }
  const checks = tokenChecks(proto, app, ['--bg', '--accent'])
  assert.strictEqual(checks.length, 2)
  assert.strictEqual(checks[0].ok, true)
  assert.strictEqual(checks[1].ok, false)
  assert.match(checks[1].name, /token --accent/)
})

/** 构造与采集函数同构的 metrics 夹具。 */
function fixture(overrides = {}) {
  return {
    rects: {
      '.titlebar': { width: 1440, height: 40 },
      '.workspace': { width: 1440, height: 60 },
      '.sidebar': { width: 248, height: 700 },
      '.inspector': { width: 300, height: 700 },
      '.canvas-bar': { width: 880, height: 40 },
      '.tape': { width: 880, height: 80 },
      '.capture': { width: 1440, height: 72 },
    },
    appMarginBottom: 6,
    appBorderTop: 1,
    bodyFont: '"Segoe UI Variable Text", "Segoe UI", sans-serif',
    nodeTitleFontSize: '14.5px',
    nodeNoteFontStyle: 'italic',
    nodeRadius: '8px',
    capInputFontSize: '14px',
    selectedRowBg: 'rgb(109, 122, 86)',
    primaryBg: 'rgb(109, 122, 86)',
    nodeBg: 'rgb(255, 255, 255)',
    rootNodeBg: 'rgb(237, 241, 228)',
    plainNodeBg: 'rgb(255, 255, 255)',
    tokens: { '--bg': '#F1EFE9', '--paper': '#FAF8F3', '--surface': '#FFFFFF', '--surface-2': '#F4F1EA', '--ink': '#2C2D29', '--ink-2': '#5E6057', '--ink-3': '#7A7C71', '--line': '#E4E0D6', '--line-strong': '#D3CEC1', '--accent': '#6D7A56', '--accent-soft': '#EDF1E4', '--blue': '#5E7184', '--clay': '#9A5B4C' },
    motion: {
      '.titlebar': { animationName: 'none', transitionDuration: '0s' },
      '.workspace': { animationName: 'none', transitionDuration: '0s' },
      '.sidebar': { animationName: 'none', transitionDuration: '0s' },
      '.capture': { animationName: 'none', transitionDuration: '0s' },
      '.tape': { animationName: 'none', transitionDuration: '0s' },
      '.canvas-bar': { animationName: 'none', transitionDuration: '0s' },
    },
    edgePathCount: 5,
    ...overrides,
  }
}

test('buildParityChecks：完全一致时全部通过', () => {
  const checks = buildParityChecks(fixture(), fixture())
  const summary = summarizeParity(checks)
  assert.strictEqual(summary.pass, true, summary.message)
  assert.match(summary.message, /ALL PASS/)
  assert.ok(checks.length >= 20)
})

test('buildParityChecks：侧栏宽度偏差会失败并定位到项', () => {
  const app = fixture()
  app.rects['.sidebar'] = { width: 300, height: 700 }
  const summary = summarizeParity(buildParityChecks(fixture(), app))
  assert.strictEqual(summary.pass, false)
  assert.match(summary.message, /侧栏宽度/)
})

test('buildParityChecks：出现动画/过渡会失败', () => {
  const app = fixture()
  app.motion['.sidebar'] = { animationName: 'fadeIn', transitionDuration: '0.2s' }
  const summary = summarizeParity(buildParityChecks(fixture(), app))
  assert.strictEqual(summary.pass, false)
  assert.match(summary.message, /无动画（\.sidebar）/)
})

test('buildParityChecks：连线渲染缺失会失败', () => {
  const app = fixture({ edgePathCount: 0 })
  const summary = summarizeParity(buildParityChecks(fixture(), app))
  assert.strictEqual(summary.pass, false)
  assert.match(summary.message, /导图连线渲染数量/)
})

test('summarizeParity：统计通过数', () => {
  const s = summarizeParity([{ name: 'a', ok: true }, { name: 'b', ok: false, detail: 'x' }])
  assert.strictEqual(s.pass, false)
  assert.strictEqual(s.passCount, 1)
  assert.strictEqual(s.total, 2)
})
