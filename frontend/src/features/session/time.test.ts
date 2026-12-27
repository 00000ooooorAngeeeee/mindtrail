import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, formatFullDate, formatFullDateTime, formatTime } from './time'

describe('时间线条目时间格式化（time.ts）', () => {
  it('ISO 时间转为本地 HH:mm（06 §4 条目标题时间精度到分）', () => {
    expect(formatTime('2025-06-01T09:02:00')).toBe('09:02')
    expect(formatTime('2025-06-01T23:59:30')).toBe('23:59')
  })

  it('formatDate / formatFullDate 输出本地 MM-DD 与 YYYY-MM-DD', () => {
    expect(formatDate('2025-06-01T09:02:00')).toBe('06-01')
    expect(formatDate('2026-12-27T23:59:30')).toBe('12-27')
    expect(formatFullDate('2025-06-01T09:02:00')).toBe('2025-06-01')
    expect(formatFullDate('2026-12-27T23:59:30')).toBe('2026-12-27')
  })

  it('formatDateTime / formatFullDateTime 输出本地日期与时间', () => {
    expect(formatDateTime('2025-06-01T09:02:00')).toBe('06-01 09:02')
    expect(formatDateTime('2026-12-27T23:59:30')).toBe('12-27 23:59')
    expect(formatFullDateTime('2025-06-01T09:02:00')).toBe('2025-06-01 09:02')
    expect(formatFullDateTime('2026-12-27T23:59:30')).toBe('2026-12-27 23:59')
  })

  it('空值返回空串', () => {
    for (const fn of [formatTime, formatDate, formatFullDate, formatDateTime, formatFullDateTime]) {
      expect(fn(null)).toBe('')
      expect(fn(undefined)).toBe('')
      expect(fn('')).toBe('')
    }
  })

  it('非法时间返回空串', () => {
    for (const fn of [formatTime, formatDate, formatFullDate, formatDateTime, formatFullDateTime]) {
      expect(fn('not-a-date')).toBe('')
    }
  })
})
