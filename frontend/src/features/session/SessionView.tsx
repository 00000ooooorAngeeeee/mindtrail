import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { addEntry, deleteEntry, updateEntry } from '../../api/entries'
import { getSessionLinks } from '../../api/linkage'
import { exportSessionMarkdown, getSession } from '../../api/sessions'
import { IconBookmark, IconDownload } from '../../components/Icons'
import {
  ENTRY_TYPE_ICONS,
  ENTRY_TYPE_LABELS,
  type Entry,
  type EntryType,
  type NodeRef,
  type Session,
} from '../../api/types'
import { PRIMARY_ENTRY_TYPES, SHORT_TYPE_LABELS } from '../mindmap/nodeMarkers'
import { EntryCard } from './EntryCard'
import { EntryNodeLinkDialog } from '../linkage/EntryNodeLinkDialog'
import { useInfiniteScroll } from './useInfiniteScroll'
import { formatDate, formatFullDate, formatFullDateTime, formatTime } from './time'
import { downloadTextFile, sanitizeFileName } from '../../utils/download'
import '../linkage/linkage.css'
import './session.css'

export const PAGE_SIZE = 50

/**
 * 会话详情页（时间线，07 §6 任务二/三/四 + M4 任务一搜索跳转 + 界面原型 02 工作台语言）：
 * - 页内不再渲染返回按钮/大标题（60px 工作区头由 App 统一渲染），顶部为 40px 页内工具条：
 *   状态徽标 + 时间跨度/条目数 + 仓库 + 标签过滤 + 导出 Markdown/JSON + 结束会话；
 * - 垂直时间线（memo 化条目卡片：Markdown 渲染 + 类型着色 + 图标 + 时间戳列，无限滚动每页 50）；
 * - 条目编辑/插入（含补记时间）/删除；commit 徽标点击打开详情弹层（PRD C3.5，含解绑）；
 * - Git：5s 轮询新提交感知 + 未绑定缓冲 + 建议卡片（同会话最多 3 次提醒）+ Git 时间线面板（绑定/解绑）；
 * - 搜索跳转（PRD D2）：initialPage 定位条目所在页，initialHighlightEntryId 命中后滚动并静态高亮 2s。
 * 快速记录已上移到全局 72px `.capture`（App 统一处理 Ctrl+E）；本组件通过 refreshSignal 在外部写入后重载第 1 页，
 * 并通过 onEntryCountChange 上报条目总数供工作区头 meta 使用。
 */
export function SessionView({
  sessionId,
  initialPage = 1,
  initialHighlightEntryId = null,
  onOpenMindmapNode,
  refreshSignal,
  onEntryCountChange,
}: {
  sessionId: number
  /** 兼容旧调用：页内返回按钮不再渲染（由 App 的 60px 工作区头/会话标签栏承担返回）。 */
  onBack?: () => void
  /** 搜索跳转：初始加载页（按条目 seq 估算，PAGE_SIZE 分页）。 */
  initialPage?: number
  /** 搜索跳转：加载后高亮定位的目标条目 id；本页不存在则静默忽略。 */
  initialHighlightEntryId?: number | null
  /** 联动（v1.1 P1）：点击条目引用节点 chip → 打开导图并定位该节点。 */
  onOpenMindmapNode?: (workspaceId: number, mindmapId: number, nodeId: string) => void
  /** 快速记录/外部写入后自增：变化时重载第 1 页（保留当前过滤与高亮定位状态）。 */
  refreshSignal?: number
  /** 条目总数变化上报（entryTotal ?? 已加载条数；工作区头 meta 用）。 */
  onEntryCountChange?: (n: number) => void
}) {
  const [session, setSession] = useState<Session | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [editingId, setEditingId] = useState<number | null>(null)
  const [editType, setEditType] = useState<EntryType>('action')
  const [editContent, setEditContent] = useState('')

  // 搜索跳转定位（PRD D2）：高亮中的条目 id；highlightHandledRef 保证同一目标只处理一次。
  const [flashEntryId, setFlashEntryId] = useState<number | null>(null)
  const highlightHandledRef = useRef(false)
  const highlightRowRef = useRef<HTMLLIElement | null>(null)

  const [summarizing, setSummarizing] = useState(false)
  const [summaryDraft, setSummaryDraft] = useState('')
  const [exporting, setExporting] = useState(false)

  // 联动（v1.1 P1）：会话内条目引用（entryId → 节点列表，批量回填避免 N+1）+ 引用管理对话框
  const [linksByEntry, setLinksByEntry] = useState<Record<number, NodeRef[]>>({})
  const [nodeDialogEntryId, setNodeDialogEntryId] = useState<number | null>(null)

  const refreshLinks = useCallback(async () => {
    try {
      setLinksByEntry(await getSessionLinks(sessionId))
    } catch {
      setLinksByEntry({}) // 引用加载失败不阻塞时间线（chips 暂不展示）
    }
  }, [sessionId])

  useEffect(() => {
    void refreshLinks()
  }, [refreshLinks])

  const load = useCallback(
    async (p: number) => {
      setLoading(true)
      setError(null)
      try {
        const data = await getSession(sessionId, p, PAGE_SIZE, 'desc')
        setSession(data)
        setTotal(data.entryTotal ?? (data.entries?.length ?? 0))
        setEntries((prev) => (p === 1 ? (data.entries ?? []) : [...prev, ...(data.entries ?? [])]))
        setPage(p)
      } catch (e) {
        setError(e instanceof Error ? e.message : '加载会话失败')
      } finally {
        setLoading(false)
      }
    },
    [sessionId],
  )

  useEffect(() => {
    void load(initialPage)
  }, [load]) // eslint-disable-line react-hooks/exhaustive-deps -- initialPage 仅初始加载一次

  // 快速记录等外部写入后刷新：refreshSignal 变化时重载第 1 页（首帧的初值不重复触发首次加载）。
  const refreshHandledRef = useRef(refreshSignal)
  useEffect(() => {
    if (refreshSignal == null || refreshSignal === refreshHandledRef.current) return
    refreshHandledRef.current = refreshSignal
    void load(1)
  }, [refreshSignal, load])

  // 条目总数上报（工作区头 meta）：会话加载完成后按 total（entryTotal 优先）上报；
  // total 变化、以及 App 在切换激活会话标签后传入新的回调时都会重新上报（便于 meta 纠正为当前会话数）。
  useEffect(() => {
    if (!session) return
    onEntryCountChange?.(total)
  }, [session, total, onEntryCountChange])

  // 搜索/关联跳转定位：目标条目出现在已加载列表后滚动到视野并静态高亮 2s（无动画，原型要求）；
  // 倒序分页下若目标位于更早页且尚未加载完，自动继续向后翻页直到命中或加载完毕。
  useEffect(() => {
    if (initialHighlightEntryId == null || highlightHandledRef.current) return
    const found = entries.some((e) => e.id === initialHighlightEntryId)
    if (found) {
      highlightHandledRef.current = true
      setFlashEntryId(initialHighlightEntryId)
      highlightRowRef.current?.scrollIntoView({ behavior: 'auto', block: 'center' })
      const timer = setTimeout(() => setFlashEntryId(null), 2000)
      return () => clearTimeout(timer)
    }
    if (!loading && total > entries.length) {
      void load(page + 1)
    }
  }, [entries, initialHighlightEntryId, loading, total, page, load])

  /** 导出会话 Markdown（严格 06 §4 协议）。 */
  const handleExportMarkdown = async () => {
    if (!session || exporting) return
    setExporting(true)
    try {
      const base = sanitizeFileName(session.title, '会话')
      const md = await exportSessionMarkdown(sessionId)
      downloadTextFile(`${base}.md`, md, 'text/markdown;charset=utf-8')
    } catch (e) {
      setError(e instanceof Error ? e.message : '导出失败')
    } finally {
      setExporting(false)
    }
  }

  const hasMore = total > entries.length
  const loadMore = useCallback(() => {
    void load(page + 1)
  }, [load, page])
  const sentinelRef = useInfiniteScroll(hasMore, loading, loadMore)

  const submitEdit = async (entry: Entry) => {
    if (!editContent.trim()) return
    try {
      const updated = await updateEntry(entry.id, { contentMd: editContent, type: editType })
      setEntries((prev) => prev.map((x) => (x.id === entry.id ? updated : x)))
      setEditingId(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '编辑条目失败')
    }
  }

  const handleDelete = async (entry: Entry) => {
    if (!confirm('删除该条目？')) return
    try {
      await deleteEntry(entry.id)
      setEntries((prev) => prev.filter((x) => x.id !== entry.id))
      setTotal((t) => t - 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除条目失败')
    }
  }

  /** 阶段总结：写入一条 review 卡片到时间线，不锁死记录流，可继续记录或随时编辑/删除。 */
  const handleSaveSummary = async () => {
    const text = summaryDraft.trim()
    if (!text) return
    try {
      await addEntry(sessionId, { type: 'review', contentMd: text })
      setSummaryDraft('')
      setSummarizing(false)
      await load(1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存阶段总结失败')
    }
  }

  const completed = session?.status === 'completed'

  if (loading && !session) {
    return (
      <section className="session-view" aria-busy="true">
        <p className="muted session-loading">加载中…</p>
      </section>
    )
  }
  if (!session) {
    return (
      <section className="session-view">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
    )
  }

  return (
    <section className="session-view">
      {/* 页内工具条（40px，与原型 .canvas-bar 同语言；大标题/返回由 App 工作区头承担） */}
      <div className="session-bar">
        <span className={`status-badge status-${session.status}`}>{completed ? '历史记录' : '记录中'}</span>
        <span className="session-span">
          {formatFullDateTime(session.startedAt)}–{completed ? formatFullDateTime(session.endedAt) : '持续中'} · 条目 {total} 条
        </span>
        {session.repoPath && (
          <span className="session-repo" title={session.repoPath}>
            {session.repoPath}
          </span>
        )}
        <div className="session-bar-right">
          <button type="button" className="text-btn btn-with-icon" onClick={() => void handleExportMarkdown()} disabled={exporting}>
            <IconDownload size={13} />
            <span>{exporting ? '导出中…' : '导出 Markdown'}</span>
          </button>
          <button type="button" className="primary-btn btn-with-icon" onClick={() => setSummarizing(true)}>
            <IconBookmark size={13} />
            <span>阶段总结</span>
          </button>
        </div>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {summarizing && (
        <div className="complete-panel">
          <textarea
            aria-label="阶段总结"
            placeholder="写一段阶段总结（将以总结卡片记入时间线，不锁死记录流）"
            value={summaryDraft}
            onChange={(e) => setSummaryDraft(e.target.value)}
          />
          <div className="complete-actions">
            <button type="button" className="primary-btn" disabled={!summaryDraft.trim()} onClick={() => void handleSaveSummary()}>
              保存总结
            </button>
            <button type="button" className="text-btn" onClick={() => setSummarizing(false)}>
              取消
            </button>
          </div>
        </div>
      )}

      {entries.length === 0 && !loading ? (
        <p className="muted session-empty">暂无条目</p>
      ) : (
        <ul className="entry-list">
          {entries.map((entry, idx) => {
            const dayKey = formatFullDate(entry.createdAt)
            const prevDayKey = idx > 0 ? formatFullDate(entries[idx - 1].createdAt) : ''
            const showDayDivider = Boolean(dayKey) && dayKey !== prevDayKey
            return (
              <Fragment key={entry.id}>
                {showDayDivider && (
                  <li className="entry-day-divider">
                    <span>{dayKey}</span>
                  </li>
                )}
                <li
                  ref={entry.id === initialHighlightEntryId ? highlightRowRef : undefined}
                  className={`entry-item entry-type-${entry.type}${flashEntryId === entry.id ? ' entry-flash' : ''}`}
                >
                  <div className="entry-time-col" title={formatFullDateTime(entry.createdAt)}>
                    <span className="entry-date">{formatDate(entry.createdAt)}</span>
                    <span className="entry-time">{formatTime(entry.createdAt)}</span>
                    <span className="entry-dot" aria-hidden="true" />
                  </div>
              {editingId === entry.id ? (
                <div className="entry-card">
                  <div className="entry-meta">
                    <span className="entry-icon" aria-hidden="true">
                      {ENTRY_TYPE_ICONS[entry.type]}
                    </span>
                    <span className="entry-chip">{ENTRY_TYPE_LABELS[entry.type]}</span>
                    <span className="entry-seq">#{entry.seq}</span>
                  </div>
                  <div className="entry-edit">
                    <select
                      aria-label="编辑类型"
                      value={editType}
                      onChange={(e) => setEditType(e.target.value as EntryType)}
                    >
                      {!(PRIMARY_ENTRY_TYPES as readonly EntryType[]).includes(entry.type) && (
                        <option value={entry.type}>{ENTRY_TYPE_LABELS[entry.type]}（历史）</option>
                      )}
                      {PRIMARY_ENTRY_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {SHORT_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                    <textarea
                      aria-label="编辑内容"
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                    />
                    <div className="entry-edit-actions">
                      <button className="primary-btn" onClick={() => void submitEdit(entry)}>
                        保存
                      </button>
                      <button className="text-btn" onClick={() => setEditingId(null)}>
                        取消
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <EntryCard
                  entry={entry}
                  nodes={linksByEntry[entry.id] ?? []}
                  onEdit={(e) => {
                    setEditingId(e.id)
                    setEditType(e.type)
                    setEditContent(e.contentMd)
                  }}
                  onDelete={(e) => void handleDelete(e)}
                  onNodeClick={(r) => onOpenMindmapNode?.(r.workspaceId, r.mindmapId, r.nodeId)}
                  onManageNodes={() => setNodeDialogEntryId(entry.id)}
                />
              )}
                </li>
              </Fragment>
            )
          })}
        </ul>
      )}

      {loading && <p className="muted session-loading">加载中…</p>}
      <div ref={sentinelRef} className="entry-sentinel" aria-hidden="true" />

      {/* 联动（v1.1 P1）：条目「🔗 节点」→ 引用节点管理对话框 */}
      {nodeDialogEntryId != null && session?.workspaceId != null && (
        <EntryNodeLinkDialog
          entryId={nodeDialogEntryId}
          workspaceId={session.workspaceId}
          initialRefs={linksByEntry[nodeDialogEntryId] ?? []}
          onClose={() => setNodeDialogEntryId(null)}
          onSaved={() => void refreshLinks()}
        />
      )}
    </section>
  )
}
