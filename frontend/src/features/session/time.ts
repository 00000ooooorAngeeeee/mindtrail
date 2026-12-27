function parseLocalDate(iso?: string | null): Date | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** ISO 时间 → 本地 HH:mm（时间线条目时间戳，06 §4 精度到分）；空值/非法输入返回空串。 */
export function formatTime(iso?: string | null): string {
  const d = parseLocalDate(iso)
  if (!d) return ''
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** ISO 时间 → 本地 MM-DD；空值/非法输入返回空串。 */
export function formatDate(iso?: string | null): string {
  const d = parseLocalDate(iso)
  if (!d) return ''
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** ISO 时间 → 本地 YYYY-MM-DD；空值/非法输入返回空串。 */
export function formatFullDate(iso?: string | null): string {
  const d = parseLocalDate(iso)
  if (!d) return ''
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** ISO 时间 → 本地 MM-DD HH:mm；空值/非法输入返回空串。 */
export function formatDateTime(iso?: string | null): string {
  const d = parseLocalDate(iso)
  if (!d) return ''
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** ISO 时间 → 本地 YYYY-MM-DD HH:mm；空值/非法输入返回空串。 */
export function formatFullDateTime(iso?: string | null): string {
  const d = parseLocalDate(iso)
  if (!d) return ''
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}
