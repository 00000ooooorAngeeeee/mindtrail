import { describe, expect, it } from 'vitest'
import {
  firstTag,
  formatUpdatedAt,
  nodeDisplayText,
  nodeExcerpt,
  recordCountLabel,
} from './nodeCard'

describe('nodeExcerpt（节点卡片 serif 摘句）', () => {
  it('取首个非空行并 trim', () => {
    expect(nodeExcerpt('\n  第二行才是内容  \n第三行')).toBe('第二行才是内容')
  })

  it('空值/纯空行返回空串', () => {
    expect(nodeExcerpt(null)).toBe('')
    expect(nodeExcerpt(undefined)).toBe('')
    expect(nodeExcerpt('  \n\t ')).toBe('')
  })

  it('超长截断加省略号', () => {
    expect(nodeExcerpt('一二三四五六七八九十', 4)).toBe('一二三四…')
    expect(nodeExcerpt('一二三四', 4)).toBe('一二三四')
  })
})

describe('firstTag（卡片底部首标签）', () => {
  it('返回首个非空标签', () => {
    expect(firstTag(['  ', 'v1.2', 'P0'])).toBe('v1.2')
  })

  it('无标签返回 null（省略 chip）', () => {
    expect(firstTag([])).toBeNull()
    expect(firstTag(undefined)).toBeNull()
  })
})

describe('recordCountLabel（纸带式记录数文案）', () => {
  it('正常计数', () => {
    expect(recordCountLabel(3)).toBe('3 条记录')
  })

  it('0/负数/非法值归为 0 条', () => {
    expect(recordCountLabel(0)).toBe('0 条记录')
    expect(recordCountLabel(-2)).toBe('0 条记录')
    expect(recordCountLabel(Number.NaN)).toBe('0 条记录')
  })
})

describe('formatUpdatedAt（检视栏更新时间）', () => {
  const now = new Date(2026, 10, 22, 16, 0, 0)

  it('当天显示 HH:mm', () => {
    expect(formatUpdatedAt(new Date(2026, 10, 22, 9, 5, 0).toISOString(), now)).toBe('09:05')
  })

  it('跨天显示 MM-DD HH:mm', () => {
    expect(formatUpdatedAt(new Date(2026, 10, 21, 23, 59, 0).toISOString(), now)).toBe('11-21 23:59')
  })

  it('空值/非法输入返回空串', () => {
    expect(formatUpdatedAt(null, now)).toBe('')
    expect(formatUpdatedAt('not-a-date', now)).toBe('')
  })
})

describe('nodeDisplayText（空白便签回退）', () => {
  it('有文本返回 trim 后文本', () => {
    expect(nodeDisplayText('  节点  ')).toBe('节点')
  })

  it('空文本回退占位', () => {
    expect(nodeDisplayText('', '未命名节点')).toBe('未命名节点')
    expect(nodeDisplayText(undefined)).toBe('（空白便签）')
  })
})
