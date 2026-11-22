import { describe, expect, it } from 'vitest'
import { commitFirstLine, formatCommitTime, formatSessionDate, parseBackendTime } from './commitTime'

const NOW = new Date('2026-11-22T16:30:00+08:00')

describe('parseBackendTime', () => {
  it('ISO 带时区按时间解析', () => {
    expect(parseBackendTime('2026-11-22T10:22:00+08:00')?.getHours()).toBe(10)
  })

  it('后端 LocalDateTime 无时区按本地时间', () => {
    expect(parseBackendTime('2026-11-22T10:22:00')?.getHours()).toBe(10)
  })

  it('空/非法返回 null', () => {
    expect(parseBackendTime(null)).toBeNull()
    expect(parseBackendTime('')).toBeNull()
    expect(parseBackendTime('not-a-date')).toBeNull()
  })
})

describe('formatSessionDate', () => {
  it('同年显示 MM-DD', () => {
    expect(formatSessionDate('2026-11-22T09:00:00+08:00', NOW)).toBe('11-22')
  })

  it('跨年显示 YYYY-MM-DD', () => {
    expect(formatSessionDate('2025-12-31T09:00:00+08:00', NOW)).toBe('2025-12-31')
  })
})

describe('formatCommitTime', () => {
  it('今天显示 HH:mm', () => {
    expect(formatCommitTime('2026-11-22T14:18:00+08:00', NOW)).toBe('14:18')
  })

  it('昨天显示「昨天」', () => {
    expect(formatCommitTime('2026-11-21T09:40:00+08:00', NOW)).toBe('昨天')
  })

  it('更早显示 MM-DD', () => {
    expect(formatCommitTime('2026-10-05T09:40:00+08:00', NOW)).toBe('10-05')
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
