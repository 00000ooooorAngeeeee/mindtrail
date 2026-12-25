// 统一弹性画布：左侧结构/合并手柄的命中判定与新建子节点无重叠落点计算。
// 纯函数、无 React/React Flow 依赖，便于单测。

import { descendants, getOrderedChildren, type MindmapContent } from './content'
import { LEVEL_GAP, ROW_GAP, type LayoutPoint } from './treeLayout'

export interface NodeRect {
  id: string
  x: number
  y: number
  width: number
  height: number
}

export type StructureDropIntent =
  | { kind: 'reparent'; targetId: string }
  | { kind: 'reorder'; targetId: string; position: 'before' | 'after' }
  | { kind: 'merge'; targetId: string }

/** 卡片上下外侧各扩 8px 作为排序热区缓冲。 */
const OUTER_BAND = 8
/** 卡片上下各 24% 高度作为同级前/后插入热区（中间 52% 为挂为子节点）。 */
const EDGE_RATIO = 0.24

/**
 * 依据指针 flow 坐标与 Ctrl 状态判定左侧结构手柄的落点意图：
 * - 自动排除 sourceId 自身及其所有后代（防止成环）
 * - 按住 Ctrl：命中卡片即判定为 merge（合并到此节点）
 * - 非 Ctrl：根节点一律判定为 reparent；其余节点上下 24%（含外扩 8px）为 reorder before/after，中部为 reparent
 * - 未命中任何合法节点返回 null
 */
export function hitTestStructureDrop(
  sourceId: string,
  pointerFlowPos: LayoutPoint,
  ctrlHeld: boolean,
  rects: NodeRect[],
  content: MindmapContent,
): StructureDropIntent | null {
  if (!content.nodes[sourceId]) return null
  const blocked = descendants(content, sourceId)
  blocked.add(sourceId)

  let best: NodeRect | null = null
  let bestDist = Infinity

  for (const r of rects) {
    if (blocked.has(r.id) || !content.nodes[r.id]) continue
    if (r.width <= 0 || r.height <= 0) continue
    const inX = pointerFlowPos.x >= r.x && pointerFlowPos.x <= r.x + r.width
    const inY = pointerFlowPos.y >= r.y - OUTER_BAND && pointerFlowPos.y <= r.y + r.height + OUTER_BAND
    if (!inX || !inY) continue
    const cy = r.y + r.height / 2
    const dist = Math.abs(pointerFlowPos.y - cy)
    if (dist <= bestDist) {
      bestDist = dist
      best = r
    }
  }

  if (!best) return null
  if (ctrlHeld) return { kind: 'merge', targetId: best.id }
  if (best.id === content.rootNodeId || content.nodes[best.id].parentId === null) {
    return { kind: 'reparent', targetId: best.id }
  }
  const topThreshold = best.y + best.height * EDGE_RATIO
  const bottomThreshold = best.y + best.height * (1 - EDGE_RATIO)
  if (pointerFlowPos.y <= topThreshold) {
    return { kind: 'reorder', targetId: best.id, position: 'before' }
  }
  if (pointerFlowPos.y >= bottomThreshold) {
    return { kind: 'reorder', targetId: best.id, position: 'after' }
  }
  return { kind: 'reparent', targetId: best.id }
}

/**
 * 为指定父节点计算新建子节点的默认右侧无重叠落点：
 * - 无已有子节点的坐标：放在父节点右侧 (parent.x + levelGap, parent.y)
 * - 已有子节点：放在父节点右侧，垂直方向接在最下方子节点之后 (parent.x + levelGap, maxChildY + rowGap)
 */
export function computeNewChildLayout(
  parentId: string,
  content: MindmapContent,
  positions: Map<string, LayoutPoint>,
  levelGap = LEVEL_GAP,
  rowGap = ROW_GAP,
): LayoutPoint | null {
  const parentPos = positions.get(parentId)
  if (!parentPos) return null

  const kids = getOrderedChildren(content, parentId)
  let maxChildY: number | null = null
  for (const cid of kids) {
    const p = positions.get(cid)
    if (!p) continue
    if (maxChildY === null || p.y > maxChildY) maxChildY = p.y
  }
  if (maxChildY === null) {
    return { x: Math.round(parentPos.x + levelGap), y: Math.round(parentPos.y) }
  }
  return { x: Math.round(parentPos.x + levelGap), y: Math.round(maxChildY + rowGap) }
}
