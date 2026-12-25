// 精简条目类型体系 + 节点卡片可见语义微标聚合（纯函数，无 React 依赖）。
import type { EntryType, NodeTypeBadge } from '../../api/types'

/** 日常高频记录的 4 个直觉主类型（与 MCP trailmind_log_milestone 4 类对齐）。 */
export const PRIMARY_ENTRY_TYPES: readonly EntryType[] = ['decision', 'error', 'artifact', 'next'] as const

/** 兼容既有数据的其余 7 类（收进「…」更多下拉，不干扰日常快速记录）。 */
export const SECONDARY_ENTRY_TYPES: readonly EntryType[] = [
  'goal',
  'context',
  'prompt',
  'action',
  'test',
  'review',
  'note',
] as const

/** 短展示名映射（2 字直觉词，便于胶囊与节点卡片微标紧凑排版）。 */
export const SHORT_TYPE_LABELS: Record<EntryType, string> = {
  decision: '拍板',
  error: '踩坑',
  artifact: '进展',
  next: '待办',
  goal: '目标',
  context: '背景',
  prompt: '指令',
  action: '操作',
  test: '验证',
  review: '复盘',
  note: '备注',
}

/** 节点卡片微标展示优先级：踩坑 > 拍板 > 待办 > 进展 > 其余。 */
const PRIORITY_ORDER: Record<EntryType, number> = {
  error: 0,
  decision: 1,
  next: 2,
  artifact: 3,
  goal: 4,
  test: 5,
  action: 6,
  context: 7,
  prompt: 8,
  review: 9,
  note: 10,
}

export interface NodeMarkerItem {
  type: EntryType
  label: string
  count: number
}

export interface NodeMarkerSummary {
  visible: NodeMarkerItem[]
  overflowCount: number
}

/** 将后端聚合的类型徽标按优先级排序并截断为卡片上可直读的紧凑微标集合。 */
export function summarizeNodeMarkers(badges: NodeTypeBadge[] | undefined, maxVisible = 3): NodeMarkerSummary {
  if (!badges || badges.length === 0) {
    return { visible: [], overflowCount: 0 }
  }
  const filtered = badges
    .filter((b) => b.count > 0)
    .slice()
    .sort((a, b) => {
      const pa = PRIORITY_ORDER[a.type] ?? 99
      const pb = PRIORITY_ORDER[b.type] ?? 99
      if (pa !== pb) return pa - pb
      return b.count - a.count
    })

  const limit = Math.max(0, maxVisible)
  const visible = filtered.slice(0, limit).map((b) => ({
    type: b.type,
    label: SHORT_TYPE_LABELS[b.type] ?? b.type,
    count: b.count,
  }))
  const overflowCount = Math.max(0, filtered.length - visible.length)
  return { visible, overflowCount }
}
