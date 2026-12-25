import { describe, expect, it } from 'vitest'
import { addChild, defaultContent } from './content'
import { computeNewChildLayout, hitTestStructureDrop, type NodeRect } from './structureDrag'
import { LEVEL_GAP, ROW_GAP, type LayoutPoint } from './treeLayout'

function sampleTree() {
  let c = defaultContent()
  c = addChild(c, 'n1', 'A') // n2
  c = addChild(c, 'n2', 'A1') // n3
  c = addChild(c, 'n1', 'B') // n4
  return c
}

const rects: NodeRect[] = [
  { id: 'n1', x: 0, y: 0, width: 200, height: 100 },
  { id: 'n2', x: 260, y: 0, width: 200, height: 100 },
  { id: 'n3', x: 520, y: 0, width: 200, height: 100 },
  { id: 'n4', x: 260, y: 120, width: 200, height: 100 },
]

describe('hitTestStructureDrop', () => {
  it('命中普通节点中部返回 reparent', () => {
    const c = sampleTree()
    expect(hitTestStructureDrop('n4', { x: 320, y: 50 }, false, rects, c)).toEqual({
      kind: 'reparent',
      targetId: 'n2',
    })
  })

  it('命中非根节点上部 24%（含外扩 8px）返回 reorder before', () => {
    const c = sampleTree()
    expect(hitTestStructureDrop('n4', { x: 320, y: 10 }, false, rects, c)).toEqual({
      kind: 'reorder',
      targetId: 'n2',
      position: 'before',
    })
    expect(hitTestStructureDrop('n4', { x: 320, y: -5 }, false, rects, c)).toEqual({
      kind: 'reorder',
      targetId: 'n2',
      position: 'before',
    })
  })

  it('命中非根节点下部 24%（含外扩 8px）返回 reorder after', () => {
    const c = sampleTree()
    expect(hitTestStructureDrop('n4', { x: 320, y: 90 }, false, rects, c)).toEqual({
      kind: 'reorder',
      targetId: 'n2',
      position: 'after',
    })
    expect(hitTestStructureDrop('n4', { x: 320, y: 106 }, false, rects, c)).toEqual({
      kind: 'reorder',
      targetId: 'n2',
      position: 'after',
    })
  })

  it('命中根节点上下边缘仍返回 reparent（不可在根前后插同级）', () => {
    const c = sampleTree()
    expect(hitTestStructureDrop('n4', { x: 100, y: 5 }, false, rects, c)).toEqual({
      kind: 'reparent',
      targetId: 'n1',
    })
    expect(hitTestStructureDrop('n4', { x: 100, y: 95 }, false, rects, c)).toEqual({
      kind: 'reparent',
      targetId: 'n1',
    })
  })

  it('按住 Ctrl 命中合法节点返回 merge', () => {
    const c = sampleTree()
    expect(hitTestStructureDrop('n4', { x: 320, y: 10 }, true, rects, c)).toEqual({
      kind: 'merge',
      targetId: 'n2',
    })
    expect(hitTestStructureDrop('n4', { x: 100, y: 50 }, true, rects, c)).toEqual({
      kind: 'merge',
      targetId: 'n1',
    })
  })

  it('自动排除自身及后代节点（防成环）', () => {
    const c = sampleTree()
    // n2 的后代是 n3
    expect(hitTestStructureDrop('n2', { x: 320, y: 50 }, false, rects, c)).toBeNull()
    expect(hitTestStructureDrop('n2', { x: 600, y: 50 }, false, rects, c)).toBeNull()
    expect(hitTestStructureDrop('n2', { x: 600, y: 50 }, true, rects, c)).toBeNull()
  })

  it('未命中任何节点返回 null', () => {
    const c = sampleTree()
    expect(hitTestStructureDrop('n4', { x: 900, y: 900 }, false, rects, c)).toBeNull()
  })
})

describe('computeNewChildLayout', () => {
  it('父节点尚无子节点时放在右侧同高度', () => {
    const c = sampleTree()
    const pos = new Map<string, LayoutPoint>([['n4', { x: 260, y: 120 }]])
    expect(computeNewChildLayout('n4', c, pos)).toEqual({ x: 260 + LEVEL_GAP, y: 120 })
  })

  it('父节点已有子节点时放在最下方子节点之下 rowGap 处', () => {
    const c = sampleTree()
    const pos = new Map<string, LayoutPoint>([
      ['n1', { x: 0, y: 0 }],
      ['n2', { x: 260, y: 0 }],
      ['n4', { x: 260, y: 180 }],
    ])
    expect(computeNewChildLayout('n1', c, pos)).toEqual({ x: LEVEL_GAP, y: 180 + ROW_GAP })
  })

  it('父节点不在 positions 中时返回 null', () => {
    const c = sampleTree()
    expect(computeNewChildLayout('n1', c, new Map())).toBeNull()
  })
})
