// 侧栏时间格式化纯函数（界面原型 02 侧栏「会话」行 11-22、「最近提交」行 14:18 / 昨天）。
// 与 docs/06 时间语义一致：入参为 ISO-8601 字符串或后端 LocalDateTime 字符串（无时区后缀时按本地时间）。

const pad = (n: number) => String(n).padStart(2, '0')

/** 解析后端时间字符串为 Date；空/非法返回 null。无时区后缀按本地时间（与既有 formatTime 一致）。 */
export function parseBackendTime(value: string | null | undefined): Date | null {
  if (!value) return null
  const normalized = /\d{2}:\d{2}:\d{2}$/.test(value) ? `${value}+08:00` : value
  const d = new Date(normalized)
  return Number.isNaN(d.getTime()) ? null : d
}

/** 会话行日期：同年 `MM-DD`，跨年 `YYYY-MM-DD`；非法返回空串。 */
export function formatSessionDate(value: string | null | undefined, now: Date = new Date()): string {
  const d = parseBackendTime(value)
  if (!d) return ''
  return d.getFullYear() === now.getFullYear() ? `${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : formatDate(d)
}

function formatDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * 提交行时间（原型：今天显示 `HH:mm`、昨天显示「昨天」、更早显示 `MM-DD`）。
 * 使用本地日历日比较（与用户直觉一致）。
 */
export function formatCommitTime(value: string | null | undefined, now: Date = new Date()): string {
  const d = parseBackendTime(value)
  if (!d) return ''
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const dDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diffDays = Math.round((dayStart - dDay) / 86400000)
  if (diffDays === 0) return `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (diffDays === 1) return '昨天'
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 提交信息首行（message 可能多行，侧栏单行展示）。 */
export function commitFirstLine(message: string | null | undefined): string {
  if (!message) return ''
  const line = message.split(/\r?\n/)[0] ?? ''
  return line.length > 80 ? `${line.slice(0, 79)}…` : line
}
