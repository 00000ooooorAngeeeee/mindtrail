// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mindmap } from '../../api/types'
import { useMindmapStore } from '../../store/useMindmapStore'
import { MindMapEditor } from './MindMapEditor'

const { rfHolder, mockGetMindmap, mockSaveMindmap, mockGetMindmapLinks, mockGetMindmapLinkSummary } = vi.hoisted(() => ({
  rfHolder: {
    instance: null as null | {
      fitView: ReturnType<typeof vi.fn>
      setViewport: ReturnType<typeof vi.fn>
      setCenter: ReturnType<typeof vi.fn>
      getViewport: ReturnType<typeof vi.fn>
      getZoom: ReturnType<typeof vi.fn>
      getNodes: () => Array<{ id: string; position: { x: number; y: number }; measured: { width: number; height: number } }>
      getNodesBounds: ReturnType<typeof vi.fn>
      flowToScreenPosition: ReturnType<typeof vi.fn>
    },
    nodes: [] as Array<{ id: string; position: { x: number; y: number }; measured: { width: number; height: number } }>,
    viewport: { x: 0, y: 0, zoom: 1 },
    onNodeDragStop: null as null | ((e: MouseEvent, node: unknown, draggedNodes: unknown[]) => void),
    onMove: null as null | ((e: unknown, vp: { x: number; y: number; zoom: number }) => void),
  },
  mockGetMindmap: vi.fn(),
  mockSaveMindmap: vi.fn(),
  mockGetMindmapLinks: vi.fn(),
  mockGetMindmapLinkSummary: vi.fn(),
}))

vi.mock('../../api/mindmaps', () => ({
  getMindmap: (...args: unknown[]) => mockGetMindmap(...args),
  saveMindmap: (...args: unknown[]) => mockSaveMindmap(...args),
  exportMindmap: vi.fn(),
}))

vi.mock('../../api/linkage', () => ({
  getMindmapLinks: (...args: unknown[]) => mockGetMindmapLinks(...args),
  getMindmapLinkSummary: (...args: unknown[]) => mockGetMindmapLinkSummary(...args),
  replaceNodeLinks: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../api/events', () => ({
  subscribeLiveEvents: () => () => {},
}))

vi.mock('../session/SessionTape', () => ({
  ENTRY_DRAG_MIME: 'application/x-trailmind-entry',
  SessionTape: () => null,
}))

vi.mock('../linkage/NodeEntryLinkDialog', () => ({
  NodeEntryLinkDialog: () => null,
}))

vi.mock('../linkage/NodeLinksPopover', () => ({
  NodeLinksPopover: () => null,
}))

vi.mock('./NodeInspector', () => ({
  NodeInspector: () => null,
}))

vi.mock('@xyflow/react', async () => {
  const React = await import('react')
  return {
    Background: () => null,
    BackgroundVariant: { Dots: 'dots' },
    MarkerType: { ArrowClosed: 'arrowclosed' },
    useUpdateNodeInternals: () => () => {},
    useReactFlow: () => rfHolder.instance,
    useNodesState: (initial: Array<{ id: string; position: { x: number; y: number } }>) => {
      const [nodes, setNodes] = React.useState(initial)
      React.useEffect(() => {
        rfHolder.nodes = nodes.map((n) => ({
          id: n.id,
          position: n.position,
          measured: { width: 210, height: 88 },
        }))
      }, [nodes])
      return [nodes, setNodes, () => {}]
    },
    useEdgesState: (initial: unknown[]) => {
      const [edges, setEdges] = React.useState(initial)
      return [edges, setEdges, () => {}]
    },
    ReactFlow: ({
      children,
      onInit,
      onNodeDragStop,
      onMove,
    }: {
      children?: React.ReactNode
      onInit?: (inst: typeof rfHolder.instance) => void
      onNodeDragStop?: typeof rfHolder.onNodeDragStop
      onMove?: typeof rfHolder.onMove
    }) => {
      rfHolder.onNodeDragStop = onNodeDragStop ?? null
      rfHolder.onMove = onMove ?? null
      React.useEffect(() => {
        if (rfHolder.instance) onInit?.(rfHolder.instance)
      }, [onInit])
      return <div data-testid="rf-mock">{children}</div>
    },
  }
})

const fixtureMindmap: Mindmap = {
  id: 101,
  workspaceId: 1,
  name: '缩放回归测试',
  contentJson: JSON.stringify({
    version: 1,
    rootNodeId: 'root',
    nodes: {
      root: {
        id: 'root',
        text: '根节点',
        parentId: null,
        childrenIds: ['n1'],
        collapsed: false,
        style: {},
        layout: { x: 0, y: 0 },
      },
      n1: {
        id: 'n1',
        text: '子节点',
        parentId: 'root',
        childrenIds: [],
        collapsed: false,
        style: {},
        layout: { x: 300, y: 0 },
      },
    },
    edges: [],
  }),
  nodeCount: 2,
  createdAt: '2026-12-27T10:00:00',
  updatedAt: '2026-12-27T10:00:00',
}

async function flushAsync(ms = 0) {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    if (ms > 0) {
      vi.advanceTimersByTime(ms)
    } else {
      vi.runOnlyPendingTimers()
    }
    await Promise.resolve()
  })
}

describe('MindMapEditor 缩放稳定性回归', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    rfHolder.nodes = []
    rfHolder.viewport = { x: 0, y: 0, zoom: 1 }
    rfHolder.onNodeDragStop = null
    rfHolder.onMove = null
    rfHolder.instance = {
      fitView: vi.fn(),
      setViewport: vi.fn(),
      setCenter: vi.fn(),
      getViewport: vi.fn(() => rfHolder.viewport),
      getZoom: vi.fn(() => rfHolder.viewport.zoom),
      getNodes: () => rfHolder.nodes,
      getNodesBounds: vi.fn(() => ({ x: -200, y: -100, width: 2000, height: 1200 })),
      flowToScreenPosition: vi.fn(({ x, y }: { x: number; y: number }) => ({ x, y })),
    }
    mockGetMindmap.mockResolvedValue(fixtureMindmap)
    mockSaveMindmap.mockResolvedValue({ ...fixtureMindmap, updatedAt: '2026-12-27T10:00:01' })
    mockGetMindmapLinks.mockResolvedValue({})
    mockGetMindmapLinkSummary.mockResolvedValue({})
    useMindmapStore.setState({
      mindmap: null,
      content: null,
      history: { past: [], future: [] },
      selectedIds: [],
      editingNodeId: null,
      loading: false,
      saving: false,
      dirty: false,
      error: null,
    })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('首开导图仅执行一次初始 fitView，放大到 125% 后拖动节点/增删节点/调整窗口均不重置缩放，语义缩放按 72% 切换概览态，显式点击适应视图才触发', async () => {
    const { container } = render(<MindMapEditor mindmapId={101} sessionId={null} inspectorSlot={null} />)

    // 1. 首开导图完成测量后，仅执行一次初始 fitView（padding 收紧为 0.08）。
    await flushAsync(50)
    await flushAsync(50)
    expect(rfHolder.instance!.fitView).toHaveBeenCalledTimes(1)
    expect(rfHolder.instance!.fitView).toHaveBeenLastCalledWith({ padding: 0.08 })

    // 2. 语义缩放：zoom < 0.72 进入概览态，≥ 0.72 恢复完整细节。
    const canvasEl = container.querySelector('.mm-canvas')
    expect(canvasEl).not.toBeNull()
    rfHolder.viewport = { x: 0, y: 0, zoom: 0.55 }
    await act(async () => {
      rfHolder.onMove?.({}, rfHolder.viewport)
    })
    expect(canvasEl!.classList.contains('is-zoom-overview')).toBe(true)

    rfHolder.viewport = { x: 0, y: 0, zoom: 0.75 }
    await act(async () => {
      rfHolder.onMove?.({}, rfHolder.viewport)
    })
    expect(canvasEl!.classList.contains('is-zoom-overview')).toBe(false)

    // 3. 用户手动缩放到 125% 后拖动节点放手：坐标应更新，且不再次触发 fitView。
    rfHolder.viewport = { x: -120, y: -60, zoom: 1.25 }
    await act(async () => {
      rfHolder.onMove?.({}, rfHolder.viewport)
    })
    expect(screen.getByTitle('适应视图').textContent).toBe('125%')
    expect(canvasEl!.classList.contains('is-zoom-overview')).toBe(false)

    const draggedNode = { id: 'n1', position: { x: 460, y: 120 } }
    await act(async () => {
      rfHolder.onNodeDragStop?.(new MouseEvent('mouseup'), draggedNode, [draggedNode])
    })
    await flushAsync(1000)
    expect(useMindmapStore.getState().content?.nodes.n1.layout).toEqual({ x: 460, y: 120 })
    expect(rfHolder.instance!.fitView).toHaveBeenCalledTimes(1)

    // 4. 放大状态下新增子节点或调整窗口大小：不触发 fitView。
    await act(async () => {
      useMindmapStore.getState().addChild('root')
      window.dispatchEvent(new Event('resize'))
    })
    await flushAsync(1000)
    expect(Object.keys(useMindmapStore.getState().content?.nodes ?? {})).toHaveLength(3)
    expect(rfHolder.instance!.fitView).toHaveBeenCalledTimes(1)

    // 5. 显式点击「适应视图」按钮：应触发 fitView({ padding: 0.08 })。
    await act(async () => {
      fireEvent.click(screen.getByTitle('适应视图'))
    })
    expect(rfHolder.instance!.fitView).toHaveBeenCalledTimes(2)
    expect(rfHolder.instance!.fitView).toHaveBeenLastCalledWith({ padding: 0.08 })
  })

  it('首开大导图（全图适应缩放 <0.75）保底锁定 0.75，点击适应视图仍可缩看全图', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1100)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(760)
    rfHolder.instance!.getNodesBounds = vi.fn(() => ({ x: 0, y: 0, width: 1000, height: 1400 }))

    render(<MindMapEditor mindmapId={101} sessionId={null} inspectorSlot={null} />)

    await flushAsync(50)
    await flushAsync(50)

    expect(rfHolder.instance!.setViewport).toHaveBeenCalledTimes(1)
    expect(rfHolder.instance!.setViewport).toHaveBeenCalledWith(expect.objectContaining({ zoom: 0.75 }))
    expect(rfHolder.instance!.fitView).not.toHaveBeenCalled()
    expect(screen.getByTitle('适应视图').textContent).toBe('75%')

    await act(async () => {
      fireEvent.click(screen.getByTitle('适应视图'))
    })
    expect(rfHolder.instance!.fitView).toHaveBeenCalledTimes(1)
    expect(rfHolder.instance!.fitView).toHaveBeenLastCalledWith({ padding: 0.08 })
  })
})
