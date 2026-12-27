// 导图节点卡片（统一弹性画布）：
// - 常驻左右 <Handle>（左侧 target、右侧 source「+」微锚点：单击建子 / 拖动连蓝色虚线自由边）；
// - 非根节点左缘专属「结构/合并手柄」（6点图标，悬停/选中显现）：拖到他处调层级/顺序，按住 Ctrl 拖入合并；
// - 右缘已折叠时常驻橄榄绿子节点计数胶囊（点击展开），展开时悬停/选中显现折叠按钮；
// - HTML5 Drag & Drop：支持从底部 80px 会话纸带拖拽记录卡片直接松手挂接到本节点。
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { useMindmapStore } from '../../store/useMindmapStore'
import { ENTRY_DRAG_MIME } from '../session/SessionTape'
import { IconChevronDown, IconGitCommit, IconGrip } from '../../components/Icons'
import type { MindmapNodeCommit, MindmapNodeStyle } from './content'
import type { NodeTypeBadge } from '../../api/types'
import { summarizeNodeMarkers } from './nodeMarkers'
import { nodeColor } from './nodeStyle'
import { nodeExcerpt, recordCountLabel } from './nodeCard'
import './mindmap.css'

export type NodeDropIntentView = 'reparent' | 'reorder-before' | 'reorder-after' | 'merge'

export type MindmapNodeData = {
  text: string
  style: MindmapNodeStyle
  isRoot: boolean
  hasChildren: boolean
  childCount: number
  collapsed: boolean
  /** 节点摘句（content_json node.note，卡片 serif 斜体单行）。 */
  note?: string
  /** 节点标签（content_json node.tags，卡片底部首个标签 chip）。 */
  tags?: string[]
  /** 自由便签（无文本纯形状，PRD B2.5）。 */
  sticky?: boolean
  /** AI 自动生长的萌芽草稿态（虚线边框 + 待确认角标）。 */
  draft?: boolean
  /** 轻提交标记（画布纯图标+已提交）。 */
  commit?: MindmapNodeCommit | null
  /** 左侧结构/合并手柄拖动时的落点视觉状态。 */
  dropIntent?: NodeDropIntentView | null
  /** 正在被左侧结构手柄拖动作为源节点（微淡提示）。 */
  structureDragging?: boolean
  /** 搜索跳转定位高亮（PRD D2：静态 accent-soft 高亮 2s，无动画）。 */
  flash?: boolean
  /** 联动（v1.1 P1）：导图 id。 */
  mindmapId?: number
  /** 联动：该节点挂接的条目数（node_entry 挂接数，卡片底部「N 条记录」）。 */
  linkCount?: number
  /** 联动：该节点挂接的条目类型汇总（无需点进节点即可见踩坑/拍板/进展/待办微标）。 */
  linkBadges?: NodeTypeBadge[]
  /** 联动：点「N 条记录」或类型微标 → 编辑器弹出挂接详情弹层。 */
  onShowNodeLinks?: (nodeId: string) => void
  /** 联动：挂接管理入口。 */
  onManageLinks?: (nodeId: string) => void
  /** 纸带拖拽松手挂接条目到当前节点。 */
  onDropEntry?: (nodeId: string, entryId: number) => void
  /** 开始左侧结构/合并手柄拖动会话。 */
  onStartStructureDrag?: (nodeId: string, e: ReactPointerEvent<HTMLButtonElement>) => void
  /** 点击角标确认保留 AI 草稿新枝。 */
  onConfirmDraft?: (nodeId: string) => void
}

export type MindmapRFNode = Node<MindmapNodeData, 'mindmap'>

export function MindmapNode({ id, data, selected }: NodeProps<MindmapRFNode>) {
  const updateText = useMindmapStore((s) => s.updateText)
  const addChild = useMindmapStore((s) => s.addChild)
  const toggleCollapse = useMindmapStore((s) => s.toggleCollapse)
  const editingNodeId = useMindmapStore((s) => s.editingNodeId)
  const startEditingNode = useMindmapStore((s) => s.startEditingNode)

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(data.text)
  const [dropActive, setDropActive] = useState(false)
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (editingNodeId === id) {
      setDraft(data.text)
      setEditing(true)
    }
  }, [editingNodeId, id, data.text])

  const startEdit = () => {
    setDraft(data.text)
    setEditing(true)
    startEditingNode(id)
  }

  const commit = () => {
    setEditing(false)
    if (useMindmapStore.getState().editingNodeId === id) startEditingNode(null)
    if (draft.trim() !== data.text) updateText(id, draft.trim())
  }

  const cancel = () => {
    setEditing(false)
    if (useMindmapStore.getState().editingNodeId === id) startEditingNode(null)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      commit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancel()
    }
  }

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes(ENTRY_DRAG_MIME)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'link'
    if (!dropActive) setDropActive(true)
  }

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) return
    setDropActive(false)
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes(ENTRY_DRAG_MIME)) return
    e.preventDefault()
    e.stopPropagation()
    setDropActive(false)
    const raw = e.dataTransfer.getData(ENTRY_DRAG_MIME)
    const entryId = Number(raw)
    if (Number.isFinite(entryId) && entryId > 0) {
      data.onDropEntry?.(id, entryId)
    }
  }

  const color = nodeColor(data.style.color)
  const customColor = color.id !== 'default'
  const excerpt = nodeExcerpt(data.note)
  const linkCount = data.linkCount ?? 0
  const markerSummary = summarizeNodeMarkers(data.linkBadges, 3)
  const hasMarkers = markerSummary.visible.length > 0
  const hasCommit = Boolean(data.commit?.message?.trim())
  const showFoot = !(data.sticky && data.text.trim() === '' && !excerpt) || linkCount > 0 || hasMarkers || hasCommit

  const classes = [
    'mm-node',
    selected ? 'selected' : '',
    data.isRoot ? 'root' : '',
    dropActive ? 'drop-target' : '',
    data.dropIntent ? `intent-${data.dropIntent}` : '',
    data.structureDragging ? 'structure-dragging' : '',
    data.sticky ? 'sticky' : '',
    data.draft ? 'draft' : '',
    data.flash ? 'flash' : '',
    data.style.bold ? 'bold' : '',
    customColor ? 'custom-color' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={classes}
      style={customColor ? ({ '--node-bg': color.bg, '--node-border': color.border } as CSSProperties) : undefined}
      onDoubleClick={(e) => {
        e.stopPropagation()
        startEdit()
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* 常驻左右 Handle（绝不卸载以保证 handleBounds 稳定测量） */}
      <Handle
        type="target"
        position={Position.Left}
        className="mm-handle mm-handle-target"
        isConnectable={true}
        isConnectableStart={false}
      />
      <Handle
        type="source"
        position={Position.Right}
        className="mm-handle mm-handle-source"
        isConnectable={true}
        isConnectableEnd={false}
        title="单击新建子节点 / 按住拖出自由连线"
        onPointerDown={(e) => {
          pointerDownPos.current = { x: e.clientX, y: e.clientY }
        }}
        onClick={(e) => {
          const start = pointerDownPos.current
          pointerDownPos.current = null
          if (!start) return
          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) {
            e.stopPropagation()
            addChild(id)
          }
        }}
      />

      {/* 左缘专属结构/合并手柄（非根节点，悬停/选中显现） */}
      {!data.isRoot && !editing && (
        <button
          type="button"
          className="mm-structure-grip nodrag nopan"
          title="拖动调整层级/顺序 · 按住 Ctrl 拖入合并节点"
          aria-label="拖动调整层级或合并节点"
          onPointerDown={(e) => {
            e.stopPropagation()
            e.preventDefault()
            data.onStartStructureDrag?.(id, e)
          }}
        >
          <IconGrip size={11} />
        </button>
      )}

      {/* 右缘折叠徽标 / 折叠按钮（放在右缘 source + 手柄右侧，互不遮挡） */}
      {data.collapsed && data.hasChildren && (
        <button
          type="button"
          className="mm-node-badge nodrag nopan"
          title={`展开 ${data.childCount} 个子节点`}
          onClick={(e) => {
            e.stopPropagation()
            toggleCollapse(id)
          }}
        >
          {data.childCount}
        </button>
      )}

      {!data.collapsed && data.hasChildren && !editing && (
        <button
          type="button"
          className="mm-anchor-btn mm-collapse-btn nodrag nopan"
          title="折叠子节点"
          aria-label="折叠子节点"
          onClick={(e) => {
            e.stopPropagation()
            toggleCollapse(id)
          }}
        >
          <IconChevronDown size={11} />
        </button>
      )}

      {/* 结构拖动落点提示线与角标 */}
      {data.dropIntent === 'reorder-before' && (
        <div className="mm-drop-line top" aria-hidden="true">
          <span className="mm-drop-pill">移至此上方</span>
        </div>
      )}
      {data.dropIntent === 'reorder-after' && (
        <div className="mm-drop-line bottom" aria-hidden="true">
          <span className="mm-drop-pill">移至此下方</span>
        </div>
      )}
      {data.dropIntent === 'reparent' && (
        <div className="mm-drop-tag reparent" aria-hidden="true">
          挂为子节点
        </div>
      )}
      {data.dropIntent === 'merge' && (
        <div className="mm-drop-tag merge" aria-hidden="true">
          合并到此节点
        </div>
      )}

      {/* AI 自动长出的萌芽新枝角标（无动画，点击即转正） */}
      {data.draft && !editing && (
        <button
          type="button"
          className="mm-draft-badge nodrag nopan"
          title="AI 自动新增的分支，点击确认保留"
          onClick={(e) => {
            e.stopPropagation()
            data.onConfirmDraft?.(id)
          }}
        >
          AI 新枝 ✓
        </button>
      )}

      <div className={`mm-node-body${editing ? ' nodrag nopan' : ''}`}>
        {editing ? (
          <textarea
            className="mm-node-input"
            value={draft}
            placeholder="输入节点标题…"
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={onKeyDown}
            rows={1}
          />
        ) : (
          <>
            {data.text.trim() !== '' ? (
              <h3 className="node-title mm-node-text">{data.text}</h3>
            ) : data.sticky ? null : (
              <h3 className="node-title mm-node-text mm-node-placeholder">未命名节点</h3>
            )}
            {excerpt !== '' && <p className="node-note">{excerpt}</p>}
            {hasMarkers && (
              <div className="mm-node-markers">
                {markerSummary.visible.map((m) => (
                  <button
                    key={m.type}
                    type="button"
                    className="mm-marker"
                    style={
                      {
                        '--marker-color': `var(--type-${m.type})`,
                      } as CSSProperties
                    }
                    title={`${m.label} ${m.count} 条记录，点击查看详情`}
                    onClick={(e) => {
                      e.stopPropagation()
                      data.onShowNodeLinks?.(id)
                    }}
                  >
                    <i className="mm-marker-dot" aria-hidden="true" />
                    <span>{m.label}</span>
                    {m.count > 1 && <span className="mm-marker-count">×{m.count}</span>}
                  </button>
                ))}
                {markerSummary.overflowCount > 0 && (
                  <span className="mm-marker-more" title={`还有 ${markerSummary.overflowCount} 类记录`}>
                    +{markerSummary.overflowCount}
                  </span>
                )}
              </div>
            )}
            {showFoot && (
              <div className="node-foot">
                {hasCommit ? (
                  <span
                    className="mm-commit-tag"
                    title={data.commit?.time ? `${data.commit.message}\n${data.commit.time}` : data.commit?.message}
                  >
                    <IconGitCommit size={11} />
                    <span>已提交</span>
                  </span>
                ) : (
                  <span className="ntag-spacer" />
                )}
                {linkCount > 0 ? (
                  <button
                    type="button"
                    className="nlink"
                    title={`挂接了 ${linkCount} 条记录`}
                    onClick={(e) => {
                      e.stopPropagation()
                      data.onShowNodeLinks?.(id)
                    }}
                  >
                    {recordCountLabel(linkCount)}
                  </button>
                ) : (
                  <span className="nlink">{recordCountLabel(0)}</span>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
