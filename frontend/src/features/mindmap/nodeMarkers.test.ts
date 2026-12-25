import { describe, expect, it } from 'vitest'
import {
  PRIMARY_ENTRY_TYPES,
  SECONDARY_ENTRY_TYPES,
  SHORT_TYPE_LABELS,
  summarizeNodeMarkers,
} from './nodeMarkers'

describe('nodeMarkers 精简类型与卡片微标', () => {
  it('日常主类型精简为 4 类且与其余 7 类互斥完整', () => {
    expect(PRIMARY_ENTRY_TYPES).toEqual(['decision', 'error', 'artifact', 'next'])
    expect(PRIMARY_ENTRY_TYPES.map((t) => SHORT_TYPE_LABELS[t])).toEqual(['拍板', '踩坑', '进展', '待办'])
    expect(SECONDARY_ENTRY_TYPES).toHaveLength(7)
    const all = new Set([...PRIMARY_ENTRY_TYPES, ...SECONDARY_ENTRY_TYPES])
    expect(all.size).toBe(11)
  })

  it('summarizeNodeMarkers 按 踩坑 > 拍板 > 待办 > 进展 排序并统计溢出数', () => {
    const out = summarizeNodeMarkers(
      [
        { type: 'artifact', count: 3 },
        { type: 'note', count: 1 },
        { type: 'decision', count: 2 },
        { type: 'error', count: 1 },
        { type: 'next', count: 4 },
      ],
      3,
    )
    expect(out.visible).toEqual([
      { type: 'error', label: '踩坑', count: 1 },
      { type: 'decision', label: '拍板', count: 2 },
      { type: 'next', label: '待办', count: 4 },
    ])
    expect(out.overflowCount).toBe(2)
  })

  it('空输入或 count<=0 返回空数组', () => {
    expect(summarizeNodeMarkers(undefined)).toEqual({ visible: [], overflowCount: 0 })
    expect(summarizeNodeMarkers([{ type: 'error', count: 0 }])).toEqual({ visible: [], overflowCount: 0 })
  })
})
