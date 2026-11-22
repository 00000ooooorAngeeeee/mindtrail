// 导图节点卡片（React Flow 自定义节点，界面原型 02 §「节点」严格实装）：
// 白卡片（var(--surface)）+ 1px var(--line) + 8px 圆角 + var(--shadow) + padding 12px 14px；
// 标题 14.5/600 单行省略；serif 斜体摘句 12 单行省略；底部首个标签 chip + 「N 条记录」。
// 根节点 accent-soft 底 + 3px accent 左边线；选中 accent 边框 + 3px accent-soft 外环。
// 保留既有数据能力：自定义颜色/形状/加粗/便签/折叠/连接手柄/双击编辑；选中浮动工具条已移除
// （编辑/挂接/删除移到右侧检视栏与既有快捷键），折叠按钮仅 hover 可见，挂接徽标改为底部记录数文本按钮
// （点击仍打开既有 NodeLinksPopover）。
import { useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { useMindmapStore } from '../../store/useMindmapStore'
import type { MindmapNodeStyle } from './content'
import { nodeColor } from './nodeStyle'
import { firstTag, nodeExcerpt, recordCountLabel } from './nodeCard'
import './mindmap.css'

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
  /** 画布模式：渲染连接手柄。 */
  connectable?: boolean
  /** 画布模式：节点当前坐标（保留字段；工具栏「加子节点」已随浮动工具条移除，数据能力不丢）。 */
  position?: { x: number; y: number }
  /** 拖拽悬停时的候选落点（拖拽改层级高亮，03 §4）。 */
  hover?: boolean
  /** 搜索跳转定位高亮（PRD D2：静态 accent-soft 高亮 2s，无动画）。 */
  flash?: boolean
  /** 联动（v1.1 P1）：导图 id（保留字段，详情弹层数据源定位）。 */
  mindmapId?: number
  /** 联动：该节点挂接的条目数（node_entry 挂接数，卡片底部「N 条记录」）。 */
  linkCount?: number
  /** 联动：点「N 条记录」→ 编辑器弹出挂接详情弹层（既有 NodeLinksPopover）。 */
  onShowNodeLinks?: (nodeId: string) => void
  /** 联动：挂接管理入口（保留字段，弹层内「管理挂接」接手）。 */
  onManageLinks?: (nodeId: string) => void
}

export type MindmapRFNode = Node<MindmapNodeData, 'mindmap'>

export function MindmapNode({ id, data, selected }: NodeProps<MindmapRFNode>) {
  const updateText = useMindmapStore((s) => s.updateText)
  const toggleCollapse = useMindmapStore((s) => s.toggleCollapse)

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(data.text)

  const startEdit = () => {
    setDraft(data.text)
    setEditing(true)
  }

  const commit = () => {
    setEditing(false)
    if (draft.trim() !== data.text) updateText(id, draft.trim())
  }

  const cancel = () => setEditing(false)

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      commit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancel()
    }
  }

  const color = nodeColor(data.style.color)
  // 默认色走主题 token（白卡片/暗色 surface + line），自定义色板走既有数据色（浅底深字便签效果）。
  const customColor = color.id !== 'default'
  const excerpt = nodeExcerpt(data.note)
  const tag = firstTag(data.tags)
  const linkCount = data.linkCount ?? 0
  const showFoot = !(data.sticky && data.text.trim() === '' && !excerpt) || linkCount > 0 || tag != null

  const classes = [
    'mm-node',
    selected ? 'selected' : '',
    data.isRoot ? 'root' : '',
    data.hover ? 'drop-target' : '',
    data.sticky ? 'sticky' : '',
    data.flash ? 'flash' : '',
    `shape-${data.style.shape}`,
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
    >
      {data.connectable && (
        <>
          <Handle type="target" position={Position.Left} className="mm-handle" isConnectableStart={false} />
          <Handle type="source" position={Position.Right} className="mm-handle" isConnectableEnd={false} />
        </>
      )}

      {/* 折叠按钮仅 hover 可见（选中浮动工具条已移除，操作统一走右侧检视栏/快捷键） */}
      {data.hasChildren && !data.connectable && (
        <button className="mm-collapse" title={data.collapsed ? '展开' : '折叠'} onClick={() => toggleCollapse(id)}>
          {data.collapsed ? '▸' : '▾'}
        </button>
      )}

      {/*
        编辑态下内容区加 XYFlow 交互排除类 nodrag/nopan：节点拖拽（d3-drag）与画布平移（d3-zoom）
        的 mousedown 处理器会 preventDefault + stopImmediatePropagation，劫持 textarea 的聚焦与
        文本拖选（人工验收反馈：编辑时无法框选文本、新建节点无法输入）。排除后 mousedown 正常冒泡，
        编辑框回归标准输入行为。
      */}
      <div className={`mm-node-body${editing ? ' nodrag nopan' : ''}`}>
        {editing ? (
          <textarea
            className="mm-node-input"
            value={draft}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={onKeyDown}
            rows={1}
          />
        ) : (
          <>
            {data.text.trim() !== '' && <h3 className="node-title mm-node-text">{data.text}</h3>}
            {excerpt !== '' && <p className="node-note">{excerpt}</p>}
            {showFoot && (
              <div className="node-foot">
                {tag != null ? <span className="ntag">{tag}</span> : <span className="ntag-spacer" />}
                {linkCount > 0 ? (
                  <button
                    type="button"
                    className="nlink"
                    title={`挂接了 ${linkCount} 条记录`}
                    onClick={(e) => {
                      e.stopPropagation() // 不触发节点选中/拖拽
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

      {data.collapsed && data.hasChildren && !data.connectable && <span className="mm-node-badge">{data.childCount}</span>}
    </div>
  )
}
