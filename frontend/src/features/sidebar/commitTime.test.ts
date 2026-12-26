import { describe, expect, it } from 'vitest'
import { commitFirstLine, formatCommitTime, formatSessionDate, parseBackendTime } from './commitTime'

const NOW = new Date(2026, 10, 22, 16, 30, 0)

describe('parseBackendTime', () => {
  it('ISO 带时区按绝对时刻解析', () => {
    expect(parseBackendTime('2026-11-22T10:22:00+08:00')?.getTime()).toBe(Date.parse('2026-11-22T02:22:00Z'))
  })

  it('后端 LocalDateTime 无时区按本地时间', () => {
    const d = parseBackendTime('2026-11-22T10:22:00')
    expect(d?.getHours()).toBe(10)
    expect(d?.getMinutes()).toBe(22)
  })

  it('空/非法返回 null', () => {
    expect(parseBackendTime(null)).toBeNull()
    expect(parseBackendTime('')).toBeNull()
    expect(parseBackendTime('not-a-date')).toBeNull()
  })
})

describe('formatSessionDate', () => {
  it('同年显示 MM-DD', () => {
    expect(formatSessionDate('2026-11-22T09:00:00', NOW)).toBe('11-22')
  })

  it('跨年显示 YYYY-MM-DD', () => {
    expect(formatSessionDate('2025-12-31T09:00:00', NOW)).toBe('2025-12-31')
  })
})

describe('formatCommitTime', () => {
  it('今天显示 HH:mm', () => {
    expect(formatCommitTime('2026-11-22T14:18:00', NOW)).toBe('14:18')
  })

  it('带时区偏移按本地时间换算显示 HH:mm', () => {
    const iso = '2026-11-22T14:18:00+08:00'
    const d = new Date(iso)
    const localNow = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 0)
    const expected = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    expect(formatCommitTime(iso, localNow)).toBe(expected)
  })

  it('昨天显示「昨天」', () => {
    expect(formatCommitTime('2026-11-21T09:40:00', NOW)).toBe('昨天')
  })

  it('更早显示 MM-DD', () => {
    expect(formatCommitTime('2026-10-05T09:40:00', NOW)).toBe('10-05')
  })

  it('空值返回空串', () => {
    expect(formatCommitTime(null, NOW)).toBe('')
  })
})

describe('commitFirstLine', () => {
  it('多行只取首行', () => {
    expect(commitFirstLine('修复打包链路\n\n详细说明')).toBe('修复打包链路')
  })

  it('超长截断', () => {
    expect(commitFirstLine('x'.repeat(200))).toHaveLength(80)
  })
})
