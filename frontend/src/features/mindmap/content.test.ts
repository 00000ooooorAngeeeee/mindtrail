import { describe, expect, it } from 'vitest'
import {
  addChild,
  addSibling,
  addStickyNote,
  confirmAllDraftNodes,
  confirmDraftNode,
  countDraftNodes,
  defaultContent,
  deleteNodes,
  deleteSubtree,
  descendants,
  getOrderedChildren,
  mergeNodes,
  moveNode,
  nextEdgeId,
  nextNodeId,
  parseContent,
  reorderSibling,
  reparentNode,
  serializeContent,
  toggleCollapse,
  updateEdgeLabel,
  updateNodeCommit,
  updateNodeNote,
  updateNodesStyle,
  updateNodeTags,
  updateNodeText,
} from './content'
import type { MindmapContent } from './content'

describe('parseContent / serializeContent', () => {
  it('空值回退默认内容（单根节点「中心主题」）', () => {
    const c = parseContent(null)
    expect(c.rootNodeId).toBe('n1')
    expect(c.nodes.n1.text).toBe('中心主题')
    expect(parseContent('  ').rootNodeId).toBe('n1')
  })

  it('序列化后解析往返一致', () => {
    const c = addChild(defaultContent(), 'n1', '子')
    const back = parseContent(serializeContent(c))
    expect(back.nodes.n2.text).toBe('子')
    expect(back.nodes.n2.parentId).toBe('n1')
  })

  it('非法 JSON 抛错', () => {
    expect(() => parseContent('{not-json')).toThrow('合法 JSON')
  })
})

describe('节点/边 id 生成', () => {
  it('nextNodeId 取现有最大数字 +1', () => {
    expect(nextNodeId(defaultContent())).toBe('n2')
  })

  it('nextEdgeId 从 e1 开始', () => {
    expect(nextEdgeId(defaultContent())).toBe('e1')
  })
})

describe('节点增删改移折叠（纯函数）', () => {
  it('addChild 挂到指定父节点并分配新 id', () => {
    const c = addChild(defaultContent(), 'n1', '子节点')
    expect(c.nodes.n2.parentId).toBe('n1')
    expect(c.nodes.n2.text).toBe('子节点')
  })

  it('addChild 可带布局坐标（画布模式在点击处加节点），缺省为 null', () => {
    const c = addChild(defaultContent(), 'n1', '', { x: 100, y: 200 })
    expect(c.nodes.n2.layout).toEqual({ x: 100, y: 200 })
    expect(addChild(defaultContent(), 'n1').nodes.n2.layout).toBeNull()
  })

  it('updateNodeText 更新文本', () => {
    const c = updateNodeText(defaultContent(), 'n1', '改后的主题')
    expect(c.nodes.n1.text).toBe('改后的主题')
  })

  it('deleteSubtree 删除节点及其后代，根不可删', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', 'a') // n2
    c = addChild(c, 'n2', 'b') // n3
    c = deleteSubtree(c, 'n2')
    expect(c.nodes.n2).toBeUndefined()
    expect(c.nodes.n3).toBeUndefined()
    expect(deleteSubtree(c, 'n1')).toBe(c) // 根不可删
  })

  it('moveNode 改层级', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', 'a') // n2
    c = addChild(c, 'n1', 'b') // n3
    const moved = moveNode(c, 'n3', 'n2')
    expect(moved.nodes.n3.parentId).toBe('n2')
  })

  it('moveNode 拒绝环（移到自身后代）', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', 'a') // n2
    c = addChild(c, 'n2', 'b') // n3
    c = addChild(c, 'n3', 'c') // n4
    expect(moveNode(c, 'n2', 'n4')).toBe(c)
  })

  it('moveNode 根不可移', () => {
    const c = addChild(defaultContent(), 'n1', 'a') // n2
    expect(moveNode(c, 'n1', 'n2')).toBe(c)
  })

  it('toggleCollapse 切换折叠状态', () => {
    const c = addChild(defaultContent(), 'n1', 'a') // n2
    const collapsed = toggleCollapse(c, 'n2')
    expect(collapsed.nodes.n2.collapsed).toBe(true)
    expect(toggleCollapse(collapsed, 'n2').nodes.n2.collapsed).toBe(false)
  })

  it('descendants 返回后代集合（不含自身）', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', 'a') // n2
    c = addChild(c, 'n2', 'b') // n3
    expect(descendants(c, 'n2')).toEqual(new Set(['n3']))
  })
})

describe('addStickyNote（自由便签，PRD B2.5）', () => {
  it('新增便签：text 为空、sticky 标记、挂根节点、默认琥珀色、可带坐标', () => {
    const c = addStickyNote(defaultContent(), { x: 100, y: 200 })
    const n = c.nodes.n2
    expect(n.text).toBe('')
    expect(n.sticky).toBe(true)
    expect(n.parentId).toBe('n1')
    expect(n.style.color).toBe('amber')
    expect(n.layout).toEqual({ x: 100, y: 200 })
  })

  it('缺省坐标为 null', () => {
    expect(addStickyNote(defaultContent()).nodes.n2.layout).toBeNull()
  })

  it('指定父节点时挂到该节点（选中节点添加便签）；父节点不存在回退根节点', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', '分支') // n2
    const withParent = addStickyNote(c, null, 'n2')
    expect(withParent.nodes.n3.parentId).toBe('n2')
    const fallback = addStickyNote(c, null, 'n99')
    expect(fallback.nodes.n3.parentId).toBe('n1')
  })
})

describe('deleteNodes（批量删除，PRD B2.6）', () => {
  it('删除多个节点及其子树，根跳过', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', 'a') // n2
    c = addChild(c, 'n2', 'b') // n3（n2 子树）
    c = addChild(c, 'n1', 'c') // n4
    const out = deleteNodes(c, ['n2', 'n4'])
    expect(out.nodes.n2).toBeUndefined()
    expect(out.nodes.n3).toBeUndefined() // 子树级联
    expect(out.nodes.n4).toBeUndefined()
    expect(out.nodes.n1).toBeDefined()
  })

  it('选中子树根与后代时按并集只删一次', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', 'a') // n2
    c = addChild(c, 'n2', 'b') // n3
    const out = deleteNodes(c, ['n2', 'n3'])
    expect(out.nodes.n2).toBeUndefined()
    expect(out.nodes.n3).toBeUndefined()
  })

  it('空列表或全为根返回原内容', () => {
    const c = defaultContent()
    expect(deleteNodes(c, [])).toBe(c)
    expect(deleteNodes(c, ['n1'])).toBe(c) // 根不可删
  })
})

describe('updateNodesStyle（批量设色/设形，PRD B2.6）', () => {
  it('批量合并更新多个节点样式，未选中不变', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', 'a') // n2
    c = addChild(c, 'n1', 'b') // n3
    const out = updateNodesStyle(c, ['n2', 'n3'], { shape: 'diamond', color: 'red' })
    expect(out.nodes.n2.style).toEqual({ color: 'red', bold: false, shape: 'diamond' })
    expect(out.nodes.n3.style).toEqual({ color: 'red', bold: false, shape: 'diamond' })
    expect(out.nodes.n1.style.shape).toBe('rounded')
  })

  it('节点不存在跳过', () => {
    const c = defaultContent()
    expect(updateNodesStyle(c, ['n99'], { shape: 'rect' })).toBe(c)
  })
})

describe('parseContent 归一化 sticky 字段（旧数据缺省 false）', () => {
  it('缺省为 false，显式 true 保留', () => {
    const legacy = parseContent(
      JSON.stringify({ rootNodeId: 'n1', nodes: { n1: { id: 'n1', text: 'x', style: {}, parentId: null } }, edges: [] }),
    )
    expect(legacy.nodes.n1.sticky).toBe(false)
    const withSticky = parseContent(
      JSON.stringify({
        rootNodeId: 'n1',
        nodes: { n1: { id: 'n1', text: '', sticky: true, style: {}, parentId: null } },
        edges: [],
      }),
    )
    expect(withSticky.nodes.n1.sticky).toBe(true)
  })
})

describe('updateEdgeLabel（自由边标签，PRD B2.2 P1「可编辑标签」）', () => {
  function withEdge(): MindmapContent {
    return { ...defaultContent(), edges: [{ id: 'e1', source: 'n1', target: 'n2', type: 'free', label: null }] }
  }

  it('设置标签（去除首尾空白）', () => {
    const out = updateEdgeLabel(withEdge(), 'e1', '  依赖关系  ')
    expect(out.edges[0].label).toBe('依赖关系')
  })

  it('空白视为清除（置 null）', () => {
    const c = updateEdgeLabel(withEdge(), 'e1', '依赖关系')
    const cleared = updateEdgeLabel(c, 'e1', '   ')
    expect(cleared.edges[0].label).toBeNull()
  })

  it('边不存在返回原内容（引用相等）', () => {
    const c = withEdge()
    expect(updateEdgeLabel(c, 'e99', 'x')).toBe(c)
  })

  it('同值无变化返回原内容（apply 跳过，不产生历史）', () => {
    const c = updateEdgeLabel(withEdge(), 'e1', '依赖关系')
    expect(updateEdgeLabel(c, 'e1', '依赖关系')).toBe(c)
  })
})

describe('addSibling / updateNodeNote / updateNodeTags（方案A 检视栏即点即改）', () => {
  it('addSibling：非根节点挂到同一父节点下，根节点退化为新建子节点', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', '兄') // n2
    const withSib = addSibling(c, 'n2', '弟')
    expect(withSib.nodes.n3.parentId).toBe('n1')
    expect(withSib.nodes.n3.text).toBe('弟')

    const fromRoot = addSibling(c, 'n1', '根子')
    expect(fromRoot.nodes.n3.parentId).toBe('n1')
  })

  it('updateNodeNote：更新摘句且同值返回原引用', () => {
    const c = defaultContent()
    const updated = updateNodeNote(c, 'n1', '记录、思考、检索、交付。')
    expect(updated.nodes.n1.note).toBe('记录、思考、检索、交付。')
    expect(updateNodeNote(updated, 'n1', '记录、思考、检索、交付。')).toBe(updated)
  })

  it('updateNodeTags：去空白、保序去重且同值返回原引用', () => {
    const c = defaultContent()
    const updated = updateNodeTags(c, 'n1', [' P0 ', '', '核心', 'P0', 'v1.2'])
    expect(updated.nodes.n1.tags).toEqual(['P0', '核心', 'v1.2'])
    expect(updateNodeTags(updated, 'n1', ['P0', '核心', 'v1.2'])).toBe(updated)
  })
})

describe('统一弹性画布：order / reparentNode / reorderSibling / mergeNodes', () => {
  it('reparentNode 重挂节点并维护 order 与可选坐标', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', 'A') // n2
    c = addChild(c, 'n1', 'B') // n3
    const out = reparentNode(c, 'n3', 'n2', { x: 520.4, y: 80.6 })
    expect(out.nodes.n3.parentId).toBe('n2')
    expect(out.nodes.n3.layout).toEqual({ x: 520, y: 81 })
    expect(getOrderedChildren(out, 'n2')).toEqual(['n3'])
  })

  it('reorderSibling 支持同父重排与跨父插入', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', 'A') // n2
    c = addChild(c, 'n1', 'B') // n3
    c = addChild(c, 'n1', 'C') // n4
    const moved = reorderSibling(c, 'n4', 'n2', 'before')
    expect(getOrderedChildren(moved, 'n1')).toEqual(['n4', 'n2', 'n3'])
    const movedAfter = reorderSibling(moved, 'n4', 'n3', 'after')
    expect(getOrderedChildren(movedAfter, 'n1')).toEqual(['n2', 'n3', 'n4'])
  })

  it('mergeNodes 无损合并标题/备注/标签/子节点/自由边，并拒绝成环与合并根', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', '源节点') // n2
    c = addChild(c, 'n2', '源孩子') // n3
    c = addChild(c, 'n1', '目标节点') // n4
    c = updateNodeNote(c, 'n2', '源备注')
    c = updateNodeNote(c, 'n4', '目标备注')
    c = updateNodeTags(c, 'n2', ['P0', '源标签'])
    c = updateNodeTags(c, 'n4', ['P0', '目标标签'])
    c = {
      ...c,
      edges: [
        { id: 'e1', source: 'n2', target: 'n4', type: 'free', label: '自环后丢弃' },
        { id: 'e2', source: 'n1', target: 'n2', type: 'free', label: '依赖' },
        { id: 'e3', source: 'n1', target: 'n4', type: 'free', label: null },
      ],
    }

    expect(mergeNodes(c, 'n1', 'n4')).toBe(c) // 根不可作为 source
    expect(mergeNodes(c, 'n2', 'n3')).toBe(c) // 不可并入自身后代

    const merged = mergeNodes(c, 'n2', 'n4')
    expect(merged.nodes.n2).toBeUndefined()
    expect(merged.nodes.n4.text).toBe('目标节点')
    expect(merged.nodes.n4.note).toBe('目标备注\n\n【合并自：源节点】\n\n源备注')
    expect(merged.nodes.n4.tags).toEqual(['P0', '目标标签', '源标签'])
    expect(merged.nodes.n3.parentId).toBe('n4')
    // 自环丢弃，重复边 n1->n4 去重并保留非空 label「依赖」
    expect(merged.edges).toHaveLength(1)
    expect(merged.edges[0]).toMatchObject({ source: 'n1', target: 'n4', label: '依赖' })
  })

  it('mergeNodes 当目标标题为空时直接继承源标题', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', '源标题') // n2
    c = addChild(c, 'n1', '') // n3
    const merged = mergeNodes(c, 'n2', 'n3')
    expect(merged.nodes.n3.text).toBe('源标题')
    expect(merged.nodes.n3.note).toBeUndefined()
  })
})

describe('AI 草稿新枝：draft / source / 转正纯函数', () => {
  it('parseContent 保留 draft 与 source 字段', () => {
    const raw = JSON.stringify({
      version: 1,
      rootNodeId: 'n1',
      nodes: {
        n1: { id: 'n1', text: '根', style: {}, parentId: null, layout: null, collapsed: false, sticky: false },
        n2: {
          id: 'n2',
          text: '新枝',
          style: {},
          parentId: 'n1',
          layout: { x: 260, y: 0 },
          collapsed: false,
          sticky: false,
          draft: true,
          source: 'ai',
        },
      },
      edges: [],
    })
    const parsed = parseContent(raw)
    expect(parsed.nodes.n2.draft).toBe(true)
    expect(parsed.nodes.n2.source).toBe('ai')
    expect(countDraftNodes(parsed)).toBe(1)
  })

  it('confirmDraftNode 与 confirmAllDraftNodes 可清除草稿态且幂等', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', '新枝1') // n2
    c = addChild(c, 'n1', '新枝2') // n3
    c = {
      ...c,
      nodes: {
        ...c.nodes,
        n2: { ...c.nodes.n2, draft: true, source: 'ai' },
        n3: { ...c.nodes.n3, draft: true, source: 'ai' },
      },
    }
    expect(countDraftNodes(c)).toBe(2)
    const one = confirmDraftNode(c, 'n2')
    expect(one.nodes.n2.draft).toBeUndefined()
    expect(one.nodes.n3.draft).toBe(true)
    expect(confirmDraftNode(one, 'n2')).toBe(one)

    const all = confirmAllDraftNodes(one)
    expect(countDraftNodes(all)).toBe(0)
    expect(confirmAllDraftNodes(all)).toBe(all)
  })

  it('编辑标题、调整层级/顺序与合并时自动将草稿新枝转正', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', 'A') // n2
    c = addChild(c, 'n1', 'B') // n3
    c = {
      ...c,
      nodes: {
        ...c.nodes,
        n2: { ...c.nodes.n2, draft: true, source: 'ai' },
        n3: { ...c.nodes.n3, draft: true, source: 'ai' },
      },
    }
    expect(updateNodeText(c, 'n2', 'A改').nodes.n2.draft).toBeUndefined()
    expect(reparentNode(c, 'n3', 'n2').nodes.n3.draft).toBeUndefined()
    expect(reorderSibling(c, 'n3', 'n2', 'before').nodes.n3.draft).toBeUndefined()
    expect(mergeNodes(c, 'n2', 'n3').nodes.n3.draft).toBeUndefined()
  })

  it('节点轻提交标记 commit 支持解析、更新、合并继承与清除', () => {
    let c = defaultContent()
    c = addChild(c, 'n1', '托盘常驻') // n2
    c = addChild(c, 'n1', '系统设置') // n3
    c = updateNodeCommit(c, 'n2', { message: 'feat(desktop): 新增系统托盘', time: '2026-12-26T14:49:00' })
    expect(c.nodes.n2.commit).toEqual({ message: 'feat(desktop): 新增系统托盘', time: '2026-12-26T14:49:00' })

    const parsed = parseContent(JSON.stringify(c))
    expect(parsed.nodes.n2.commit).toEqual({ message: 'feat(desktop): 新增系统托盘', time: '2026-12-26T14:49:00' })

    const merged = mergeNodes(c, 'n2', 'n3')
    expect(merged.nodes.n3.commit).toEqual({ message: 'feat(desktop): 新增系统托盘', time: '2026-12-26T14:49:00' })

    const cleared = updateNodeCommit(merged, 'n3', null)
    expect(cleared.nodes.n3.commit).toBeUndefined()
  })
})
