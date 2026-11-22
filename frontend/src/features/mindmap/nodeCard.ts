// 节点卡片 / 检视栏展示纯函数（界面原型 02，scripts/out/ui-spec.md §3-B）：
// 摘句、首标签、「N 条记录」文案、更新时间格式化、空白便签回退。
// 抽成纯函数便于单测（08 §6「前端纯函数单测」），组件只做渲染。

/** 节点摘句：取 note 首个非空行（单行卡片展示），超长截断加省略号；空返回 ''（不渲染）。 */
export function nodeExcerpt(note: string | null | undefined, max = 48): string {
  const line = (note ?? '').split('\n').find((l) => l.trim())?.trim() ?? ''
  if (line.length <= max) return line
  return `${line.slice(0, max)}…`
}

/** 卡片底部左侧首个标签（无标签返回 null → 省略 chip）。 */
export function firstTag(tags: string[] | null | undefined): string | null {
  const tag = (tags ?? []).find((t) => t.trim() !== '')
  return tag ?? null
}

/** 卡片底部右侧挂接记录数文案（原型「N 条记录」，node_entry 挂接数）。 */
export function recordCountLabel(count: number | null | undefined): string {
  const n = typeof count === 'number' && Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
  return `${n} 条记录`
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/**
 * 检视栏「更新时间」：当天显示 HH:mm，跨天显示 MM-DD HH:mm（原型为 HH:mm 短格式）。
 * 空值/非法输入返回 ''（调用方回退占位）。
 */
export function formatUpdatedAt(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const hh = pad2(d.getHours())
  const mm = pad2(d.getMinutes())
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  return sameDay ? `${hh}:${mm}` : `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hh}:${mm}`
}

/** 节点显示文本：空白便签/空节点在卡片弹层与检视栏用可读回退（与 NodeLinksPopover 一致）。 */
export function nodeDisplayText(text: string | null | undefined, fallback = '（空白便签）'): string {
  const t = (text ?? '').trim()
  return t || fallback
}
