// 导图编辑器（07 §4 树状 + §5 画布双模式）：React Flow 渲染 + 自研树布局。
// 树状：点选节点、双击编辑、拖拽改层级（悬停高亮）、折叠/展开、缩放/平移、双击空白加节点、快捷键。
// 画布（M2 任务一）：自由拖拽（layout 持久化）、自由连线（type=free，可删除）、树→画布平铺、画布→树严格树判定 + 三选一。
//
// 界面原型 02 实装（scripts/out/ui-spec.md §3-B）：画布列 DOM 固定为
//   .mm-editor > .canvas-bar + .stage-wrap > .stage.mm-canvas(ReactFlow) + SessionTape
// 另经 createPortal 把 NodeInspector 填充进 App 的 300px <aside class="inspector">；
// 对外用 React.forwardRef 暴露 requestMode / addNode / linkEntryToSelected，经 onViewState 上报视图状态
// （App 60px 工作区头 meta/seg/新建节点使用）。既有交互全部保留：双模式与「非树边三选一」对话框、
// 撤销/重做、便签、PNG/OPML/MD 导出、适应视图/整理布局、缩放/平移、框选多选、拖拽改层级、连线标签、
// 搜索定位静态高亮 2s、挂接弹层与挂接管理对话框、错误 toast。
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useKeymap } from '../../utils/useKeymap'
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
import { getMindmapLinks, replaceNodeLinks } from '../../api/linkage'
import { useMindmapStore } from '../../store/useMindmapStore'
import type { MindmapMode } from '../../store/useMindmapStore'
import { downloadBase64File, downloadTextFile } from '../../utils/download'
import { descendants } from './content'
import type { MindmapContent } from './content'
import { computeTreeLayout, type LayoutPoint } from './treeLayout'
import { computeFitViewport, contentExceedsViewport, nodesReadyForFit } from './fitCheck'
import { MindmapNode, type MindmapRFNode } from './MindmapNode'
import { FreeEdge, type FreeEdgeData } from './FreeEdge'
import { NodeInspector } from './NodeInspector'
import { nodeDisplayText } from './nodeCard'
import { SessionTape } from '../session/SessionTape'
import { NodeEntryLinkDialog } from '../linkage/NodeEntryLinkDialog'
import { NodeLinksPopover } from '../linkage/NodeLinksPopover'
import type { LinkedEntry } from '../../api/types'
import '../linkage/linkage.css'
import './mindmap.css'

// 节点估宽/高（仅用于拖拽落点中心判定与 jsdom/极端情况下适应视口兜底估算；
// 真实布局坐标/尺寸完全来自 treeLayout 与 React Flow 测量，不在此压缩或写死）。
// 原型卡片有标题+摘句+底部记录行，估高取 88 以贴近真实中心。
const NODE_W = 160
const NODE_H = 88
// 判定「拖到某节点上」的最大中心距离。
const DROP_RADIUS = 120
// React Flow 缩放上下限（与 <ReactFlow minZoom/maxZoom> 一致，兜底适应视口计算复用）。
const FLOW_MIN_ZOOM = 0.2
const FLOW_MAX_ZOOM = 2.5

const nodeTypes = { mindmap: MindmapNode }

// 自由连线自定义边（PRD B2.2 P1「可编辑标签」）：标签胶囊渲染 + 双击编辑。
const edgeTypes = { free: FreeEdge }

/** 导图视图状态（App 60px 工作区头 meta / seg 数据源，scripts/out/ui-spec.md §3-B 契约）。 */
export interface MindMapViewState {
  mode: MindmapMode
  nodeCount: number
  dirty: boolean
  saving: boolean
  /** 纸张会话带当前会话条目数（无会话 = 0）。 */
  entryCount: number
  sessionId: number | null
}

/** 导图编辑器命令式句柄（App 顶栏 seg / 「＋ 新建节点」/ 快速记录挂接使用）。 */
export interface MindMapEditorHandle {
  /** App 工作区头 seg 切换模式；内部沿用 trySwitch 的「非树边三选一」对话框。 */
  requestMode(next: MindmapMode): void
  /** App 工作区头「＋ 新建节点」：等价既有 addNodeShortcut（画布模式落点同原逻辑）。 */
  addNode(): void
  /** 快速记录提交后把新条目挂到当前选中节点；返回节点文本（无选中返回 null）。 */
  linkEntryToSelected(entryId: number): Promise<string | null>
}

export interface MindMapEditorProps {
  mindmapId: number
  /** 搜索跳转定位（PRD D2）：加载后选中该节点并静态高亮 2s。 */
  highlightNodeId?: string | null
  /** App 的 300px 检视栏容器；非空时 createPortal 渲染 NodeInspector。 */
  inspectorSlot: HTMLElement | null
  /** 本次会话（纸张会话带数据源）；null = 工作区还没有会话。 */
  sessionId: number | null
  /** 快速记录 / 外部新增条目后自增，用于刷新纸张带并滚到最右。 */
  recordSignal?: number
  /** 点击会话带中未挂接节点的条目 → 打开会话视图定位（沿用 App handleOpenSessionEntry）。 */
  onOpenEntry?: (sessionId: number, entryId: number, seq: number) => void
  /** 纸张带头部「本次会话」点击 → 打开会话视图。 */
  onOpenSession?: (sessionId: number) => void
  /** 无会话空态「开始会话」按钮（可选；App 未接线时按钮仍渲染、点击 no-op）。 */
  onStartSession?: () => void
  /** 视图状态上报（App 60px 工作区头 meta/seg 使用）。 */
  onViewState?: (s: MindMapViewState) => void
  /** 关联提交详情所需仓库路径（可选；转发给 NodeInspector，失败静默省略）。 */
  repoPath?: string | null
}

/**
 * 节点（重）建后显式触发 XYFlow 测量（M2 总验收 GUI 实测修复）。
 * 本应用的节点/手柄是异步重建的（内容加载、增删改、模式切换），XYFlow 的 ResizeObserver 自动测量
 * 在这些场景下不触发——未测量的节点保持 visibility:hidden（画布不可见）且 handleBounds 缺失（自由连线
 * 无法完成）。必须放在 <ReactFlow> 子树内：useUpdateNodeInternals 依赖 ReactFlow 内部 store 上下文，
 * 放在外面拿到的是外层 Provider 的空 store（本应用没有 Provider），调用会静默空转。
 * 注：进入导图的自动适应不再依赖此处的测量触发——改由 InitialFitController 以 rAF 轮询
 * rf.getNodes() 的 measured 为准（见下）。本组件仅负责补齐 handleBounds 供自由连线连接。
 */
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

/**
 * 首开/切图/切模式自动适应控制器（根因修复：v1.1 缺陷集「进入导图自动适应」遗留的时序竞态）。
 * 必须挂在 <ReactFlow> 子树内（useReactFlow 依赖 RF store 上下文；父组件 MindMapEditor 在
 * <ReactFlow> 之外拿不到 store）。
 *
 * 旧实现用 ReactFlow 的 fitView prop：其内部 fitViewQueued 在首个 updateNodeInternals 成功时即解析，
 * 而该时刻往往仅部分节点完成测量——getFitViewNodes 会过滤掉未测量节点，包围盒残缺→错配；之后
 * fitViewQueued 已置 false 不再重算。autoFit 兜底又仅在「内容超出视口」时触发，当错配视图缩放过小
 * （内容恰好可见但极小）时也不触发 → 用户须手动多次缩放（百节点/主图/asdfsda 等大图复现）。
 *
 * 07 §19 修复二根因（GUI 实机打点证实，见 docs/07 §19）：曾用 useNodesInitialized() 作为主路径 effect
 * 依赖——全部节点测量完成（nodesInitialized=true）时排程双 rAF 调 fitView 并置 doneKey。但本应用
 * 内容 effect 每次 setNodes(buildNodes(...)) 重建全部节点对象（内容重载 / 挂接 links 到达等触发），
 * React Flow adoptUserNodes 把 measured 重置为 undefined → useNodesInitialized 翻 false → 主 effect
 * 清理函数 cancelAnimationFrame 掉已排程的 fitView（doneKey 已置位阻断重排与 800ms 兜底）。是否失效
 * 取决于 outer rAF 与 cleanup 的子帧竞态：outer 先 fire（排程未追踪的 inner）则 cancel 无效、fitView
 * 照常执行；cleanup 先到则取消 outer、fitView 永不执行、视口停左上角。打点亦证 measured 确会经
 * ResizeObserver 回填（0/11→11/11 约 4ms），故旧 carryMeasured 尝试（保留旧 measured）前提错误、反致
 * 首开失效，已回退。
 *
 * 现改为：主路径 effect 不再依赖 useNodesInitialized（避免重建翻 false 触发清理取消 fitView），改为
 * positions 就绪后以 rAF 轮询 nodesReadyForFit(rf.getNodes(), positions)——store 节点须恰为本图全部
 * 节点且宽高测量完整（07 §25：防切图时 store 残留上一图已测量节点致 fitView 用错边界），就绪即
 * 一次性 fitView 并置 doneKey。重建造成的瞬时 measured 重置不再取消已排程的拟合（effect 不重排），
 * fitView 必然执行。保留 computeFitViewport 兜底（jsdom 无真实布局 / 极端未测量情况，由节点坐标
 * 确定性计算）。
 */
function InitialFitController({
  positions,
  mindmapId,
  mode,
  canvasRef,
  onFitDone,
}: {
  positions: Map<string, LayoutPoint>
  mindmapId: number
  mode: MindmapMode
  canvasRef: { current: HTMLDivElement | null }
  onFitDone: (key: string, settlesAt: number) => void
}) {
  const rf = useReactFlow()
  const doneKeyRef = useRef<string | null>(null)

  // 主路径：内容就绪后以 rAF 轮询「全部节点已测量」，就绪即一次性 fitView（包围盒完整，根除残缺错配）。
  // 不依赖 useNodesInitialized：内容 effect 每次 setNodes(buildNodes) 重建节点对象，React Flow
  // adoptUserNodes 把 measured 重置为 undefined → useNodesInitialized 翻 false；若作为 effect 依赖，
  // 其翻 false 时清理函数会 cancelAnimationFrame 掉已排程的 fitView，且 doneKey 已置位阻断重排与
  // 兜底，导致 fitView 永不执行、视口停左上角（07 §19 修复二根因，GUI 实机打点证实）。改为 effect
  // 仅依赖 positions/mindmapId/mode，内部 rAF 轮询 rf.getNodes() 实测 measured，全部测量完成即 fitView
  // 并置 doneKey；重建造成的瞬时 measured 重置不再取消已排程的拟合（effect 不因 nodesInitialized 重排）。
  useEffect(() => {
    if (positions.size === 0) return
    const key = `${mindmapId}:${mode}`
    if (doneKeyRef.current === key) return
    let raf = 0
    let tries = 0
    const tick = () => {
      if (doneKeyRef.current === key) return // 同 key 重排时直接退出，避免重复 fit
      // 就绪判定（07 §25）：store 节点须恰为本图全部节点且宽高测量完整——
      // 防切图时 store 残留上一图已测量节点 / 高度未回填两类竞态导致 fitView 用残缺边界。
      const allMeasured = nodesReadyForFit(rf.getNodes(), positions)
      if (allMeasured) {
        doneKeyRef.current = key
        rf.fitView({ padding: 0.2, duration: 300 })
        onFitDone(key, performance.now() + 350)
        return
      }
      if (tries > 30) return // ~500ms 仍未就绪：放弃主路径，交由下方 800ms 兜底确定性计算
      tries++
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [positions, mindmapId, mode, rf, onFitDone])

  // 兜底：主路径 rAF 轮询超时仍未测量完成时（真实环境理论不发生 / jsdom 无真实布局），由节点坐标确定性计算。
  useEffect(() => {
    if (positions.size === 0) return
    const key = `${mindmapId}:${mode}`
    if (doneKeyRef.current === key) return
    const timer = window.setTimeout(() => {
      if (doneKeyRef.current === key) return // 已由主路径（rAF 轮询测量完成）完成
      const wrap = canvasRef.current
      if (!wrap || wrap.clientWidth === 0) return
      const vp = computeFitViewport(
        Array.from(positions.values()),
        wrap.clientWidth,
        wrap.clientHeight,
        NODE_W,
        NODE_H,
        0.2,
        FLOW_MIN_ZOOM,
        FLOW_MAX_ZOOM,
      )
      if (!vp) return
      rf.setViewport(vp)
      doneKeyRef.current = key
      onFitDone(key, 0) // 即时无动画，立即放行 autoFit
    }, 800)
    return () => window.clearTimeout(timer)
  }, [positions, mindmapId, mode, canvasRef, rf, onFitDone])

  return null
}

function buildNodes(
  content: MindmapContent,
  positions: Map<string, LayoutPoint>,
  childCount: Map<string, number>,
  selectedIds: string[],
  mode: MindmapMode,
  flashId: string | null,
  linkage: {
    mindmapId: number
    links: Record<string, number[]>
    onShowNodeLinks: (nodeId: string) => void
    onManageLinks: (nodeId: string) => void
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
      // 节点删除走 store + window 键处理（带确认），禁用 React Flow 内建删除避免双删（PRD B2.6 批量删除）。
      deletable: false,
      data: {
        text: n.text,
        // 界面原型 02 节点卡片：serif 摘句 + 首个标签 chip。
        note: n.note ?? '',
        tags: n.tags ?? [],
        style: n.style,
        sticky: n.sticky,
        isRoot: id === content.rootNodeId,
        hasChildren: (childCount.get(id) ?? 0) > 0,
        childCount: childCount.get(id) ?? 0,
        collapsed: n.collapsed,
        // 画布模式：渲染连接手柄；position 保留（工具栏已移除，数据字段不丢）。
        connectable: mode === 'canvas',
        position: pos,
        // 搜索跳转定位（PRD D2）：目标节点静态 accent-soft 高亮 2s（无动画）。
        flash: id === flashId,
        // 联动（v1.1 P1）：底部「N 条记录」/挂接详情弹层。
        mindmapId: linkage.mindmapId,
        linkCount: linkage.links[id]?.length ?? 0,
        onShowNodeLinks: linkage.onShowNodeLinks,
        onManageLinks: linkage.onManageLinks,
      },
    })
  }
  return out
}

function buildEdges(
  content: MindmapContent,
  positions: Map<string, LayoutPoint>,
  mode: MindmapMode,
  onUpdateEdgeLabel: FreeEdgeData['onUpdateLabel'],
  selectedEdgeIds: Set<string> = new Set(),
): Edge[] {
  const out: Edge[] = []
  // 原型连线：树状 1.3px 实线 line-strong；画布切换为蓝色虚线（§「画布」原型 .app[data-mode=canvas]）。
  const parentStroke =
    mode === 'tree'
      ? { stroke: 'var(--line-strong)', strokeWidth: 1.3 }
      : { stroke: 'var(--blue)', strokeWidth: 1.3, strokeDasharray: '4 4' }
  // 父链边（由 parentId 派生，05 §4 语义）：树模式主结构；画布模式保留展示但不可删除。
  for (const n of Object.values(content.nodes)) {
    if (!n.parentId || !positions.has(n.id) || !positions.has(n.parentId)) continue
    out.push({
      id: `pc:${n.id}`,
      source: n.parentId,
      target: n.id,
      type: 'smoothstep',
      deletable: false,
      selectable: mode === 'tree',
      style: parentStroke,
    })
  }
  // 自由连线（type=free，PRD B2.2）：仅画布模式渲染，树视图忽略（PRD B3.3）。
  // 标签（PRD B2.2 P1「可编辑标签」）：自定义边 FreeEdge 渲染中点胶囊，双击编辑走 store。
  if (mode === 'canvas') {
    for (const e of content.edges) {
      if (!positions.has(e.source) || !positions.has(e.target)) continue
      out.push({
        id: e.id,
        source: e.source,
        target: e.target,
        type: 'free',
        deletable: true,
        // 保留当前选中态：点击选中边会联动取消节点选中 → selectedIds 变化触发本 effect 重建，
        // 若不带入 selected 标记会把刚选中的边立即「洗掉」，导致按 Delete 无法断开连线（人工验收反馈）。
        selected: selectedEdgeIds.has(e.id),
        // 颜色走 CSS 类（mm-free-edge）：内联 style 会压掉选中态变色，选中无高亮反馈（人工验收反馈）。
        className: 'mm-free-edge',
        markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18, color: 'var(--blue)' },
        label: e.label ?? undefined,
        data: { onUpdateLabel: onUpdateEdgeLabel },
      })
    }
  }
  return out
}

/** 计算拖拽落点：返回距离拖拽中心最近且在阈值内的目标节点 id（排除自身及其后代），无则 null。 */
function findDropTarget(
  draggedId: string,
  draggedPos: XYPosition,
  positions: Map<string, LayoutPoint>,
  exclude: Set<string>,
): string | null {
  const cx = draggedPos.x + NODE_W / 2
  const cy = draggedPos.y + NODE_H / 2
  let best: string | null = null
  let bestDist = DROP_RADIUS
  for (const [id, p] of positions) {
    if (id === draggedId || exclude.has(id)) continue
    const d = Math.hypot(p.x + NODE_W / 2 - cx, p.y + NODE_H / 2 - cy)
    if (d < bestDist) {
      bestDist = d
      best = id
    }
  }
  return best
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
    repoPath = null,
  }: MindMapEditorProps,
  ref,
) {
  const load = useMindmapStore((s) => s.load)
  const select = useMindmapStore((s) => s.select)
  const setSelectedIds = useMindmapStore((s) => s.setSelectedIds)
  const addChild = useMindmapStore((s) => s.addChild)
  const addStickyNote = useMindmapStore((s) => s.addStickyNote)
  const updateStyles = useMindmapStore((s) => s.updateStyles)
  const deleteNodes = useMindmapStore((s) => s.deleteNodes)
  const moveNode = useMindmapStore((s) => s.moveNode)
  const moveNodesLayout = useMindmapStore((s) => s.moveNodesLayout)
  const addFreeEdge = useMindmapStore((s) => s.addFreeEdge)
  const removeFreeEdge = useMindmapStore((s) => s.removeFreeEdge)
  const updateEdgeLabel = useMindmapStore((s) => s.updateEdgeLabel)
  const switchMode = useMindmapStore((s) => s.switchMode)
  const forceTreeMode = useMindmapStore((s) => s.forceTreeMode)
  const ignoreFreeEdgesToTree = useMindmapStore((s) => s.ignoreFreeEdgesToTree)
  const save = useMindmapStore((s) => s.save)
  const undo = useMindmapStore((s) => s.undo)
  const redo = useMindmapStore((s) => s.redo)
  const clearError = useMindmapStore((s) => s.clearError)

  const mindmap = useMindmapStore((s) => s.mindmap)
  const content = useMindmapStore((s) => s.content)
  const history = useMindmapStore((s) => s.history)
  const selectedIds = useMindmapStore((s) => s.selectedIds)
  const mode = useMindmapStore((s) => s.mode)
  const error = useMindmapStore((s) => s.error)
  const saving = useMindmapStore((s) => s.saving)
  const dirty = useMindmapStore((s) => s.dirty)

  const [nodes, setNodes, onNodesChange] = useNodesState<MindmapRFNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [zoom, setZoom] = useState(1)
  // 画布→树遇非树边时的三选一对话框（07 §5）。
  const [dialogOpen, setDialogOpen] = useState(false)
  // 画布条右侧小菜单（原型只有「已保存 / 导出」，其余能力收进浮层，避免工具条拥挤）。
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const canvasMenuRef = useRef<HTMLDivElement | null>(null)
  // 搜索跳转定位（PRD D2）：高亮中的节点 id，2s 后清空（静态 accent-soft，无动画）。
  const [flashId, setFlashId] = useState<string | null>(null)
  // 导出（PRD B5，M4 任务三）：当前导图 → PNG/OPML/MD；导出前若有未保存修改先保存，保证产物与画布一致。
  const [exporting, setExporting] = useState<MindmapExportType | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  // 联动操作（解除挂接）错误：与保存/导出错误共用同一个 toast。
  const [linkError, setLinkError] = useState<string | null>(null)
  const dragging = useRef(false)
  const dropTargetRef = useRef<string | null>(null)
  const rfRef = useRef<ReactFlowInstance<MindmapRFNode, Edge> | null>(null)
  // 自适应缩放（v1.1 P1）：内容变化后的防抖检查定时器 + 画布容器 ref
  const autoFitTimerRef = useRef<number | null>(null)
  const mmCanvasRef = useRef<HTMLDivElement | null>(null)
  // 首开/切图自动适应状态（由 InitialFitController 经 onFitDone 回写）：
  // initialFitKeyRef = 已完成初始适应的入口键 `mindmapId:mode`；initialFitSettlesAtRef = 初始
  // fitView 动画应结束时刻。autoFit 在此之前禁用，避免用残缺包围盒错配打断动画（首开需多次缩放根因）。
  const initialFitKeyRef = useRef<string | null>(null)
  const initialFitSettlesAtRef = useRef(0)

  // 联动（v1.1 P1）：导图挂接图（nodeId → [entryId]）、挂接详情弹层、挂接管理对话框；
  // linkVersion = 挂接关系版本号（检视栏据此重拉条目详情）。
  const [links, setLinks] = useState<Record<string, number[]>>({})
  const [linkVersion, setLinkVersion] = useState(0)
  const [linksPopover, setLinksPopover] = useState<{ nodeId: string; x: number; y: number } | null>(null)
  const [linkDialogNode, setLinkDialogNode] = useState<string | null>(null)
  // 纸张会话带：条目数上报（onViewState.entryCount）与检视栏「关联记录」定位高亮。
  const [tapeEntryCount, setTapeEntryCount] = useState(0)
  const [tapeFocusEntryId, setTapeFocusEntryId] = useState<number | null>(null)

  const refreshLinks = useCallback(async () => {
    try {
      setLinks(await getMindmapLinks(mindmapId))
    } catch {
      setLinks({}) // 挂接图加载失败不阻塞画布（徽标/记录数暂时不展示）
    }
    setLinkVersion((v) => v + 1)
  }, [mindmapId])

  useEffect(() => {
    void refreshLinks()
  }, [refreshLinks])

  useEffect(() => {
    void load(mindmapId)
  }, [mindmapId, load])

  const positions = useMemo(() => {
    if (!content) return new Map<string, LayoutPoint>()
    // 画布模式折叠忽略（05 §4），树布局作为未摆放节点的回退坐标。
    const tree = computeTreeLayout(content, mode === 'canvas')
    if (mode === 'tree') return tree
    const m = new Map<string, LayoutPoint>()
    for (const [id, n] of Object.entries(content.nodes)) {
      m.set(id, n.layout ?? tree.get(id) ?? { x: 0, y: 0 })
    }
    return m
  }, [content, mode])

  // 搜索跳转定位：内容就绪后选中目标节点、居中视口并静态高亮 2s（PRD D2「跳转后目标高亮」，
  // 界面原型 02 要求无动画 → 静态 accent-soft 高亮，不再闪烁）。
  // highlightedRef 保证同一目标节点只处理一次（内容/坐标变化不重复触发）。
  const highlightedRef = useRef<string | null>(null)
  useEffect(() => {
    if (!highlightNodeId || !content || !content.nodes[highlightNodeId]) return
    if (highlightedRef.current === highlightNodeId) return
    highlightedRef.current = highlightNodeId
    select(highlightNodeId)
    setFlashId(highlightNodeId)
    const pos = positions.get(highlightNodeId)
    if (pos) {
      void rfRef.current?.setCenter(pos.x + NODE_W / 2, pos.y + NODE_H / 2, { zoom: 1, duration: 300 })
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

  // 联动：点节点底部「N 条记录」按钮 → 在节点旁弹出挂接详情（flowToScreenPosition 换算屏幕锚点；画布平移/缩放时关闭）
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

  /** InitialFitController 完成初始适应后回写状态（供 autoFitIfNeeded 守门）。 */
  const handleInitialFitDone = useCallback((key: string, settlesAt: number) => {
    initialFitKeyRef.current = key
    initialFitSettlesAtRef.current = settlesAt
  }, [])

  /**
   * 自适应缩放（v1.1 P1，PRD §5 P1）：内容变化后仅当节点包围盒超出视口（含边距）才自动 fitView，
   * 未超出保持用户视野（"不打扰"语义）。实时节点取 React Flow 实例（拖拽后闭包 nodes 滞后）。
   * 首开/切图的初始适应由 InitialFitController 承担（等待全部测量完成）；在此之前及初始动画进行
   * 期间跳过，避免用残缺包围盒错配（首开需多次缩放的根因）。
   */
  const autoFitIfNeeded = useCallback(() => {
    const inst = rfRef.current
    const wrap = mmCanvasRef.current
    if (!inst || !wrap || wrap.clientWidth === 0) return
    const key = `${mindmapId}:${mode}`
    if (initialFitKeyRef.current !== key) return
    if (performance.now() < initialFitSettlesAtRef.current) return
    const b = inst.getNodesBounds(inst.getNodes())
    if (
      contentExceedsViewport(
        { minX: b.x, minY: b.y, maxX: b.x + b.width, maxY: b.y + b.height },
        inst.getViewport(),
        wrap.clientWidth,
        wrap.clientHeight,
      )
    ) {
      void inst.fitView({ padding: 0.12, duration: 300 })
    }
  }, [mindmapId, mode])

  /** 双 rAF 等 React Flow 完成节点测量后执行自适应检查（与首帧 fitView 同款时序）。 */
  const scheduleAutoFit = useCallback(() => {
    if (autoFitTimerRef.current != null) {
      window.clearTimeout(autoFitTimerRef.current)
    }
    autoFitTimerRef.current = window.setTimeout(() => {
      requestAnimationFrame(() => requestAnimationFrame(() => autoFitIfNeeded()))
    }, 300)
  }, [autoFitIfNeeded])

  /** 画布条「适应视图」按钮：duration 300 平滑动画（与自适应缩放同节奏）。
   *  首开/切图的自动适应由 InitialFitController 承担（不依赖此按钮）。 */
  const fitToView = useCallback(() => {
    void rfRef.current?.fitView({ padding: 0.2, duration: 300 })
  }, [])

  // 组件卸载清理自适应防抖定时器。
  useEffect(() => () => {
    if (autoFitTimerRef.current != null) window.clearTimeout(autoFitTimerRef.current)
  }, [])

  // 画布条小菜单：点击外部 / Esc 关闭（无动效，纯显隐）。
  useEffect(() => {
    if (!exportMenuOpen && !moreMenuOpen) return
    const onDown = (e: MouseEvent) => {
      // 注意：本文件从 @xyflow/react 导入了类型 Node，此处 DOM 节点用 HTMLElement 避免类型遮蔽。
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
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [exportMenuOpen, moreMenuOpen])

  // 窗口/面板尺寸变化：缩小导致内容超出时自动适应（React Flow v12 无 onResize prop，走 window resize）。
  useEffect(() => {
    const onResize = () => scheduleAutoFit()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [scheduleAutoFit])

  // 布局/内容变化时同步节点与边（拖拽中跳过，避免打断拖拽）。
  useEffect(() => {
    if (!content || dragging.current) return
    setNodes(
      buildNodes(content, positions, childCount, selectedIds, mode, flashId, {
        mindmapId,
        links,
        onShowNodeLinks: openNodeLinks,
        onManageLinks: openLinkDialog,
      }),
    )
    // 函数式更新保留当前边选中态：点击选中边会联动取消节点选中（selectedIds 变化触发本 effect），
    // 直接重建会把刚选中的边洗掉，导致「选中边按 Delete 断开」失效（人工验收反馈修复）。
    setEdges((current) =>
      buildEdges(
        content,
        positions,
        mode,
        updateEdgeLabel,
        new Set(current.filter((e) => e.selected).map((e) => e.id)),
      ),
    )
    // 自适应缩放（v1.1 P1）：内容/布局变化后，仅当超出视口才自动适应（防抖 300ms）。
    // 首开/切图的初始适应由 InitialFitController 承担（等待全部测量完成，防抖触发时其通常已完成；
    // 未完成则 autoFitIfNeeded 守门跳过，不会用残缺包围盒错配）。
    scheduleAutoFit()
  }, [content, positions, childCount, selectedIds, mode, flashId, mindmapId, links, openNodeLinks, openLinkDialog, updateEdgeLabel, setNodes, setEdges, scheduleAutoFit])

  const trySwitch = useCallback(
    (next: MindmapMode) => {
      const r = switchMode(next)
      if (r === 'non-tree') setDialogOpen(true)
    },
    [switchMode],
  )

  const onNodeDragStart = useCallback(() => {
    dragging.current = true
    dropTargetRef.current = null
  }, [])

  const onNodeDrag = useCallback(
    (_e: unknown, node: Node) => {
      if (!content || mode !== 'tree') return
      const target = findDropTarget(node.id, node.position, positions, descendants(content, node.id))
      if (target === dropTargetRef.current) return
      dropTargetRef.current = target
      setNodes((nds) => nds.map((n) => ({ ...n, data: { ...n.data, hover: n.id === target } })))
    },
    [content, mode, positions, setNodes],
  )

  const onNodeDragStop = useCallback(
    (_e: unknown, node: Node, nodes: Node[]) => {
      dragging.current = false
      if (mode === 'canvas') {
        // 画布：自由摆放，落点坐标写入 layout 持久化（PRD B2.1/B2.6 批量移动：多选拖一个带动全体）。
        const moved = nodes.filter((n) => selectedIds.includes(n.id))
        moveNodesLayout(moved.map((n) => ({ id: n.id, x: n.position.x, y: n.position.y })))
        // 自适应缩放：拖出视野后自动拉回（双 rAF 等节点测量完成）
        requestAnimationFrame(() => requestAnimationFrame(() => autoFitIfNeeded()))
        return
      }
      const target = dropTargetRef.current
      dropTargetRef.current = null
      const newParent = target ?? content?.rootNodeId
      if (newParent) moveNode(node.id, newParent)
    },
    [mode, content, moveNode, moveNodesLayout, selectedIds, autoFitIfNeeded],
  )

  const onConnect = useCallback(
    (conn: Connection) => {
      if (conn.source && conn.target) addFreeEdge(conn.source, conn.target)
    },
    [addFreeEdge],
  )

  // 画布模式删除自由连线（父链边 deletable=false 不会走到这里）。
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

  const deleteSelected = useCallback(() => {
    if (!content || selectedIds.length === 0) return
    // 过滤根节点（不可删）；批量删除走 deleteNodes 并集去重（PRD B2.6）。
    const deletable = selectedIds.filter((id) => content.nodes[id]?.parentId !== null)
    if (deletable.length === 0) return
    const subtree = deletable.reduce((sum, id) => sum + descendants(content, id).size, 0)
    const msg =
      deletable.length > 1
        ? `删除 ${deletable.length} 个节点${subtree > 0 ? `及其 ${subtree} 个子节点` : ''}？`
        : subtree > 0
          ? `删除该节点及其 ${subtree} 个子节点？`
          : '删除该节点？'
    if (window.confirm(msg)) deleteNodes(deletable)
  }, [selectedIds, content, deleteNodes])

  // 自由便签（PRD B2.5）：在画布视口中心落一张无文本备注卡。
  const addSticky = useCallback(() => {
    if (!content || !rfRef.current) return
    const rect = mmCanvasRef.current?.getBoundingClientRect()
    const center = rect
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : { x: window.innerWidth / 2, y: window.innerHeight / 2 }
    const p = rfRef.current.screenToFlowPosition(center)
    addStickyNote({ x: Math.round(p.x), y: Math.round(p.y) })
  }, [content, addStickyNote])

  /** 选中并居中某个节点（纸张带点击挂接条目 / 检视栏「在地图中定位」）。 */
  const locateNode = useCallback(
    (nodeId: string) => {
      const state = useMindmapStore.getState()
      if (!state.content?.nodes[nodeId]) return
      select(nodeId)
      const pos = positions.get(nodeId)
      if (pos && rfRef.current) {
        void rfRef.current.setCenter(pos.x + NODE_W / 2, pos.y + NODE_H / 2, {
          zoom: rfRef.current.getZoom(),
          duration: 300,
        })
      }
    },
    [positions, select],
  )

  /** 纸张带点击已挂接条目 → 选中对应节点（保持在画布上下文）。 */
  const handleTapeSelectNode = useCallback(
    (nodeId: string) => {
      locateNode(nodeId)
    },
    [locateNode],
  )

  /** 检视栏关联记录点击：纸张带高亮该条目；若条目不属于当前会话则跳转会话视图定位。 */
  const handleInspectorEntry = useCallback(
    (entry: LinkedEntry) => {
      setTapeFocusEntryId(entry.entryId)
      if (sessionId == null || entry.sessionId !== sessionId) {
        onOpenEntry?.(entry.sessionId, entry.entryId, entry.seq)
      }
    },
    [sessionId, onOpenEntry],
  )

  /** 检视栏「解除挂接」：清空该节点全部挂接并刷新挂接图（失败经 toast 提示）。 */
  const unlinkSelectedNode = useCallback(
    async (nodeId: string) => {
      try {
        await replaceNodeLinks(mindmapId, nodeId, [])
        await refreshLinks()
      } catch (e) {
        setLinkError(e instanceof Error ? e.message : '解除挂接失败')
      }
    },
    [mindmapId, refreshLinks],
  )

  /** 快速记录提交后把新条目挂到当前选中节点；返回节点文本（无选中返回 null）。 */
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
      requestMode: trySwitch,
      addNode: addNodeShortcut,
      linkEntryToSelected,
    }),
    [trySwitch, addNodeShortcut, linkEntryToSelected],
  )

  // 视图状态上报（浅比较去重：仅当上报键变化时调用，避免 App setState → render → 再上报的循环）。
  const reportedStateRef = useRef('')
  useEffect(() => {
    const key = `${mode}|${content ? Object.keys(content.nodes).length : 0}|${dirty}|${saving}|${tapeEntryCount}|${sessionId ?? 'null'}`
    if (reportedStateRef.current === key) return
    reportedStateRef.current = key
    onViewState?.({
      mode,
      nodeCount: content ? Object.keys(content.nodes).length : 0,
      dirty,
      saving,
      entryCount: tapeEntryCount,
      sessionId,
    })
  }, [mode, content, dirty, saving, tapeEntryCount, sessionId, onViewState])

  /** 纸张带条目数上报（稳定回调，避免纸带 effect 抖动）。 */
  const handleTapeEntryCount = useCallback((n: number) => {
    setTapeEntryCount((prev) => (prev === n ? prev : n))
  }, [])

  /** 导出当前导图：先保存未落库修改（避免导出旧数据），再调后端生成产物并下载。 */
  const handleExport = async (type: MindmapExportType) => {
    if (!mindmap || exporting) return
    if (useMindmapStore.getState().dirty) {
      await useMindmapStore.getState().save()
    }
    if (useMindmapStore.getState().dirty) {
      setExportError('导图尚未保存成功，无法导出')
      return
    }
    setExporting(type)
    setExportError(null)
    try {
      const file = await exportMindmap(mindmap.id, type)
      if (type === 'PNG') {
        downloadBase64File(file.filename, file.content, file.contentType)
      } else {
        downloadTextFile(file.filename, file.content, file.contentType)
      }
    } catch (e) {
      setExportError(e instanceof Error ? e.message : '导出失败')
    } finally {
      setExporting(null)
    }
  }

  /** 画布条「整理布局」：画布模式回树状（自动整理）；树状模式等于重新适应视图。 */
  const tidyLayout = useCallback(() => {
    if (mode === 'canvas') trySwitch('tree')
    else fitToView()
  }, [mode, trySwitch, fitToView])

  // 快捷键（08 §4.3 / 03 §5，v1.2 P2 起读自定义 keymap）：Ctrl+N 加节点、Delete 删除、Ctrl+S 保存、Ctrl+Z 撤销、Ctrl+Shift+Z 重做、Ctrl+1/2 切换模式；Ctrl+Y 为重做别名（非可定制项，保留习惯）。
  const { matches } = useKeymap()
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')) return
      if (matches('save', e)) {
        e.preventDefault()
        void save()
      } else if (matches('undo', e)) {
        e.preventDefault()
        undo()
      } else if (matches('redo', e)) {
        e.preventDefault()
        redo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        // Ctrl+Y 重做别名（非 §5 可定制项，保留习惯）
        e.preventDefault()
        redo()
      } else if (matches('newNode', e)) {
        e.preventDefault()
        addNodeShortcut()
      } else if (matches('modeTree', e)) {
        e.preventDefault()
        trySwitch('tree')
      } else if (matches('modeCanvas', e)) {
        e.preventDefault()
        trySwitch('canvas')
      } else if (matches('deleteSelected', e)) {
        // 人工验收反馈修复：原逻辑只要有选中节点就接管 Delete，导致选中连线后按 Delete 无法断开连线。
        // 现仅在「有选中节点且未选中自由边」时接管；选中边时放行给 React Flow 删除链路。
        const hasEdgeSelected = edges.some((ed) => ed.selected)
        if (selectedIds.length > 0 && !hasEdgeSelected) {
          e.preventDefault()
          deleteSelected()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [matches, save, undo, redo, addNodeShortcut, deleteSelected, selectedIds, trySwitch, edges])

  const nodeCount = content ? Object.keys(content.nodes).length : 0
  // 检视栏展示「首个选中节点」；外观操作批量应用到全部选中（PRD B2.6 批量设色），与旧样式面板一致。
  const selectedNode = content && selectedIds.length > 0 ? (content.nodes[selectedIds[0]] ?? null) : null
  const selectedLinkCount = selectedNode ? (links[selectedNode.id]?.length ?? 0) : 0
  const toastText = error ?? exportError ?? linkError

  return (
    <div className="mm-editor canvas">
      {/* 40px 画布工具条（原型 .canvas-bar）：左 缩放（点击适应视图）/ 整理布局；
          右 已保存 / 导出 ▾（PNG·OPML·MD）/ ⋯（撤销·重做·适应视图·便签），菜单为白底细边框浮层。 */}
      <div className="canvas-bar">
        <button type="button" className="text-btn zoom" onClick={fitToView} title="适应视图">
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" className="text-btn" onClick={tidyLayout} title="整理布局（画布模式回到树状自动布局）">
          整理布局
        </button>
        <div className="right mm-toolbar-actions" ref={canvasMenuRef}>
          <button
            type="button"
            className="text-btn save-state"
            onClick={() => void save()}
            disabled={saving || !dirty}
            title="保存（Ctrl+S）"
          >
            {saving ? '保存中…' : dirty ? '未保存' : '已保存'}
          </button>
          <div className="canvas-menu-wrap">
            <button
              type="button"
              className="text-btn"
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              onClick={() => {
                setExportMenuOpen((v) => !v)
                setMoreMenuOpen(false)
              }}
            >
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
                  {exporting === 'PNG' ? '导出中…' : '导出 PNG'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={exporting != null}
                  onClick={() => {
                    setExportMenuOpen(false)
                    void handleExport('OPML')
                  }}
                >
                  {exporting === 'OPML' ? '导出中…' : '导出 OPML'}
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
                  {exporting === 'MD' ? '导出中…' : '导出 MD'}
                </button>
              </div>
            )}
          </div>
          <div className="canvas-menu-wrap">
            <button
              type="button"
              className="text-btn"
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              title="更多操作"
              onClick={() => {
                setMoreMenuOpen((v) => !v)
                setExportMenuOpen(false)
              }}
            >
              ⋯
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
                  撤销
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
                  重做
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false)
                    fitToView()
                  }}
                >
                  适应视图
                </button>
                {mode === 'canvas' && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false)
                      addSticky()
                    }}
                  >
                    ＋便签
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {toastText && content && (
        <div className="mm-toast" role="alert">
          <span>{toastText}</span>
          <button
            onClick={() => {
              clearError()
              setExportError(null)
              setLinkError(null)
            }}
            title="关闭"
          >
            ×
          </button>
        </div>
      )}

      {/* 画布 + 80px 纸张会话带（原型 .stage-wrap > .stage.mm-canvas + .tape） */}
      <div className="stage-wrap">
        {content == null ? (
          <div className={`mm-center${error != null ? ' error' : ''}`} role={error != null ? 'alert' : undefined}>
            {error ?? '加载中…'}
          </div>
        ) : (
          <div className="stage mm-canvas" ref={mmCanvasRef}>
            <ReactFlow<MindmapRFNode, Edge>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onSelectionChange={(p) => setSelectedIds(p.nodes.map((n) => n.id))}
              selectionOnDrag={mode === 'canvas'}
              panOnDrag={mode === 'canvas' ? [1, 2] : true}
              deleteKeyCode={['Backspace', 'Delete']}
              onPaneClick={(e) => {
                if (e.detail === 2) {
                  // 双击空白加节点（03 §4）：画布模式落在点击处。
                  if (mode === 'canvas' && rfRef.current) {
                    const p = rfRef.current.screenToFlowPosition({ x: e.clientX, y: e.clientY })
                    if (content) addChild(selectedIds[0] ?? content.rootNodeId, { x: Math.round(p.x), y: Math.round(p.y) })
                  } else {
                    addNodeShortcut()
                  }
                } else {
                  select(null)
                }
              }}
              onNodeDragStart={onNodeDragStart}
              onNodeDrag={onNodeDrag}
              onNodeDragStop={onNodeDragStop}
              onConnect={onConnect}
              onEdgesDelete={onEdgesDelete}
              onMove={(_, viewport) => {
                setZoom(viewport.zoom)
                setLinksPopover(null) // 画布平移/缩放时关闭挂接弹层（锚点随之失效）
              }}
              nodesConnectable={mode === 'canvas'}
              nodesFocusable={false}
              minZoom={FLOW_MIN_ZOOM}
              maxZoom={FLOW_MAX_ZOOM}
              proOptions={{ hideAttribution: true }}
              onInit={(inst) => {
                rfRef.current = inst
              }}
            >
              {/* 点阵背景（原型：var(--dot)，22px 间距） */}
              <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--dot)" />
              <NodeMeasureTrigger content={content} />
              <InitialFitController
                positions={positions}
                mindmapId={mindmapId}
                mode={mode}
                canvasRef={mmCanvasRef}
                onFitDone={handleInitialFitDone}
              />
            </ReactFlow>
          </div>
        )}

        <SessionTape
          sessionId={sessionId}
          links={links}
          selectedNodeId={selectedNode?.id ?? null}
          highlightEntryId={tapeFocusEntryId}
          recordSignal={recordSignal}
          onSelectNode={handleTapeSelectNode}
          onOpenEntry={onOpenEntry}
          onOpenSession={onOpenSession}
          onStartSession={onStartSession}
          onEntryCountChange={handleTapeEntryCount}
        />
      </div>

      {/* 画布→树三选一对话框（07 §5：忽略非树边 / 保持画布 / 仅重排树形部分） */}
      {dialogOpen && (
        <div className="mm-dialog-mask">
          <div className="mm-dialog" role="alertdialog" aria-label="非树连线处理">
            <p className="mm-dialog-title">切回树状模式</p>
            <p>存在非树连线（自由连线会形成环或多父），树状视图将忽略它们。如何处理？</p>
            <div className="mm-dialog-actions">
              <button
                onClick={() => {
                  ignoreFreeEdgesToTree()
                  setDialogOpen(false)
                }}
              >
                忽略非树边
              </button>
              <button onClick={() => setDialogOpen(false)}>保持画布</button>
              <button
                onClick={() => {
                  forceTreeMode()
                  setDialogOpen(false)
                }}
              >
                仅重排树形部分
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 联动（v1.1 P1）：节点挂接详情弹层 + 挂接管理对话框 */}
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

      {/* 右侧 300px 检视栏（App 渲染 <aside class="inspector">，此处 portal 填充内容） */}
      {inspectorSlot != null &&
        createPortal(
          <NodeInspector
            mindmapId={mindmapId}
            mindmapName={mindmap?.name ?? ''}
            mindmapUpdatedAt={mindmap?.updatedAt ?? null}
            node={selectedNode}
            selectedCount={selectedIds.length}
            linkCount={selectedLinkCount}
            linkVersion={linkVersion}
            repoPath={repoPath}
            onLocate={() => {
              if (selectedNode) locateNode(selectedNode.id)
            }}
            onUnlink={() => (selectedNode ? unlinkSelectedNode(selectedNode.id) : Promise.resolve())}
            onUpdateStyles={(patch) => updateStyles(selectedIds, patch)}
            onOpenEntry={handleInspectorEntry}
          />,
          inspectorSlot,
        )}

      {/* 保留旧验收脚本读取的状态栏文本（视觉隐藏；原型画布列无状态栏，节点/条目统计在 60px 工作区头） */}
      <div className="mm-statusbar">
        <span>{nodeCount} 节点</span>
        <span>{mode === 'tree' ? '树状模式' : '画布模式'}</span>
        <span>{Math.round(zoom * 100)}%</span>
      </div>
    </div>
  )
})

MindMapEditor.displayName = 'MindMapEditor'
