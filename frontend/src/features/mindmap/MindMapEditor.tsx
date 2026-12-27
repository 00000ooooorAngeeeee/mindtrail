// 统一弹性画布导图编辑器：
// - 取消「树状 / 画布」双模式割裂，所有节点与自由连线在同一画布中共存；
// - 拖节点本体默认自由移动单节点（弹性拉伸连线）；按住 Shift 拖动整棵子树；绝不误改层级；
// - 非根节点左缘专属「结构/合并手柄」拖动调层级（中部挂为子节点）、调同级顺序（上下 24%）、按住 Ctrl 拖入合并节点；
// - 右缘「+」微锚点单击在右侧无重叠处新建子节点，拖动拉出蓝色虚线自由连线；
// - 「整理布局」仅重排坐标并适应视图，完整保留自由连线与便签，不切模式不弹窗。
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import {
  Background,
  BackgroundVariant,
  MarkerType,
  ReactFlow,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useUpdateNodeInternals,
  type Connection,
  type Edge,
  type Node,
  type ReactFlowInstance,
  type XYPosition,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { exportMindmap, type MindmapExportType } from '../../api/mindmaps'
import { getMindmapLinks, getMindmapLinkSummary, replaceNodeLinks } from '../../api/linkage'
import { subscribeLiveEvents } from '../../api/events'
import { useMindmapStore } from '../../store/useMindmapStore'
import { downloadBase64File, downloadTextFile } from '../../utils/download'
import { showToast } from '../../utils/toast'
import { ContextMenu, type ContextMenuItem } from '../../components/ContextMenu'
import {
  IconCheck,
  IconCornerUpLeft,
  IconDownload,
  IconFitView,
  IconLayout,
  IconLink,
  IconMore,
  IconPencil,
  IconPlus,
  IconRedo,
  IconTrash,
  IconUndo,
  IconUnlink,
} from '../../components/Icons'
import type { QuickRecordInput, QuickRecordResult } from '../../components/QuickRecordBar'
import { NODE_COLORS } from './nodeStyle'
import { countDraftNodes, descendants } from './content'
import type { MindmapContent } from './content'
import { computeTreeLayout, type LayoutPoint } from './treeLayout'
import { computeFitViewport, computeReadableInitialViewport, nodesReadyForFit } from './fitCheck'
import { hitTestStructureDrop, type NodeRect, type StructureDropIntent } from './structureDrag'
import { MindmapNode, type MindmapRFNode, type NodeDropIntentView } from './MindmapNode'
import { FreeEdge, type FreeEdgeData } from './FreeEdge'
import { NodeInspector } from './NodeInspector'
import { nodeDisplayText } from './nodeCard'
import { SessionTape } from '../session/SessionTape'
import { NodeEntryLinkDialog } from '../linkage/NodeEntryLinkDialog'
import { NodeLinksPopover } from '../linkage/NodeLinksPopover'
import type { LinkedEntry, NodeTypeBadge } from '../../api/types'
import '../linkage/linkage.css'
import './mindmap.css'

const NODE_W = 210
const NODE_H = 88
const FLOW_MIN_ZOOM = 0.2
const FLOW_MAX_ZOOM = 2.5
const FIT_VIEW_PADDING = 0.08
const OVERVIEW_ZOOM_THRESHOLD = 0.72
const INITIAL_FIT_MIN_ZOOM = 0.75

const nodeTypes = { mindmap: MindmapNode }
const edgeTypes = { free: FreeEdge }

export interface MindMapViewState {
  nodeCount: number
  dirty: boolean
  saving: boolean
  entryCount: number
  sessionId: number | null
  hasSelectedNode: boolean
}

export interface MindMapEditorHandle {
  addNode(): void
  linkEntryToSelected(entryId: number): Promise<string | null>
}

export interface MindMapEditorProps {
  mindmapId: number
  highlightNodeId?: string | null
  inspectorSlot: HTMLElement | null
  sessionId: number | null
  recordSignal?: number
  onOpenEntry?: (sessionId: number, entryId: number, seq: number) => void
  onOpenSession?: (sessionId: number) => void
  onStartSession?: () => void
  onViewState?: (s: MindMapViewState) => void
  onQuickRecord?: (input: QuickRecordInput) => Promise<QuickRecordResult>
  quickRecordDisabledReason?: string | null
  quickRecordInputRef?: React.RefObject<HTMLInputElement>
}

interface StructureDragSession {
  sourceId: string
  startScreen: { x: number; y: number }
  curScreen: { x: number; y: number }
  ctrlHeld: boolean
  rects: NodeRect[]
  intent: StructureDropIntent | null
}

interface SubtreeDragSnapshot {
  rootId: string
  rootStart: XYPosition
  descendantStarts: Map<string, XYPosition>
}

function NodeMeasureTrigger({ content }: { content: MindmapContent | null }) {
  const updateNodeInternals = useUpdateNodeInternals()
  useEffect(() => {
    if (!content) return
    const ids = Object.keys(content.nodes)
    const timer = setTimeout(() => updateNodeInternals(ids), 30)
    return () => clearTimeout(timer)
  }, [content, updateNodeInternals])
  return null
}

function InitialFitController({
  positions,
  mindmapId,
  rootNodeId,
  canvasRef,
  onZoomChange,
}: {
  positions: Map<string, LayoutPoint>
  mindmapId: number
  rootNodeId: string | null
  canvasRef: { current: HTMLDivElement | null }
  onZoomChange: (zoom: number) => void
}) {
  const rf = useReactFlow()
  const doneKeyRef = useRef<string | null>(null)

  useEffect(() => {
    if (positions.size === 0) return
    const key = String(mindmapId)
    if (doneKeyRef.current === key) return
    let raf = 0
    let tries = 0
    const tick = () => {
      if (doneKeyRef.current === key) return
      const storeNodes = rf.getNodes()
      const allMeasured = nodesReadyForFit(storeNodes, positions)
      if (allMeasured) {
        const wrap = canvasRef.current
        if (wrap && wrap.clientWidth > 0 && wrap.clientHeight > 0) {
          const b = rf.getNodesBounds(storeNodes)
          const rootNode = rootNodeId ? storeNodes.find((n) => n.id === rootNodeId) : undefined
          const rootCenter = rootNode
            ? {
                x: rootNode.position.x + (rootNode.measured?.width ?? NODE_W) / 2,
                y: rootNode.position.y + (rootNode.measured?.height ?? NODE_H) / 2,
              }
            : null
          const readableVp = computeReadableInitialViewport(
            { minX: b.x, minY: b.y, maxX: b.x + b.width, maxY: b.y + b.height },
            rootCenter,
            wrap.clientWidth,
            wrap.clientHeight,
            FIT_VIEW_PADDING,
            INITIAL_FIT_MIN_ZOOM,
          )
          if (readableVp) {
            doneKeyRef.current = key
            rf.setViewport(readableVp)
            onZoomChange(readableVp.zoom)
            return
          }
        }
        doneKeyRef.current = key
        rf.fitView({ padding: FIT_VIEW_PADDING })
        return
      }
      if (tries > 30) return
      tries++
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [positions, mindmapId, rootNodeId, canvasRef, rf, onZoomChange])

  useEffect(() => {
    if (positions.size === 0) return
    const key = String(mindmapId)
    if (doneKeyRef.current === key) return
    const timer = window.setTimeout(() => {
      if (doneKeyRef.current === key) return
      const wrap = canvasRef.current
      if (!wrap || wrap.clientWidth === 0) return
      const vp = computeFitViewport(
        Array.from(positions.values()),
        wrap.clientWidth,
        wrap.clientHeight,
        NODE_W,
        NODE_H,
        FIT_VIEW_PADDING,
        FLOW_MIN_ZOOM,
        FLOW_MAX_ZOOM,
      )
      if (!vp) return
      if (vp.zoom < INITIAL_FIT_MIN_ZOOM) {
        let minX = Infinity
        let minY = Infinity
        let maxX = -Infinity
        let maxY = -Infinity
        for (const p of positions.values()) {
          if (p.x < minX) minX = p.x
          if (p.y < minY) minY = p.y
          if (p.x + NODE_W > maxX) maxX = p.x + NODE_W
          if (p.y + NODE_H > maxY) maxY = p.y + NODE_H
        }
        const rootPos = rootNodeId ? positions.get(rootNodeId) : undefined
        const rootCenter = rootPos ? { x: rootPos.x + NODE_W / 2, y: rootPos.y + NODE_H / 2 } : null
        const readableVp = computeReadableInitialViewport(
          { minX, minY, maxX, maxY },
          rootCenter,
          wrap.clientWidth,
          wrap.clientHeight,
          FIT_VIEW_PADDING,
          INITIAL_FIT_MIN_ZOOM,
        )
        if (readableVp) {
          rf.setViewport(readableVp)
          onZoomChange(readableVp.zoom)
          doneKeyRef.current = key
          return
        }
      }
      rf.setViewport(vp)
      onZoomChange(vp.zoom)
      doneKeyRef.current = key
    }, 800)
    return () => window.clearTimeout(timer)
  }, [positions, mindmapId, rootNodeId, canvasRef, rf, onZoomChange])

  return null
}

function intentToView(intent: StructureDropIntent | null, nodeId: string): NodeDropIntentView | null {
  if (!intent || intent.targetId !== nodeId) return null
  if (intent.kind === 'reparent') return 'reparent'
  if (intent.kind === 'merge') return 'merge'
  return intent.position === 'before' ? 'reorder-before' : 'reorder-after'
}

function buildNodes(
  content: MindmapContent,
  positions: Map<string, LayoutPoint>,
  childCount: Map<string, number>,
  selectedIds: string[],
  flashId: string | null,
  structureDrag: { sourceId: string; intent: StructureDropIntent | null } | null,
  linkage: {
    mindmapId: number
    links: Record<string, number[]>
    linkSummary: Record<string, NodeTypeBadge[]>
    onShowNodeLinks: (nodeId: string) => void
    onManageLinks: (nodeId: string) => void
    onDropEntry: (nodeId: string, entryId: number) => void
    onStartStructureDrag: (nodeId: string, e: ReactPointerEvent<HTMLButtonElement>) => void
    onConfirmDraft: (nodeId: string) => void
  },
): MindmapRFNode[] {
  const out: MindmapRFNode[] = []
  for (const [id, pos] of positions) {
    const n = content.nodes[id]
    if (!n) continue
    out.push({
      id,
      type: 'mindmap',
      position: pos,
      selected: selectedIds.includes(id),
      deletable: false,
      data: {
        text: n.text,
        note: n.note ?? '',
        tags: n.tags ?? [],
        style: n.style,
        sticky: n.sticky,
        draft: Boolean(n.draft),
        commit: n.commit ?? null,
        isRoot: id === content.rootNodeId,
        hasChildren: (childCount.get(id) ?? 0) > 0,
        childCount: childCount.get(id) ?? 0,
        collapsed: n.collapsed,
        dropIntent: structureDrag ? intentToView(structureDrag.intent, id) : null,
        structureDragging: structureDrag?.sourceId === id,
        flash: id === flashId,
        mindmapId: linkage.mindmapId,
        linkCount: linkage.links[id]?.length ?? 0,
        linkBadges: linkage.linkSummary[id],
        onShowNodeLinks: linkage.onShowNodeLinks,
        onManageLinks: linkage.onManageLinks,
        onDropEntry: linkage.onDropEntry,
        onStartStructureDrag: linkage.onStartStructureDrag,
        onConfirmDraft: linkage.onConfirmDraft,
      },
    })
  }
  return out
}

function buildEdges(
  content: MindmapContent,
  positions: Map<string, LayoutPoint>,
  onUpdateEdgeLabel: FreeEdgeData['onUpdateLabel'],
  selectedEdgeIds: Set<string> = new Set(),
  editingEdgeId: string | null = null,
  onEdgeEditDone?: () => void,
): Edge[] {
  const out: Edge[] = []
  // 父链边：统一使用圆角正交实线（line-strong）+ 箭头
  for (const n of Object.values(content.nodes)) {
    if (!n.parentId || !positions.has(n.id) || !positions.has(n.parentId)) continue
    out.push({
      id: `pc:${n.id}`,
      source: n.parentId,
      target: n.id,
      type: 'smoothstep',
      className: 'mm-tree-edge',
      deletable: false,
      selectable: true,
      style: { stroke: 'var(--line-strong)', strokeWidth: 1.3 },
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: 'var(--line-strong)' },
      pathOptions: { borderRadius: 8 },
    } as Edge)
  }
  // 自由连线：始终渲染为蓝色虚线贝塞尔（两头均可见时）
  for (const e of content.edges) {
    if (!positions.has(e.source) || !positions.has(e.target)) continue
    out.push({
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'free',
      deletable: true,
      selected: selectedEdgeIds.has(e.id),
      className: 'mm-free-edge',
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: 'var(--blue)' },
      label: e.label ?? undefined,
      data: {
        onUpdateLabel: onUpdateEdgeLabel,
        forceEdit: editingEdgeId === e.id,
        onEditDone: onEdgeEditDone,
      },
    })
  }
  return out
}

export const MindMapEditor = forwardRef<MindMapEditorHandle, MindMapEditorProps>(function MindMapEditor(
  {
    mindmapId,
    highlightNodeId = null,
    inspectorSlot,
    sessionId,
    recordSignal = 0,
    onOpenEntry,
    onOpenSession,
    onStartSession,
    onViewState,
    onQuickRecord,
    quickRecordDisabledReason = null,
    quickRecordInputRef,
  }: MindMapEditorProps,
  ref,
) {
  const load = useMindmapStore((s) => s.load)
  const select = useMindmapStore((s) => s.select)
  const startEditingNode = useMindmapStore((s) => s.startEditingNode)
  const setSelectedIds = useMindmapStore((s) => s.setSelectedIds)
  const addChild = useMindmapStore((s) => s.addChild)
  const addSibling = useMindmapStore((s) => s.addSibling)
  const updateText = useMindmapStore((s) => s.updateText)
  const updateNote = useMindmapStore((s) => s.updateNote)
  const updateCommit = useMindmapStore((s) => s.updateCommit)
  const updateStyles = useMindmapStore((s) => s.updateStyles)
  const deleteNodes = useMindmapStore((s) => s.deleteNodes)
  const reparentNode = useMindmapStore((s) => s.reparentNode)
  const reorderSibling = useMindmapStore((s) => s.reorderSibling)
  const mergeNodes = useMindmapStore((s) => s.mergeNodes)
  const confirmDraft = useMindmapStore((s) => s.confirmDraft)
  const confirmAllDrafts = useMindmapStore((s) => s.confirmAllDrafts)
  const refreshRemote = useMindmapStore((s) => s.refreshRemote)
  const tidyLayoutAction = useMindmapStore((s) => s.tidyLayout)
  const moveNodesLayout = useMindmapStore((s) => s.moveNodesLayout)
  const addFreeEdge = useMindmapStore((s) => s.addFreeEdge)
  const removeFreeEdge = useMindmapStore((s) => s.removeFreeEdge)
  const updateEdgeLabel = useMindmapStore((s) => s.updateEdgeLabel)
  const save = useMindmapStore((s) => s.save)
  const undo = useMindmapStore((s) => s.undo)
  const redo = useMindmapStore((s) => s.redo)
  const clearError = useMindmapStore((s) => s.clearError)

  const mindmap = useMindmapStore((s) => s.mindmap)
  const content = useMindmapStore((s) => s.content)
  const history = useMindmapStore((s) => s.history)
  const selectedIds = useMindmapStore((s) => s.selectedIds)
  const error = useMindmapStore((s) => s.error)
  const saving = useMindmapStore((s) => s.saving)
  const dirty = useMindmapStore((s) => s.dirty)

  const [nodes, setNodes, onNodesChange] = useNodesState<MindmapRFNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [zoom, setZoom] = useState(1)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const canvasMenuRef = useRef<HTMLDivElement | null>(null)
  const [flashId, setFlashId] = useState<string | null>(null)
  const [exporting, setExporting] = useState<MindmapExportType | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: ContextMenuItem[]; label: string } | null>(null)
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null)
  const [structureDrag, setStructureDrag] = useState<StructureDragSession | null>(null)
  const structureDragRef = useRef<StructureDragSession | null>(null)

  const dragging = useRef(false)
  const subtreeDragRef = useRef<SubtreeDragSnapshot | null>(null)
  const rfRef = useRef<ReactFlowInstance<MindmapRFNode, Edge> | null>(null)
  const mmCanvasRef = useRef<HTMLDivElement | null>(null)

  const [links, setLinks] = useState<Record<string, number[]>>({})
  const [linkSummary, setLinkSummary] = useState<Record<string, NodeTypeBadge[]>>({})
  const [linkVersion, setLinkVersion] = useState(0)
  const [linksPopover, setLinksPopover] = useState<{ nodeId: string; x: number; y: number } | null>(null)
  const [linkDialogNode, setLinkDialogNode] = useState<string | null>(null)
  const [tapeEntryCount, setTapeEntryCount] = useState(0)
  const [tapeFocusEntryId, setTapeFocusEntryId] = useState<number | null>(null)
  const [liveRecordSignal, setLiveRecordSignal] = useState(0)

  const refreshLinks = useCallback(async () => {
    try {
      const [map, summary] = await Promise.all([
        getMindmapLinks(mindmapId),
        getMindmapLinkSummary(mindmapId).catch(() => ({} as Record<string, NodeTypeBadge[]>)),
      ])
      setLinks(map)
      setLinkSummary(summary)
    } catch {
      setLinks({})
      setLinkSummary({})
    }
    setLinkVersion((v) => v + 1)
  }, [mindmapId])

  useEffect(() => {
    void refreshLinks()
  }, [refreshLinks])

  useEffect(() => {
    void load(mindmapId)
  }, [mindmapId, load])

  // 订阅后端 SSE 实时事件（MCP / Agent 写记录或长新枝时静默热刷新，编辑中不覆盖本地脏状态）
  useEffect(() => {
    const syncRemote = () => {
      if (dragging.current) return
      if (useMindmapStore.getState().dirty) {
        showToast('AI 已更新导图，保存或刷新后可见', { durationMs: 3500 })
        return
      }
      void refreshRemote(mindmapId)
      void refreshLinks()
    }

    const unsubscribe = subscribeLiveEvents((ev) => {
      if (ev.kind === 'mindmap' && ev.mindmapId === mindmapId) {
        syncRemote()
      } else if (ev.kind === 'links' && (ev.mindmapId == null || ev.mindmapId === mindmapId)) {
        void refreshLinks()
      } else if (ev.kind === 'session') {
        const wsId = useMindmapStore.getState().mindmap?.workspaceId
        if ((sessionId != null && ev.sessionId === sessionId) || (wsId != null && ev.workspaceId === wsId)) {
          setLiveRecordSignal((v) => v + 1)
        }
      }
    })

    let syncTimer: number | null = null
    const scheduleSync = () => {
      if (syncTimer != null) window.clearTimeout(syncTimer)
      syncTimer = window.setTimeout(() => {
        if (!dragging.current && !useMindmapStore.getState().dirty) {
          void refreshRemote(mindmapId)
          void refreshLinks()
        }
      }, 300)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') scheduleSync()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', scheduleSync)

    return () => {
      unsubscribe()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', scheduleSync)
      if (syncTimer != null) window.clearTimeout(syncTimer)
    }
  }, [mindmapId, sessionId, refreshRemote, refreshLinks])

  // 统一坐标解析：折叠节点的后代隐藏；有 layout 的节点保留用户坐标，其余回退树布局坐标。
  const positions = useMemo(() => {
    if (!content) return new Map<string, LayoutPoint>()
    const hidden = new Set<string>()
    for (const n of Object.values(content.nodes)) {
      if (n.collapsed) {
        for (const d of descendants(content, n.id)) hidden.add(d)
      }
    }
    const treeFallback = computeTreeLayout(content, false)
    const m = new Map<string, LayoutPoint>()
    for (const [id, n] of Object.entries(content.nodes)) {
      if (hidden.has(id)) continue
      m.set(id, n.layout ?? treeFallback.get(id) ?? { x: 0, y: 0 })
    }
    return m
  }, [content])

  const highlightedRef = useRef<string | null>(null)
  useEffect(() => {
    if (!highlightNodeId || !content || !content.nodes[highlightNodeId]) return
    if (highlightedRef.current === highlightNodeId) return
    highlightedRef.current = highlightNodeId
    select(highlightNodeId)
    setFlashId(highlightNodeId)
    const pos = positions.get(highlightNodeId)
    if (pos) {
      void rfRef.current?.setCenter(pos.x + NODE_W / 2, pos.y + NODE_H / 2, { zoom: 1 })
    }
    const timer = setTimeout(() => setFlashId(null), 2000)
    return () => clearTimeout(timer)
  }, [content, positions, highlightNodeId, select])

  const childCount = useMemo(() => {
    const m = new Map<string, number>()
    if (!content) return m
    for (const n of Object.values(content.nodes)) {
      if (n.parentId) m.set(n.parentId, (m.get(n.parentId) ?? 0) + 1)
    }
    return m
  }, [content])

  const openNodeLinks = useCallback(
    (nodeId: string) => {
      const pos = positions.get(nodeId)
      if (!pos || !rfRef.current) return
      const screen = rfRef.current.flowToScreenPosition({ x: pos.x + 100, y: pos.y + 22 })
      setLinksPopover({ nodeId, x: Math.round(screen.x), y: Math.round(screen.y) })
    },
    [positions],
  )

  const openLinkDialog = useCallback((nodeId: string) => {
    setLinksPopover(null)
    setLinkDialogNode(nodeId)
  }, [])

  const fitToView = useCallback(() => {
    void rfRef.current?.fitView({ padding: FIT_VIEW_PADDING })
  }, [])

  useEffect(() => {
    if (!exportMenuOpen && !moreMenuOpen) return
    const onDown = (e: MouseEvent) => {
      if (!canvasMenuRef.current?.contains(e.target as HTMLElement)) {
        setExportMenuOpen(false)
        setMoreMenuOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportMenuOpen(false)
        setMoreMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [exportMenuOpen, moreMenuOpen])

  const handleDropEntry = useCallback(
    async (nodeId: string, entryId: number) => {
      const current = useMindmapStore.getState().content
      const targetNode = current?.nodes[nodeId]
      if (!targetNode) return
      const existing = links[nodeId] ?? []
      const label = nodeDisplayText(targetNode.text, '未命名节点')
      if (existing.includes(entryId)) {
        select(nodeId)
        setTapeFocusEntryId(entryId)
        showToast(`该记录已挂接在「${label}」`, { durationMs: 2500 })
        return
      }
      try {
        await replaceNodeLinks(mindmapId, nodeId, [...existing, entryId])
        await refreshLinks()
        select(nodeId)
        setTapeFocusEntryId(entryId)
        showToast(`已将记录挂接到「${label}」`, { durationMs: 3000 })
      } catch (e) {
        showToast(e instanceof Error ? e.message : '挂接记录失败', { durationMs: 4000 })
      }
    },
    [links, mindmapId, refreshLinks, select],
  )

  const handleEdgeEditDone = useCallback(() => setEditingEdgeId(null), [])

  /** 左侧结构/合并手柄：发起指针拖动会话。 */
  const handleStartStructureDrag = useCallback((sourceId: string, e: ReactPointerEvent<HTMLButtonElement>) => {
    const inst = rfRef.current
    if (!inst) return
    const rects: NodeRect[] = inst.getNodes().map((n) => ({
      id: n.id,
      x: n.position.x,
      y: n.position.y,
      width: n.measured?.width ?? NODE_W,
      height: n.measured?.height ?? NODE_H,
    }))
    const session: StructureDragSession = {
      sourceId,
      startScreen: { x: e.clientX, y: e.clientY },
      curScreen: { x: e.clientX, y: e.clientY },
      ctrlHeld: e.ctrlKey || e.metaKey,
      rects,
      intent: null,
    }
    structureDragRef.current = session
    setStructureDrag(session)
  }, [])

  // 监听结构/合并手柄的全局指针与键盘（实时响应 Ctrl 切换与 Escape 取消）。
  const linksRef = useRef(links)
  linksRef.current = links
  const structureActive = structureDrag != null
  useEffect(() => {
    if (!structureActive) return

    const updateHit = (curScreen: { x: number; y: number }, ctrlHeld: boolean) => {
      const prev = structureDragRef.current
      const inst = rfRef.current
      const currentContent = useMindmapStore.getState().content
      if (!prev || !inst || !currentContent) return
      const flowPos = inst.screenToFlowPosition(curScreen)
      const intent = hitTestStructureDrop(prev.sourceId, flowPos, ctrlHeld, prev.rects, currentContent)
      const next: StructureDragSession = { ...prev, curScreen, ctrlHeld, intent }
      structureDragRef.current = next
      setStructureDrag(next)
    }

    const onMove = (e: PointerEvent) => {
      updateHit({ x: e.clientX, y: e.clientY }, e.ctrlKey || e.metaKey)
    }

    const onKeyChange = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        structureDragRef.current = null
        setStructureDrag(null)
        return
      }
      if (e.key === 'Control' || e.key === 'Meta') {
        const prev = structureDragRef.current
        if (prev) updateHit(prev.curScreen, e.ctrlKey || e.metaKey)
      }
    }

    const onUp = () => {
      const done = structureDragRef.current
      structureDragRef.current = null
      setStructureDrag(null)
      if (!done || !done.intent) return
      const currentContent = useMindmapStore.getState().content
      if (!currentContent) return
      const srcLabel = nodeDisplayText(currentContent.nodes[done.sourceId]?.text, '未命名节点')
      const tgtLabel = nodeDisplayText(currentContent.nodes[done.intent.targetId]?.text, '未命名节点')

      if (done.intent.kind === 'reparent') {
        reparentNode(done.sourceId, done.intent.targetId)
        showToast(`已将「${srcLabel}」移至「${tgtLabel}」下`, {
          actionLabel: '撤销',
          durationMs: 4500,
          onAction: () => useMindmapStore.getState().undo(),
        })
      } else if (done.intent.kind === 'reorder') {
        reorderSibling(done.sourceId, done.intent.targetId, done.intent.position)
        showToast(`已调整「${srcLabel}」顺序`, {
          actionLabel: '撤销',
          durationMs: 4500,
          onAction: () => useMindmapStore.getState().undo(),
        })
      } else if (done.intent.kind === 'merge') {
        const targetId = done.intent.targetId
        const sourceId = done.sourceId
        const prevSourceLinks = [...(linksRef.current[sourceId] ?? [])]
        const prevTargetLinks = [...(linksRef.current[targetId] ?? [])]
        const mergedLinks = Array.from(new Set([...prevTargetLinks, ...prevSourceLinks]))
        mergeNodes(sourceId, targetId)
        if (prevSourceLinks.length > 0) {
          void replaceNodeLinks(mindmapId, targetId, mergedLinks)
            .then(() => refreshLinks())
            .catch(() => {
              showToast('合并节点成功，但关联记录迁移失败', { durationMs: 4000 })
            })
        }
        showToast(`已将「${srcLabel}」合并到「${tgtLabel}」`, {
          actionLabel: '撤销',
          durationMs: 5500,
          onAction: () => {
            useMindmapStore.getState().undo()
            if (prevSourceLinks.length > 0 || prevTargetLinks.length > 0) {
              void Promise.all([
                replaceNodeLinks(mindmapId, sourceId, prevSourceLinks),
                replaceNodeLinks(mindmapId, targetId, prevTargetLinks),
              ])
                .then(() => refreshLinks())
                .catch(() => {
                  /* ignore restore error */
                })
            }
          },
        })
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp, { once: true })
    window.addEventListener('keydown', onKeyChange)
    window.addEventListener('keyup', onKeyChange)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKeyChange)
      window.removeEventListener('keyup', onKeyChange)
    }
  }, [structureActive, mindmapId, reparentNode, reorderSibling, mergeNodes, refreshLinks])

  useEffect(() => {
    if (error && content) {
      showToast(error, { durationMs: 4500 })
      clearError()
    }
  }, [error, content, clearError])

  const handleConfirmDraft = useCallback(
    (nodeId: string) => {
      confirmDraft(nodeId)
      showToast('已确认保留新枝', {
        actionLabel: '撤销',
        durationMs: 3500,
        onAction: () => useMindmapStore.getState().undo(),
      })
    },
    [confirmDraft],
  )

  const handleConfirmAllDrafts = useCallback(() => {
    confirmAllDrafts()
    showToast('已全部确认保留 AI 新枝', {
      actionLabel: '撤销',
      durationMs: 4000,
      onAction: () => useMindmapStore.getState().undo(),
    })
  }, [confirmAllDrafts])

  useEffect(() => {
    if (!content || dragging.current) return
    setNodes(
      buildNodes(
        content,
        positions,
        childCount,
        selectedIds,
        flashId,
        structureDrag ? { sourceId: structureDrag.sourceId, intent: structureDrag.intent } : null,
        {
          mindmapId,
          links,
          linkSummary,
          onShowNodeLinks: openNodeLinks,
          onManageLinks: openLinkDialog,
          onDropEntry: handleDropEntry,
          onStartStructureDrag: handleStartStructureDrag,
          onConfirmDraft: handleConfirmDraft,
        },
      ),
    )
    setEdges((current) =>
      buildEdges(
        content,
        positions,
        updateEdgeLabel,
        new Set(current.filter((e) => e.selected).map((e) => e.id)),
        editingEdgeId,
        handleEdgeEditDone,
      ),
    )
  }, [
    content,
    positions,
    childCount,
    selectedIds,
    flashId,
    structureDrag,
    mindmapId,
    links,
    linkSummary,
    openNodeLinks,
    openLinkDialog,
    handleDropEntry,
    handleStartStructureDrag,
    handleConfirmDraft,
    updateEdgeLabel,
    editingEdgeId,
    handleEdgeEditDone,
    setNodes,
    setEdges,
  ])

  // 默认自由移动单个节点（弹性拉伸连线）；按住 Shift 拖动整棵子树。绝不误改层级。
  const onNodeDragStart = useCallback(
    (e: MouseEvent | TouchEvent, node: Node) => {
      dragging.current = true
      if (e.shiftKey && content && rfRef.current) {
        const desc = descendants(content, node.id)
        const descendantStarts = new Map<string, XYPosition>()
        for (const n of rfRef.current.getNodes()) {
          if (desc.has(n.id)) descendantStarts.set(n.id, { x: n.position.x, y: n.position.y })
        }
        subtreeDragRef.current = {
          rootId: node.id,
          rootStart: { x: node.position.x, y: node.position.y },
          descendantStarts,
        }
      } else {
        subtreeDragRef.current = null
      }
    },
    [content],
  )

  const onNodeDrag = useCallback(
    (_e: MouseEvent | TouchEvent, node: Node) => {
      const snap = subtreeDragRef.current
      if (!snap || snap.rootId !== node.id || snap.descendantStarts.size === 0) return
      const dx = node.position.x - snap.rootStart.x
      const dy = node.position.y - snap.rootStart.y
      setNodes((nds) =>
        nds.map((n) => {
          const base = snap.descendantStarts.get(n.id)
          if (!base) return n
          return { ...n, position: { x: base.x + dx, y: base.y + dy } }
        }),
      )
    },
    [setNodes],
  )

  const onNodeDragStop = useCallback(
    (_e: MouseEvent | TouchEvent, node: Node, draggedNodes: Node[]) => {
      dragging.current = false
      const snap = subtreeDragRef.current
      subtreeDragRef.current = null
      if (snap && snap.rootId === node.id && snap.descendantStarts.size > 0) {
        const dx = node.position.x - snap.rootStart.x
        const dy = node.position.y - snap.rootStart.y
        const updates: { id: string; x: number; y: number }[] = [{ id: node.id, x: node.position.x, y: node.position.y }]
        for (const [id, base] of snap.descendantStarts.entries()) {
          updates.push({ id, x: base.x + dx, y: base.y + dy })
        }
        moveNodesLayout(updates)
      } else {
        const moved = selectedIds.includes(node.id) && draggedNodes.length > 0 ? draggedNodes : [node]
        moveNodesLayout(moved.map((n) => ({ id: n.id, x: n.position.x, y: n.position.y })))
      }
    },
    [moveNodesLayout, selectedIds],
  )

  const onConnect = useCallback(
    (conn: Connection) => {
      if (conn.source && conn.target) addFreeEdge(conn.source, conn.target)
    },
    [addFreeEdge],
  )

  const onEdgesDelete = useCallback(
    (deleted: Edge[]) => {
      for (const e of deleted) removeFreeEdge(e.id)
    },
    [removeFreeEdge],
  )

  const addNodeShortcut = useCallback(() => {
    if (!content) return
    addChild(selectedIds[0] ?? content.rootNodeId)
  }, [content, selectedIds, addChild])

  const deleteIdsWithUndo = useCallback(
    (ids: string[]) => {
      if (!content || ids.length === 0) return
      const deletable = ids.filter((id) => content.nodes[id]?.parentId !== null)
      if (deletable.length === 0) return
      const firstTitle = nodeDisplayText(content.nodes[deletable[0]]?.text, '未命名节点')
      deleteNodes(deletable)
      const label = deletable.length > 1 ? `已删除 ${deletable.length} 个节点` : `已删除节点「${firstTitle}」`
      showToast(label, {
        actionLabel: '撤销',
        durationMs: 5000,
        onAction: () => useMindmapStore.getState().undo(),
      })
    },
    [content, deleteNodes],
  )

  const deleteSelected = useCallback(() => {
    deleteIdsWithUndo(selectedIds)
  }, [deleteIdsWithUndo, selectedIds])

  const locateNode = useCallback(
    (nodeId: string) => {
      const state = useMindmapStore.getState()
      if (!state.content?.nodes[nodeId]) return
      select(nodeId)
      const pos = positions.get(nodeId)
      if (pos && rfRef.current) {
        void rfRef.current.setCenter(pos.x + NODE_W / 2, pos.y + NODE_H / 2, {
          zoom: rfRef.current.getZoom(),
        })
      }
    },
    [positions, select],
  )

  const handleTapeSelectNode = useCallback((nodeId: string) => locateNode(nodeId), [locateNode])

  const handleInspectorEntry = useCallback(
    (entry: LinkedEntry) => {
      setTapeFocusEntryId(entry.entryId)
      if (sessionId == null || entry.sessionId !== sessionId) {
        onOpenEntry?.(entry.sessionId, entry.entryId, entry.seq)
      }
    },
    [sessionId, onOpenEntry],
  )

  const unlinkSelectedNode = useCallback(
    async (nodeId: string) => {
      try {
        await replaceNodeLinks(mindmapId, nodeId, [])
        await refreshLinks()
      } catch (e) {
        showToast(e instanceof Error ? e.message : '解除挂接失败', { durationMs: 4000 })
      }
    },
    [mindmapId, refreshLinks],
  )

  const handleToggleEntryLink = useCallback(
    async (nodeId: string, entryId: number, linked: boolean) => {
      const existing = links[nodeId] ?? []
      const next = linked
        ? existing.includes(entryId) ? existing : [...existing, entryId]
        : existing.filter((id) => id !== entryId)
      try {
        await replaceNodeLinks(mindmapId, nodeId, next)
        await refreshLinks()
      } catch (e) {
        showToast(e instanceof Error ? e.message : '更新挂接失败', { durationMs: 4000 })
      }
    },
    [links, mindmapId, refreshLinks],
  )

  const linkEntryToSelected = useCallback(
    async (entryId: number): Promise<string | null> => {
      const state = useMindmapStore.getState()
      const current = state.content
      const nodeId = state.selectedIds[0]
      if (!current || !nodeId) return null
      const node = current.nodes[nodeId]
      if (!node) return null
      const existing = links[nodeId] ?? []
      if (!existing.includes(entryId)) {
        await replaceNodeLinks(mindmapId, nodeId, [...existing, entryId])
        await refreshLinks()
      }
      return nodeDisplayText(node.text, '（空白便签）')
    },
    [links, mindmapId, refreshLinks],
  )

  useImperativeHandle(
    ref,
    () => ({
      addNode: addNodeShortcut,
      linkEntryToSelected,
    }),
    [addNodeShortcut, linkEntryToSelected],
  )

  const selectedNode = content && selectedIds.length > 0 ? (content.nodes[selectedIds[0]] ?? null) : null
  const hasSelectedNode = selectedNode != null

  const reportedStateRef = useRef('')
  useEffect(() => {
    const key = `${content ? Object.keys(content.nodes).length : 0}|${dirty}|${saving}|${tapeEntryCount}|${sessionId ?? 'null'}|${hasSelectedNode}`
    if (reportedStateRef.current === key) return
    reportedStateRef.current = key
    onViewState?.({
      nodeCount: content ? Object.keys(content.nodes).length : 0,
      dirty,
      saving,
      entryCount: tapeEntryCount,
      sessionId,
      hasSelectedNode,
    })
  }, [content, dirty, saving, tapeEntryCount, sessionId, hasSelectedNode, onViewState])

  const handleTapeEntryCount = useCallback((n: number) => {
    setTapeEntryCount((prev) => (prev === n ? prev : n))
  }, [])

  const handleExport = async (type: MindmapExportType) => {
    if (!mindmap || exporting) return
    if (useMindmapStore.getState().dirty) {
      await useMindmapStore.getState().save()
    }
    if (useMindmapStore.getState().dirty) {
      showToast('导图尚未保存成功，无法导出', { durationMs: 4000 })
      return
    }
    setExporting(type)
    try {
      const file = await exportMindmap(mindmap.id, type)
      if (type === 'PNG') {
        downloadBase64File(file.filename, file.content, file.contentType)
      } else {
        downloadTextFile(file.filename, file.content, file.contentType)
      }
      showToast(`已导出 ${type}`, { durationMs: 2500 })
    } catch (e) {
      showToast(e instanceof Error ? e.message : '导出失败', { durationMs: 4000 })
    } finally {
      setExporting(null)
    }
  }

  /** 整理布局：仅按当前树结构重排坐标并适应视图，完整保留自由连线与便签，支持撤销。 */
  const tidyLayout = useCallback(() => {
    if (!content) return
    tidyLayoutAction()
    requestAnimationFrame(() => rfRef.current?.fitView({ padding: FIT_VIEW_PADDING }))
    showToast('已整理布局', {
      actionLabel: '撤销',
      durationMs: 4500,
      onAction: () => useMindmapStore.getState().undo(),
    })
  }, [content, tidyLayoutAction])

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable)) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if ((mod && e.key.toLowerCase() === 'z' && e.shiftKey) || (mod && e.key.toLowerCase() === 'y')) {
        e.preventDefault()
        redo()
      } else if (e.key === 'Tab' && content) {
        e.preventDefault()
        addChild(selectedIds[0] ?? content.rootNodeId)
      } else if (e.key === 'Enter' && content && selectedIds.length > 0 && !useMindmapStore.getState().editingNodeId) {
        e.preventDefault()
        const targetId = selectedIds[0]
        if (content.nodes[targetId]?.parentId === null) addChild(targetId)
        else addSibling(targetId)
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        const hasEdgeSelected = edges.some((ed) => ed.selected)
        if (selectedIds.length > 0 && !hasEdgeSelected) {
          e.preventDefault()
          deleteSelected()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, addChild, addSibling, deleteSelected, selectedIds, content, edges])

  const handleNodeContextMenu = useCallback(
    (e: React.MouseEvent, rfNode: MindmapRFNode) => {
      e.preventDefault()
      e.stopPropagation()
      if (!content) return
      const target = content.nodes[rfNode.id]
      if (!target) return
      const idsForAction = selectedIds.includes(rfNode.id) ? selectedIds : [rfNode.id]
      if (!selectedIds.includes(rfNode.id)) select(rfNode.id)
      const isTargetRoot = target.parentId === null
      const canMoveToRoot = !isTargetRoot && target.parentId !== content.rootNodeId
      const items: ContextMenuItem[] = [
        ...(target.draft
          ? [
              {
                label: '确认保留此新枝',
                icon: <IconCheck size={14} />,
                onClick: () => handleConfirmDraft(rfNode.id),
              } as ContextMenuItem,
              { type: 'divider' } as ContextMenuItem,
            ]
          : []),
        {
          label: '新建子节点',
          icon: <IconPlus size={14} />,
          hint: 'Tab',
          onClick: () => addChild(rfNode.id),
        },
        {
          label: '新建同级节点',
          icon: <IconPlus size={14} />,
          hint: 'Enter',
          disabled: isTargetRoot,
          onClick: () => addSibling(rfNode.id),
        },
        ...(canMoveToRoot
          ? [
              {
                label: '移到根节点下',
                icon: <IconCornerUpLeft size={14} />,
                onClick: () => {
                  reparentNode(rfNode.id, content.rootNodeId)
                  showToast('已移到根节点下', {
                    actionLabel: '撤销',
                    durationMs: 4000,
                    onAction: () => useMindmapStore.getState().undo(),
                  })
                },
              } as ContextMenuItem,
            ]
          : []),
        {
          label: '重命名标题',
          icon: <IconPencil size={14} />,
          onClick: () => startEditingNode(rfNode.id),
        },
        {
          label: '挂接会话记录…',
          icon: <IconLink size={14} />,
          onClick: () => openLinkDialog(rfNode.id),
        },
        { type: 'divider' },
        {
          type: 'colors',
          label: '节点颜色',
          colors: NODE_COLORS.map((c) => ({
            id: c.id,
            label: c.label,
            bg: c.bg,
            border: c.border,
            active: target.style.color === c.id,
            onSelect: () => updateStyles(idsForAction, { color: c.id }),
          })),
        },
        { type: 'divider' },
        {
          label: idsForAction.length > 1 ? `删除选中的 ${idsForAction.length} 个节点` : '删除节点',
          icon: <IconTrash size={14} />,
          hint: 'Del',
          danger: true,
          disabled: idsForAction.every((id) => content.nodes[id]?.parentId === null),
          onClick: () => deleteIdsWithUndo(idsForAction),
        },
      ]
      setContextMenu({ x: e.clientX, y: e.clientY, items, label: '节点操作菜单' })
    },
    [content, selectedIds, select, addChild, addSibling, reparentNode, handleConfirmDraft, startEditingNode, openLinkDialog, updateStyles, deleteIdsWithUndo],
  )

  const handlePaneContextMenu = useCallback(
    (e: React.MouseEvent | MouseEvent) => {
      e.preventDefault()
      if (!content) return
      const clientX = e.clientX
      const clientY = e.clientY
      const flowPos = rfRef.current?.screenToFlowPosition({ x: clientX, y: clientY })
      const items: ContextMenuItem[] = [
        {
          label: '在此新建节点',
          icon: <IconPlus size={14} />,
          onClick: () => {
            if (flowPos) {
              addChild(selectedIds[0] ?? content.rootNodeId, { x: Math.round(flowPos.x), y: Math.round(flowPos.y) })
            } else {
              addChild(selectedIds[0] ?? content.rootNodeId)
            }
          },
        },
        {
          label: '整理并适应视图',
          icon: <IconLayout size={14} />,
          onClick: () => tidyLayout(),
        },
        { type: 'divider' },
        { label: '导出 PNG 图片', icon: <IconDownload size={14} />, onClick: () => void handleExport('PNG') },
        { label: '导出 Markdown 大纲', icon: <IconDownload size={14} />, onClick: () => void handleExport('MD') },
      ]
      setContextMenu({ x: clientX, y: clientY, items, label: '画布操作菜单' })
    },
    [content, selectedIds, addChild, tidyLayout],
  )

  const handleEdgeContextMenu = useCallback(
    (e: React.MouseEvent, edge: Edge) => {
      e.preventDefault()
      e.stopPropagation()
      if (edge.type === 'free') {
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          label: '连线操作菜单',
          items: [
            { label: '编辑连线文字', icon: <IconPencil size={14} />, onClick: () => setEditingEdgeId(edge.id) },
            { type: 'divider' },
            {
              label: '断开此连线',
              icon: <IconUnlink size={14} />,
              danger: true,
              onClick: () => {
                removeFreeEdge(edge.id)
                showToast('已断开连线', {
                  actionLabel: '撤销',
                  durationMs: 4500,
                  onAction: () => useMindmapStore.getState().undo(),
                })
              },
            },
          ],
        })
      } else {
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          label: '分支连线菜单',
          items: [
            { label: '选中子节点', icon: <IconCornerUpLeft size={14} />, onClick: () => select(edge.target) },
            { label: '新建同级分支', icon: <IconPlus size={14} />, onClick: () => addSibling(edge.target) },
          ],
        })
      }
    },
    [removeFreeEdge, select, addSibling],
  )

  const nodeCount = content ? Object.keys(content.nodes).length : 0
  const draftCount = useMemo(() => (content ? countDraftNodes(content) : 0), [content])
  const draftNodesList = useMemo(() => {
    if (!content) return []
    return Object.values(content.nodes)
      .filter((n) => n.draft)
      .map((n) => ({ id: n.id, text: n.text }))
  }, [content])
  const selectedLinkCount = selectedNode ? (links[selectedNode.id]?.length ?? 0) : 0

  const handleInspectorQuickRecord = useCallback(
    async (input: QuickRecordInput): Promise<QuickRecordResult> => {
      if (!onQuickRecord) return { ok: false, message: '暂不可记录' }
      const res = await onQuickRecord(input)
      if (res.ok) {
        setLiveRecordSignal((v) => v + 1)
        void refreshLinks()
      }
      return res
    },
    [onQuickRecord, refreshLinks],
  )

  // 左侧结构拖动手柄的光标胶囊文案
  const structurePillText = useMemo(() => {
    if (!structureDrag || !content) return ''
    const intent = structureDrag.intent
    if (!intent) {
      return structureDrag.ctrlHeld ? '松开取消 · 移到目标节点合并' : '拖动调层级/顺序 · 按住 Ctrl 合并'
    }
    const tgt = nodeDisplayText(content.nodes[intent.targetId]?.text, '未命名节点')
    if (intent.kind === 'merge') return `合并到「${tgt}」`
    if (intent.kind === 'reparent') return `挂到「${tgt}」下`
    return intent.position === 'before' ? `移到「${tgt}」上方` : `移到「${tgt}」下方`
  }, [structureDrag, content])

  const isOverviewZoom = zoom < OVERVIEW_ZOOM_THRESHOLD

  return (
    <div className="mm-editor canvas">
      <div className="canvas-bar" role="toolbar" aria-label="画布工具栏">
        <button type="button" className="text-btn zoom" onClick={fitToView} title="适应视图">
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" className="text-btn btn-with-icon" onClick={tidyLayout} title="整理布局（保留自由连线与便签，支持撤销）">
          <IconLayout size={13} />
          <span>整理布局</span>
        </button>
        {draftCount > 0 && (
          <button
            type="button"
            className="mm-draft-confirm-all"
            onClick={handleConfirmAllDrafts}
            title="将所有 AI 新增的虚线萌芽节点转为正式节点"
          >
            {draftCount} 个新枝 · 全部确认
          </button>
        )}
        <span className="canvas-bar-sep" aria-hidden="true" />
        <div className="right mm-toolbar-actions" ref={canvasMenuRef}>
          <button
            type="button"
            className="text-btn save-state"
            onClick={() => void save()}
            disabled={saving || !dirty}
            title="保存（已开启自动保存）"
          >
            {saving ? '保存中…' : dirty ? '未保存' : '已保存'}
          </button>
          <div className="canvas-menu-wrap">
            <button
              type="button"
              className="text-btn btn-with-icon"
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              onClick={() => {
                setExportMenuOpen((v) => !v)
                setMoreMenuOpen(false)
              }}
            >
              <IconDownload size={13} />
              <span>导出</span>
              <span className="menu-caret" aria-hidden="true">
                ▾
              </span>
            </button>
            {exportMenuOpen && (
              <div className="canvas-menu" role="menu" aria-label="导出格式">
                <button
                  type="button"
                  role="menuitem"
                  disabled={exporting != null}
                  onClick={() => {
                    setExportMenuOpen(false)
                    void handleExport('PNG')
                  }}
                >
                  <IconDownload size={13} />
                  <span>{exporting === 'PNG' ? '导出中…' : '导出 PNG'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={exporting != null}
                  onClick={() => {
                    setExportMenuOpen(false)
                    void handleExport('MD')
                  }}
                >
                  <IconDownload size={13} />
                  <span>{exporting === 'MD' ? '导出中…' : '导出 MD'}</span>
                </button>
              </div>
            )}
          </div>
          <div className="canvas-menu-wrap">
            <button
              type="button"
              className="text-btn btn-icon-only"
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              aria-label="更多操作"
              title="更多操作"
              onClick={() => {
                setMoreMenuOpen((v) => !v)
                setExportMenuOpen(false)
              }}
            >
              <IconMore size={14} />
            </button>
            {moreMenuOpen && (
              <div className="canvas-menu" role="menu" aria-label="更多操作">
                <button
                  type="button"
                  role="menuitem"
                  disabled={history.past.length === 0}
                  onClick={() => {
                    setMoreMenuOpen(false)
                    undo()
                  }}
                >
                  <IconUndo size={13} />
                  <span>撤销</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={history.future.length === 0}
                  onClick={() => {
                    setMoreMenuOpen(false)
                    redo()
                  }}
                >
                  <IconRedo size={13} />
                  <span>重做</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false)
                    fitToView()
                  }}
                >
                  <IconFitView size={13} />
                  <span>适应视图</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="stage-wrap">
        {content == null ? (
          <div className={`mm-center${error != null ? ' error' : ''}`} role={error != null ? 'alert' : undefined}>
            {error ?? '加载中…'}
          </div>
        ) : (
          <div className={`stage mm-canvas${isOverviewZoom ? ' is-zoom-overview' : ''}`} ref={mmCanvasRef}>
            <ReactFlow<MindmapRFNode, Edge>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onSelectionChange={(p) => setSelectedIds(p.nodes.map((n) => n.id))}
              selectionOnDrag={false}
              selectionKeyCode="Shift"
              multiSelectionKeyCode="Shift"
              panOnDrag={true}
              deleteKeyCode={['Backspace', 'Delete']}
              onPaneClick={(e) => {
                if (e.detail === 2 && rfRef.current && content) {
                  const p = rfRef.current.screenToFlowPosition({ x: e.clientX, y: e.clientY })
                  addChild(selectedIds[0] ?? content.rootNodeId, { x: Math.round(p.x), y: Math.round(p.y) })
                } else {
                  select(null)
                }
              }}
              onNodeContextMenu={handleNodeContextMenu}
              onPaneContextMenu={handlePaneContextMenu}
              onEdgeContextMenu={handleEdgeContextMenu}
              onNodeDragStart={onNodeDragStart}
              onNodeDrag={onNodeDrag}
              onNodeDragStop={onNodeDragStop}
              onConnect={onConnect}
              onEdgesDelete={onEdgesDelete}
              onMove={(_, viewport) => {
                setZoom(viewport.zoom)
                setLinksPopover(null)
              }}
              nodesConnectable={true}
              nodesFocusable={false}
              minZoom={FLOW_MIN_ZOOM}
              maxZoom={FLOW_MAX_ZOOM}
              proOptions={{ hideAttribution: true }}
              onInit={(inst) => {
                rfRef.current = inst
              }}
            >
              <Background variant={BackgroundVariant.Dots} gap={22} size={1.6} color="var(--dot)" />
              <NodeMeasureTrigger content={content} />
              <InitialFitController
                positions={positions}
                mindmapId={mindmapId}
                rootNodeId={content.rootNodeId}
                canvasRef={mmCanvasRef}
                onZoomChange={setZoom}
              />
            </ReactFlow>
          </div>
        )}

        <SessionTape
          sessionId={sessionId}
          links={links}
          selectedNodeId={selectedNode?.id ?? null}
          highlightEntryId={tapeFocusEntryId}
          recordSignal={recordSignal + liveRecordSignal}
          onSelectNode={handleTapeSelectNode}
          onOpenEntry={onOpenEntry}
          onOpenSession={onOpenSession}
          onStartSession={onStartSession}
          onEntryCountChange={handleTapeEntryCount}
        />
      </div>

      {/* 左侧结构/合并拖动连线覆盖层 */}
      {structureDrag && (
        <>
          <svg className="mm-structure-overlay" aria-hidden="true">
            <line
              x1={structureDrag.startScreen.x}
              y1={structureDrag.startScreen.y}
              x2={structureDrag.curScreen.x}
              y2={structureDrag.curScreen.y}
              stroke={structureDrag.intent?.kind === 'merge' ? 'var(--clay)' : 'var(--accent)'}
              strokeWidth={1.8}
              strokeDasharray="5 4"
            />
            <circle
              cx={structureDrag.curScreen.x}
              cy={structureDrag.curScreen.y}
              r={3.5}
              fill={structureDrag.intent?.kind === 'merge' ? 'var(--clay)' : 'var(--accent)'}
            />
          </svg>
          <div
            className={`mm-structure-pill${structureDrag.intent ? ` ${structureDrag.intent.kind}` : ''}`}
            style={{
              left: structureDrag.curScreen.x + 14,
              top: structureDrag.curScreen.y + 12,
            }}
          >
            {structurePillText}
          </div>
        </>
      )}

      {linksPopover && content?.nodes[linksPopover.nodeId] && (
        <NodeLinksPopover
          mindmapId={mindmapId}
          nodeId={linksPopover.nodeId}
          nodeText={content.nodes[linksPopover.nodeId].text}
          x={linksPopover.x}
          y={linksPopover.y}
          onClose={() => setLinksPopover(null)}
          onOpenEntry={(entry: LinkedEntry) => onOpenEntry?.(entry.sessionId, entry.entryId, entry.seq)}
          onManage={() => openLinkDialog(linksPopover.nodeId)}
        />
      )}

      {linkDialogNode && content?.nodes[linkDialogNode] && mindmap?.workspaceId != null && (
        <NodeEntryLinkDialog
          mindmapId={mindmapId}
          nodeId={linkDialogNode}
          workspaceId={mindmap.workspaceId}
          initialEntryIds={links[linkDialogNode] ?? []}
          onClose={() => setLinkDialogNode(null)}
          onSaved={() => void refreshLinks()}
        />
      )}

      {inspectorSlot != null &&
        selectedNode != null &&
        createPortal(
          <NodeInspector
            mindmapId={mindmapId}
            mindmapName={mindmap?.name ?? ''}
            mindmapUpdatedAt={mindmap?.updatedAt ?? null}
            node={selectedNode}
            isRoot={selectedNode?.parentId === null}
            selectedCount={selectedIds.length}
            linkCount={selectedLinkCount}
            linkVersion={linkVersion}
            sessionId={sessionId}
            onLocate={() => {
              if (selectedNode) locateNode(selectedNode.id)
            }}
            onClearCommit={() => {
              if (selectedNode) updateCommit(selectedNode.id, null)
            }}
            onUnlink={() => (selectedNode ? unlinkSelectedNode(selectedNode.id) : Promise.resolve())}
            onUpdateStyles={(patch) => updateStyles(selectedIds, patch)}
            onUpdateText={(text) => {
              if (selectedNode) updateText(selectedNode.id, text)
            }}
            onUpdateNote={(note) => {
              if (selectedNode) updateNote(selectedNode.id, note)
            }}
            onAddChild={() => {
              if (selectedNode) addChild(selectedNode.id)
            }}
            onDeleteNode={() => {
              if (selectedNode) deleteIdsWithUndo([selectedNode.id])
            }}
            onToggleEntryLink={(entryId, linked) =>
              selectedNode ? handleToggleEntryLink(selectedNode.id, entryId, linked) : Promise.resolve()
            }
            onManageLinksDialog={() => {
              if (selectedNode) openLinkDialog(selectedNode.id)
            }}
            onOpenEntry={handleInspectorEntry}
            totalNodes={nodeCount}
            totalEntries={tapeEntryCount}
            draftNodes={draftNodesList}
            onSelectDraftNode={locateNode}
            onConfirmAllDrafts={handleConfirmAllDrafts}
            onAddRootNode={() => {
              if (content) addChild(content.rootNodeId)
            }}
            onQuickRecord={onQuickRecord ? handleInspectorQuickRecord : undefined}
            quickRecordDisabledReason={quickRecordDisabledReason}
            quickRecordInputRef={quickRecordInputRef}
          />,
          inspectorSlot,
        )}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          ariaLabel={contextMenu.label}
          onClose={() => setContextMenu(null)}
        />
      )}

      <div className="mm-statusbar">
        <span>{nodeCount} 节点</span>
        <span>统一画布</span>
        <span>{Math.round(zoom * 100)}%</span>
      </div>
    </div>
  )
})

MindMapEditor.displayName = 'MindMapEditor'
