// useMindmapStore 选中集幂等更新单测。
// 背景：React Flow onSelectionChange 回填同一选中集时，若每次都 set 新数组会引发
// effect 重放 setNodes → 再触发 onSelectionChange 的无限循环（React error #185，M2 总验收 GUI 实测抓出）。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMindmapStore } from './useMindmapStore'
import { addChild, defaultContent, serializeContent } from '../features/mindmap/content'
import { addFreeEdge } from '../features/mindmap/canvas'
import { getMindmap } from '../api/mindmaps'

vi.mock('../api/mindmaps', () => ({
  getMindmap: vi.fn(),
  saveMindmap: vi.fn(),
}))

describe('useMindmapStore.setSelectedIds（同集幂等）', () => {
  beforeEach(() => {
    useMindmapStore.setState({ selectedIds: [] })
  })

  it('空集回填空集：保持原数组引用（不触发状态变更）', () => {
    const before = useMindmapStore.getState().selectedIds
    useMindmapStore.getState().setSelectedIds([])
    expect(useMindmapStore.getState().selectedIds).toBe(before)
  })

  it('同集不同顺序/新数组：保持原数组引用', () => {
    useMindmapStore.setState({ selectedIds: ['a', 'b'] })
    const snap = useMindmapStore.getState().selectedIds
    useMindmapStore.getState().setSelectedIds(['b', 'a'])
    expect(useMindmapStore.getState().selectedIds).toBe(snap)
  })

  it('不同集：正常更新', () => {
    useMindmapStore.getState().setSelectedIds(['a'])
    expect(useMindmapStore.getState().selectedIds).toEqual(['a'])
    useMindmapStore.getState().setSelectedIds(['a', 'b'])
    expect(useMindmapStore.getState().selectedIds).toEqual(['a', 'b'])
  })
})

describe('useMindmapStore.updateEdgeLabel（统一 apply：历史/撤销/防抖保存，08 §4.3）', () => {
  beforeEach(() => {
    // 内容：根 n1 + 子 n2 + 自由边 e1（n1→n2）；假定时器避免防抖保存触发真实 API
    const c = addFreeEdge(addChild(defaultContent(), 'n1', '子'), 'n1', 'n2')
    useMindmapStore.setState({ content: c, history: { past: [], future: [] }, dirty: false, selectedIds: [] })
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    useMindmapStore.setState({ content: null, history: { past: [], future: [] } })
  })

  it('更新标签：置 dirty + 记录历史，可撤销还原', () => {
    useMindmapStore.getState().updateEdgeLabel('e1', '依赖关系')
    const s = useMindmapStore.getState()
    expect(s.content?.edges[0]?.label).toBe('依赖关系')
    expect(s.dirty).toBe(true)
    expect(s.history.past.length).toBe(1)
    s.undo()
    expect(useMindmapStore.getState().content?.edges[0]?.label).toBeNull()
  })

  it('同值更新不产生历史（apply 跳过）', () => {
    useMindmapStore.getState().updateEdgeLabel('e1', '依赖关系')
    useMindmapStore.getState().updateEdgeLabel('e1', '依赖关系')
    expect(useMindmapStore.getState().history.past.length).toBe(1)
  })
})

describe('useMindmapStore 方案A 节点摘句/标签/同级新建与自动编辑态', () => {
  beforeEach(() => {
    const c = addChild(defaultContent(), 'n1', '节点A')
    useMindmapStore.setState({ content: c, history: { past: [], future: [] }, dirty: false, selectedIds: ['n2'], editingNodeId: null })
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    useMindmapStore.setState({ content: null, history: { past: [], future: [] }, editingNodeId: null })
  })

  it('addChild 与 addSibling 使用默认标题并选中，不强制进入编辑态以便直接拖拽', () => {
    useMindmapStore.getState().addChild('n2')
    const afterChild = useMindmapStore.getState()
    expect(afterChild.editingNodeId).toBeNull()
    expect(afterChild.selectedIds).toEqual(['n3'])
    expect(afterChild.content?.nodes.n3.text).toBe('新节点')

    useMindmapStore.getState().addSibling('n2')
    const afterSib = useMindmapStore.getState()
    expect(afterSib.editingNodeId).toBeNull()
    expect(afterSib.content?.nodes.n4.parentId).toBe('n1')
    expect(afterSib.content?.nodes.n4.text).toBe('新节点')
  })

  it('updateNote / updateTags 走统一 apply 支持撤销还原', () => {
    useMindmapStore.getState().updateNote('n2', '一句话摘句')
    useMindmapStore.getState().updateTags('n2', ['核心', 'P0'])
    expect(useMindmapStore.getState().content?.nodes.n2.note).toBe('一句话摘句')
    expect(useMindmapStore.getState().content?.nodes.n2.tags).toEqual(['核心', 'P0'])

    useMindmapStore.getState().undo()
    expect(useMindmapStore.getState().content?.nodes.n2.tags).toEqual([])
    useMindmapStore.getState().undo()
    expect(useMindmapStore.getState().content?.nodes.n2.note ?? '').toBe('')
  })

  it('tidyLayout 重排坐标且保留自由连线，支持撤销还原', () => {
    let c = addChild(defaultContent(), 'n1', 'A') // n2
    c = addChild(c, 'n1', 'B') // n3
    c = addFreeEdge(c, 'n2', 'n3')
    c = {
      ...c,
      nodes: {
        ...c.nodes,
        n2: { ...c.nodes.n2, layout: { x: 999, y: 888 } },
      },
    }
    useMindmapStore.setState({ content: c, history: { past: [], future: [] }, dirty: false, selectedIds: [] })
    useMindmapStore.getState().tidyLayout()
    const tidied = useMindmapStore.getState().content!
    expect(tidied.edges).toHaveLength(1)
    expect(tidied.nodes.n2.layout?.x).toBe(260)
    useMindmapStore.getState().undo()
    expect(useMindmapStore.getState().content?.nodes.n2.layout).toEqual({ x: 999, y: 888 })
  })

  it('mergeNodes 合并后自动选中目标节点且支持撤销还原', () => {
    let c = addChild(defaultContent(), 'n1', 'A') // n2
    c = addChild(c, 'n1', 'B') // n3
    useMindmapStore.setState({ content: c, history: { past: [], future: [] }, dirty: false, selectedIds: ['n2'] })
    useMindmapStore.getState().mergeNodes('n2', 'n3')
    expect(useMindmapStore.getState().content?.nodes.n2).toBeUndefined()
    expect(useMindmapStore.getState().selectedIds).toEqual(['n3'])
    useMindmapStore.getState().undo()
    expect(useMindmapStore.getState().content?.nodes.n2).toBeDefined()
  })

  it('confirmDraft / confirmAllDrafts 支持撤销还原', () => {
    let c = addChild(defaultContent(), 'n1', '新枝A') // n2
    c = addChild(c, 'n1', '新枝B') // n3
    c = {
      ...c,
      nodes: {
        ...c.nodes,
        n2: { ...c.nodes.n2, draft: true, source: 'ai' },
        n3: { ...c.nodes.n3, draft: true, source: 'ai' },
      },
    }
    useMindmapStore.setState({ content: c, history: { past: [], future: [] }, dirty: false, selectedIds: [] })
    useMindmapStore.getState().confirmDraft('n2')
    expect(useMindmapStore.getState().content?.nodes.n2.draft).toBeUndefined()
    expect(useMindmapStore.getState().content?.nodes.n3.draft).toBe(true)

    useMindmapStore.getState().confirmAllDrafts()
    expect(useMindmapStore.getState().content?.nodes.n3.draft).toBeUndefined()

    useMindmapStore.getState().undo()
    expect(useMindmapStore.getState().content?.nodes.n3.draft).toBe(true)
  })

  it('refreshRemote 在本地干净时静默更新，本地 dirty 时跳过避免覆盖编辑', async () => {
    const base = defaultContent()
    const remote = addChild(base, 'n1', '远端新枝')
    vi.mocked(getMindmap).mockResolvedValue({
      id: 7,
      name: '主图',
      contentJson: serializeContent(remote),
      updatedAt: '2026-12-25T20:00:00',
    })
    useMindmapStore.setState({
      mindmap: { id: 7, name: '主图', updatedAt: '2026-12-25T19:00:00' },
      content: base,
      dirty: true,
      selectedIds: ['n1'],
    })
    await useMindmapStore.getState().refreshRemote(7)
    expect(getMindmap).not.toHaveBeenCalled()

    useMindmapStore.setState({ dirty: false })
    await useMindmapStore.getState().refreshRemote(7)
    expect(getMindmap).toHaveBeenCalledWith(7)
    expect(useMindmapStore.getState().content?.nodes.n2.text).toBe('远端新枝')
  })

  it('refreshRemote 在 SQLite 同秒 updatedAt 但 contentJson 变化时仍刷新', async () => {
    const base = defaultContent()
    const remote = addChild(base, 'n1', '同秒新枝')
    const sameTs = '2026-12-26T13:20:00'
    vi.mocked(getMindmap).mockResolvedValue({
      id: 7,
      name: '主图',
      contentJson: serializeContent(remote),
      updatedAt: sameTs,
    })
    useMindmapStore.setState({
      mindmap: { id: 7, name: '主图', contentJson: serializeContent(base), updatedAt: sameTs },
      content: base,
      dirty: false,
      selectedIds: ['n1'],
    })
    await useMindmapStore.getState().refreshRemote(7)
    expect(useMindmapStore.getState().content?.nodes.n2.text).toBe('同秒新枝')
  })
})
