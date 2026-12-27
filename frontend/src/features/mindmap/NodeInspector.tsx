// 节点详情检视栏（300px 右侧列，界面原型 02 §「检视栏」+ 方案A「即点即改工作台」）：
// - 静态外观保持原型 02 字号/间距/细边框，点击即可就地编辑标题与斜体摘句 note；
// - 「关联记录」旁提供「＋ 关联」内联勾选本次会话条目（也保留「跨会话搜索…」入口打开既有弹窗）；
// - 已关联记录行悬停显现「×」可单条解除挂接；
// - 底部操作栏：在地图中定位 / 样式（小浮层）/ ＋子节点 / 删除（根节点禁用）。
import { useEffect, useRef, useState } from 'react'
import { getNodeLinks } from '../../api/linkage'
import { getSession } from '../../api/sessions'
import { ENTRY_TYPE_LABELS, type Entry, type LinkedEntry } from '../../api/types'
import { QuickRecordBar, type QuickRecordInput, type QuickRecordResult } from '../../components/QuickRecordBar'
import {
  IconCheck,
  IconClose,
  IconCrosshair,
  IconGitCommit,
  IconLink,
  IconPalette,
  IconPlus,
  IconTrash,
} from '../../components/Icons'
import type { MindmapNode, MindmapNodeStyle } from './content'
import { NODE_COLORS } from './nodeStyle'
import { formatUpdatedAt, nodeDisplayText } from './nodeCard'
import { previewLine } from '../linkage/linkage'
import { parseBackendTime } from '../sidebar/commitTime'
import { formatDate, formatFullDateTime, formatTime } from '../session/time'
import './inspector.css'

function formatCommitDisplayTime(raw: string): string {
  const d = parseBackendTime(raw)
  if (!d) return raw
  const pad = (n: number) => String(n).padStart(2, '0')
  const now = new Date()
  const md = `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}-${md}`
}

export interface NodeInspectorProps {
  mindmapId: number
  mindmapName: string
  mindmapUpdatedAt?: string | null
  /** 当前选中节点（多选时为第一个）；null = 无选中 → 空态。 */
  node: MindmapNode | null
  /** 是否为根节点（根节点不可删除）。 */
  isRoot?: boolean
  /** 选中节点数（>1 时外观区标注「应用于 N 个节点」）。 */
  selectedCount: number
  /** 该节点挂接条目数（meta「引用记录」与「关联记录」计数）。 */
  linkCount: number
  /** 挂接关系版本号：编辑器解除/重挂后自增，触发本组件重新拉取条目详情。 */
  linkVersion?: number
  /** 当前会话 id（内联「＋ 关联」勾选列表数据源）。 */
  sessionId?: number | null
  /** 「在地图中定位」：编辑器选中并居中该节点。 */
  onLocate: () => void
  /** 清除节点上的「已提交」标记。 */
  onClearCommit?: () => void
  /** 外观（形状/颜色/加粗）应用到当前选中集。 */
  onUpdateStyles: (patch: Partial<MindmapNodeStyle>) => void
  /** 即点即改标题。 */
  onUpdateText?: (text: string) => void
  /** 即点即改斜体摘句。 */
  onUpdateNote?: (note: string) => void
  /** 为当前节点添加子节点并自动进入打字态。 */
  onAddChild?: () => void
  /** 删除当前节点（根节点禁用；走撤销栈 + 底部状态栏撤销）。 */
  onDeleteNode?: () => void
  /** 「解除挂接」：兼容旧调用，清空当前节点全部挂接。 */
  onUnlink?: () => void | Promise<void>
  /** 内联勾选/取消单条记录挂接。 */
  onToggleEntryLink?: (entryId: number, linked: boolean) => void | Promise<void>
  /** 打开跨会话挂接搜索对话框（既有 NodeEntryLinkDialog）。 */
  onManageLinksDialog?: () => void
  /** 关联记录行点击：编辑器在纸张带高亮并按会话跳转。 */
  onOpenEntry: (entry: LinkedEntry) => void
  /** 导图指挥板（无选中态）数据与操作 */
  totalNodes?: number
  totalEntries?: number
  draftNodes?: { id: string; text: string }[]
  onSelectDraftNode?: (nodeId: string) => void
  onConfirmAllDrafts?: () => void
  onAddRootNode?: () => void
  /** 右侧检视栏底部内嵌快速记录 */
  onQuickRecord?: (input: QuickRecordInput) => Promise<QuickRecordResult>
  quickRecordDisabledReason?: string | null
  quickRecordInputRef?: React.RefObject<HTMLInputElement>
}

export function NodeInspector({
  mindmapId,
  mindmapName,
  mindmapUpdatedAt = null,
  node,
  isRoot = false,
  selectedCount,
  linkCount,
  linkVersion = 0,
  sessionId = null,
  onLocate,
  onClearCommit,
  onUpdateStyles,
  onUpdateText,
  onUpdateNote,
  onAddChild,
  onDeleteNode,
  onToggleEntryLink,
  onManageLinksDialog,
  onOpenEntry,
  totalNodes = 0,
  totalEntries = 0,
  draftNodes = [],
  onSelectDraftNode,
  onConfirmAllDrafts,
  onAddRootNode,
  onQuickRecord,
  quickRecordDisabledReason = null,
  quickRecordInputRef,
}: NodeInspectorProps) {
  const nodeId = node?.id ?? null
  const [entries, setEntries] = useState<LinkedEntry[] | null>(null)

  // 即点即改状态
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [editingNote, setEditingNote] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')

  // 内联关联记录勾选列表
  const [linkPickerOpen, setLinkPickerOpen] = useState(false)
  const [sessionEntries, setSessionEntries] = useState<Entry[] | null>(null)

  // 样式小浮层
  const [styleOpen, setStyleOpen] = useState(false)
  const styleWrapRef = useRef<HTMLDivElement | null>(null)

  // 切换节点时收起全部临时编辑态与浮层
  useEffect(() => {
    setStyleOpen(false)
    setEditingTitle(false)
    setEditingNote(false)
    setLinkPickerOpen(false)
  }, [nodeId])

  // 样式浮层：点击外部 / Esc 关闭
  useEffect(() => {
    if (!styleOpen) return
    const onDown = (e: MouseEvent) => {
      if (!styleWrapRef.current?.contains(e.target as Node)) setStyleOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStyleOpen(false)
    }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [styleOpen])

  // 挂接条目详情（切换节点 / 挂接变更后刷新）
  useEffect(() => {
    if (nodeId == null) {
      setEntries(null)
      return
    }
    let cancelled = false
    setEntries(null)
    getNodeLinks(mindmapId, nodeId)
      .then((list) => {
        if (!cancelled) setEntries(list)
      })
      .catch(() => {
        if (!cancelled) setEntries([])
      })
    return () => {
      cancelled = true
    }
  }, [mindmapId, nodeId, linkVersion])

  // 内联关联勾选列表打开时拉取当前会话条目
  useEffect(() => {
    if (!linkPickerOpen || sessionId == null) return
    let cancelled = false
    setSessionEntries(null)
    getSession(sessionId, 1, 50, 'desc')
      .then((s) => {
        if (!cancelled) setSessionEntries(s.entries ?? [])
      })
      .catch(() => {
        if (!cancelled) setSessionEntries([])
      })
    return () => {
      cancelled = true
    }
  }, [linkPickerOpen, sessionId, linkVersion])

  if (!node) {
    return (
      <div className="insp-panel">
        <div className="insp-head">
          <span>导图概览</span>
          <span className="insp-live-dot" title="实时同步已开启">
            <i aria-hidden="true" />
            实时
          </span>
        </div>
        <div className="insp-body">
          <div className="insp-stat-grid">
            <div className="insp-stat-card">
              <b>{totalNodes}</b>
              <span>节点</span>
            </div>
            <div className="insp-stat-card">
              <b>{totalEntries}</b>
              <span>记录</span>
            </div>
            <div className="insp-stat-card">
              <b>{draftNodes.length}</b>
              <span>待确认</span>
            </div>
          </div>

          {draftNodes.length > 0 && (
            <section className="insp-draft-sec">
              <div className="sec-row">
                <span>待确认 AI 新枝</span>
                {onConfirmAllDrafts && (
                  <button type="button" className="insp-inline-btn" onClick={onConfirmAllDrafts}>
                    <IconCheck size={12} />
                    <span>全部确认</span>
                  </button>
                )}
              </div>
              <ul className="insp-draft-list">
                {draftNodes.map((dn) => (
                  <li key={dn.id}>
                    <button
                      type="button"
                      className="insp-draft-item"
                      onClick={() => onSelectDraftNode?.(dn.id)}
                    >
                      <span className="insp-draft-dot" aria-hidden="true" />
                      <span>{nodeDisplayText(dn.text, '未命名新枝')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {onAddRootNode && (
            <button type="button" className="insp-primary-action" onClick={onAddRootNode}>
              <IconPlus size={13} />
              <span>新建节点</span>
            </button>
          )}

          <p className="insp-guide-hint">
            拖动左缘 6 点手柄调整层级或顺序，按住 Ctrl 拖入目标节点执行无损合并；Shift 拖动本体可移动整棵子树。
          </p>
        </div>

        {onQuickRecord && (
          <div className="insp-composer">
            <QuickRecordBar
              variant="inspector"
              targetLabel={null}
              inputRef={quickRecordInputRef}
              disabledReason={quickRecordDisabledReason}
              onSubmit={onQuickRecord}
            />
          </div>
        )}
      </div>
    )
  }

  const note = node.note ?? ''
  const linkedIdSet = new Set((entries ?? []).map((e) => e.entryId))

  const commitTitle = () => {
    setEditingTitle(false)
    const next = titleDraft.trim()
    if (next !== node.text) onUpdateText?.(next)
  }

  const commitNote = () => {
    setEditingNote(false)
    if (noteDraft !== note) onUpdateNote?.(noteDraft)
  }

  return (
    <div className="insp-panel">
      <div className="insp-head">
        <span>节点详情</span>
      </div>
      <div className="insp-body">
        {/* 标题即点即改 */}
        {editingTitle ? (
          <input
            className="insp-title-input"
            value={titleDraft}
            autoFocus
            aria-label="编辑节点标题"
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitTitle()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                setEditingTitle(false)
              }
            }}
          />
        ) : (
          <h2
            className="insp-title insp-editable"
            title="点击编辑标题"
            onClick={() => {
              if (!onUpdateText) return
              setTitleDraft(node.text)
              setEditingTitle(true)
            }}
          >
            {nodeDisplayText(node.text, '未命名节点')}
          </h2>
        )}

        <div className="insp-submeta" title={mindmapName || undefined}>
          <span>{formatUpdatedAt(mindmapUpdatedAt) || '刚刚更新'}</span>
          <span aria-hidden="true">·</span>
          <span>{linkCount} 条记录</span>
        </div>

        {/* 斜体摘句即点即改 */}
        {editingNote ? (
          <textarea
            className="note-input"
            value={noteDraft}
            autoFocus
            rows={3}
            placeholder="写一句摘句或核心思路…"
            aria-label="编辑节点摘句"
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={commitNote}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                setEditingNote(false)
              } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault()
                commitNote()
              }
            }}
          />
        ) : (
          <p
            className={`note insp-editable${note.trim() === '' ? ' is-placeholder' : ''}`}
            title="点击编辑摘句"
            onClick={() => {
              if (!onUpdateNote) return
              setNoteDraft(note)
              setEditingNote(true)
            }}
          >
            {note.trim() !== '' ? note : '点击补充一句摘句或核心思路…'}
          </p>
        )}

        {node.commit && node.commit.message.trim() !== '' && (
          <div className="commit">
            <div className="commit-head">
              <span className="commit-badge-label">
                <IconGitCommit size={12} />
                <span>已提交</span>
              </span>
              <span className="commit-head-right">
                {node.commit.time && (
                  <time className="commit-time" dateTime={node.commit.time} title={node.commit.time}>
                    {formatCommitDisplayTime(node.commit.time)}
                  </time>
                )}
                {onClearCommit && (
                  <button
                    type="button"
                    className="commit-clear"
                    title="清除提交标记"
                    aria-label="清除提交标记"
                    onClick={onClearCommit}
                  >
                    <IconClose size={11} />
                  </button>
                )}
              </span>
            </div>
            <p className="commit-message">{node.commit.message}</p>
          </div>
        )}

        {/* 关联记录 + 内联勾选 */}
        <div className="sec-row">
          <span>关联记录</span>
          <span className="sec-row-right">
            {onToggleEntryLink && (
              <button
                type="button"
                className="insp-inline-btn"
                onClick={() => setLinkPickerOpen((v) => !v)}
              >
                {linkPickerOpen ? (
                  <>
                    <IconCheck size={12} />
                    <span>完成</span>
                  </>
                ) : (
                  <>
                    <IconLink size={12} />
                    <span>关联</span>
                  </>
                )}
              </button>
            )}
            <span className="count">{linkCount}</span>
          </span>
        </div>

        {linkPickerOpen && (
          <div className="insp-link-picker" role="group" aria-label="快速关联当前会话记录">
            {sessionId == null ? (
              <div className="insp-muted">当前工作区尚无会话</div>
            ) : sessionEntries === null ? (
              <div className="insp-muted">加载会话记录…</div>
            ) : sessionEntries.length === 0 ? (
              <div className="insp-muted">当前会话暂无记录</div>
            ) : (
              <ul className="insp-link-list">
                {sessionEntries.map((se) => {
                  const checked = linkedIdSet.has(se.id)
                  return (
                    <li key={se.id}>
                      <label className={`insp-link-opt${checked ? ' checked' : ''}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => void onToggleEntryLink?.(se.id, !checked)}
                        />
                        <span className="insp-link-opt-meta">#{se.seq} {ENTRY_TYPE_LABELS[se.type]}</span>
                        <span className="insp-link-opt-text">{previewLine(se.contentMd, 36) || `#${se.seq}`}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
            {onManageLinksDialog && (
              <button
                type="button"
                className="insp-more-link"
                onClick={() => {
                  setLinkPickerOpen(false)
                  onManageLinksDialog()
                }}
              >
                更多跨会话搜索…
              </button>
            )}
          </div>
        )}

        {entries === null ? (
          <div className="insp-muted">加载中…</div>
        ) : entries.length === 0 ? (
          <div className="insp-muted">暂无关联记录</div>
        ) : (
          entries.map((entry) => (
            <div key={entry.entryId} className="entry-row-wrap">
              <button
                type="button"
                className="entry-row"
                title={`${entry.sessionTitle} #${entry.seq}${entry.createdAt ? ` · ${formatFullDateTime(entry.createdAt)}` : ''}`}
                onClick={() => onOpenEntry(entry)}
              >
                <span className="entry-time">
                  <span className="entry-time-date">{formatDate(entry.createdAt)}</span>
                  <span>{formatTime(entry.createdAt)}</span>
                </span>
                <span>
                  <span className="entry-text">{previewLine(entry.contentPreview, 80) || `#${entry.seq}`}</span>
                  <span className="entry-type">{ENTRY_TYPE_LABELS[entry.type]}</span>
                </span>
              </button>
              {onToggleEntryLink && (
                <button
                  type="button"
                  className="entry-unlink"
                  title="解除此条挂接"
                  aria-label="解除此条挂接"
                  onClick={() => void onToggleEntryLink(entry.entryId, false)}
                >
                  <IconClose size={12} />
                </button>
              )}
            </div>
          ))
        )}

        <div className="insp-foot">
          <button
            type="button"
            className="insp-icon-btn"
            title="在地图中定位"
            aria-label="在地图中定位"
            onClick={onLocate}
          >
            <IconCrosshair size={15} />
          </button>
          <div className="insp-style-wrap" ref={styleWrapRef}>
            <button
              type="button"
              className={`insp-icon-btn${styleOpen ? ' active' : ''}`}
              title="样式"
              aria-label="样式"
              aria-haspopup="dialog"
              aria-expanded={styleOpen}
              onClick={() => setStyleOpen((v) => !v)}
            >
              <IconPalette size={15} />
            </button>
            {styleOpen && (
              <div className="insp-style-pop mm-style-panel" role="group" aria-label="节点外观">
                {selectedCount > 1 && <div className="insp-style-note">应用于 {selectedCount} 个节点</div>}
                <div className="mm-style-group">
                  <span className="mm-style-label">颜色</span>
                  {NODE_COLORS.map((color) => (
                    <button
                      key={color.id}
                      type="button"
                      className={`mm-color-swatch${node.style.color === color.id ? ' active' : ''}`}
                      title={color.label}
                      style={{ background: color.bg, borderColor: color.border }}
                      onClick={() => onUpdateStyles({ color: color.id })}
                    />
                  ))}
                </div>
                <div className="mm-style-group">
                  <span className="mm-style-label">字重</span>
                  <button
                    type="button"
                    className={`mm-bold-btn${node.style.bold ? ' active' : ''}`}
                    title="加粗"
                    onClick={() => onUpdateStyles({ bold: !node.style.bold })}
                  >
                    <strong>B</strong>
                  </button>
                </div>
              </div>
            )}
          </div>
          {onAddChild && (
            <button
              type="button"
              className="insp-icon-btn"
              title="新建子节点"
              aria-label="新建子节点"
              onClick={onAddChild}
            >
              <IconPlus size={15} />
            </button>
          )}
          {onDeleteNode && (
            <button
              type="button"
              className="insp-icon-btn danger"
              onClick={onDeleteNode}
              disabled={isRoot}
              title={isRoot ? '根节点不可删除' : '删除节点'}
              aria-label="删除节点"
            >
              <IconTrash size={15} />
            </button>
          )}
        </div>
      </div>

      {onQuickRecord && (
        <div className="insp-composer">
          <QuickRecordBar
            variant="inspector"
            targetLabel={nodeDisplayText(node.text, '未命名节点')}
            inputRef={quickRecordInputRef}
            disabledReason={quickRecordDisabledReason}
            onSubmit={onQuickRecord}
          />
        </div>
      )}
    </div>
  )
}
