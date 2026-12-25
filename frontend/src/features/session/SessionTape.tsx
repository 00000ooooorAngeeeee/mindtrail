// 80px 纸张会话带（界面原型 02 §「本次会话纸带」严格实装）：
// .tape > .tape-head（88px「本次会话」+ 「标题 · N 条」）+ .tape-list（横向滚动条目）。
// 数据：getSession(sessionId, 1, 200) 取条目，session.entryTotal 为总数；
// 挂接判定：编辑器已加载的挂接图 links {nodeId: [entryId]} —— 与当前选中节点关联的条目 .is-linked，
// 点击条目：若挂接节点则选中该节点（保持画布上下文），否则 onOpenEntry 打开会话定位该条目。
// recordSignal 变化（快速记录/外部新增条目）重载并滚到最右；无会话时展示空态 +「开始会话」。
import { useCallback, useEffect, useRef, useState } from 'react'
import { getSession } from '../../api/sessions'
import { ENTRY_TYPE_LABELS, type Entry, type Session } from '../../api/types'
import { formatTime } from './time'
import { entrySummaryText, linkedNodeForEntry, tapeHeadCode } from '../mindmap/tapeMeta'
import './session-tape.css'

/** 纸张带一次取回条目上限（原型一次展示全部；产品会话可长，取前 200 条足够覆盖近期记录）。 */
export const TAPE_PAGE_SIZE = 200

/** 纸带条目拖入导图节点的 HTML5 Drag MIME 类型。 */
export const ENTRY_DRAG_MIME = 'application/x-trailmind-entry'

export interface SessionTapeProps {
  /** 本次会话 id；null = 工作区还没有会话（空态）。 */
  sessionId: number | null
  /** 编辑器挂接图 {nodeId: [entryId]}。 */
  links: Record<string, number[]>
  /** 当前选中节点 id（决定 .is-linked 高亮与点击条目优先选中的节点）。 */
  selectedNodeId?: string | null
  /** 外部（检视栏关联记录）指定的当前条目 id，触发高亮与滚动定位。 */
  highlightEntryId?: number | null
  /** 快速记录 / 外部新增条目后自增，用于重载纸带并滚到最右。 */
  recordSignal?: number
  /** 点击已挂接节点条目 → 选中该节点。 */
  onSelectNode?: (nodeId: string) => void
  /** 点击未挂接节点条目 → 打开会话视图定位（沿用 App handleOpenSessionEntry）。 */
  onOpenEntry?: (sessionId: number, entryId: number, seq: number) => void
  /** 纸带头部「本次会话」点击 → 打开会话视图。 */
  onOpenSession?: (sessionId: number) => void
  /** 无会话空态「开始会话」按钮（可选；App 未接线时按钮仍渲染、点击 no-op）。 */
  onStartSession?: () => void
  /** 条目数上报（编辑器汇聚进 onViewState.entryCount；无会话 = 0）。 */
  onEntryCountChange?: (count: number) => void
}

export function SessionTape({
  sessionId,
  links,
  selectedNodeId = null,
  highlightEntryId = null,
  recordSignal = 0,
  onSelectNode,
  onOpenEntry,
  onOpenSession,
  onStartSession,
  onEntryCountChange,
}: SessionTapeProps) {
  const [session, setSession] = useState<Session | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 当前条目（点击条目/检视栏跳转指定）：左侧 2px accent 边线。
  const [currentEntryId, setCurrentEntryId] = useState<number | null>(null)
  const [draggingId, setDraggingId] = useState<number | null>(null)
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('trailmind.tapeCollapsed') === '1'
    } catch {
      return false
    }
  })
  const listRef = useRef<HTMLDivElement | null>(null)

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem('trailmind.tapeCollapsed', next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }
  // 最新 sessionId（异步加载回来时校验：快速切会话/卸载时丢弃过期响应）。
  const sessionIdRef = useRef<number | null>(sessionId)

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => {
      const el = listRef.current
      if (el) el.scrollLeft = el.scrollWidth
    })
  }, [])

  const load = useCallback(async () => {
    const target = sessionId
    if (target == null) {
      setSession(null)
      setEntries([])
      setError(null)
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const data = await getSession(target, 1, TAPE_PAGE_SIZE)
      if (sessionIdRef.current !== target) return // 已切到其它会话，丢弃过期响应
      setSession(data)
      setEntries(data.entries ?? [])
      setError(null)
    } catch (e) {
      if (sessionIdRef.current !== target) return
      setSession(null)
      setEntries([])
      setError(e instanceof Error ? e.message : '会话纸带加载失败')
    } finally {
      if (sessionIdRef.current === target) setLoading(false)
    }
  }, [sessionId])

  // 首次加载 / 切换会话 / recordSignal 变化（快速记录后）统一重载并滚到最右。
  const lastSignalRef = useRef(recordSignal)
  const lastSessionIdRef = useRef<number | null>(null)
  useEffect(() => {
    sessionIdRef.current = sessionId
    const sessionChanged = lastSessionIdRef.current !== sessionId
    lastSessionIdRef.current = sessionId
    const signalChanged = lastSignalRef.current !== recordSignal
    lastSignalRef.current = recordSignal
    void load().then(() => {
      if (sessionChanged || signalChanged) scrollToEnd()
    })
  }, [load, recordSignal, sessionId, scrollToEnd])

  // 条目总数上报（session.entryTotal 为真总数；无会话 = 0）。
  const count = sessionId == null ? 0 : (session?.entryTotal ?? entries.length)
  useEffect(() => {
    onEntryCountChange?.(count)
  }, [count, onEntryCountChange])

  // 检视栏「关联记录」点击 / 外部定位：高亮并横向滚动到该条目。
  useEffect(() => {
    if (highlightEntryId == null) return
    setCurrentEntryId(highlightEntryId)
    const list = listRef.current
    const el = list?.querySelector<HTMLElement>(`[data-entry-id="${highlightEntryId}"]`)
    if (!list || !el) return
    const left = el.offsetLeft - (list.clientWidth - el.clientWidth) / 2
    list.scrollLeft = Math.max(0, left)
  }, [highlightEntryId, entries])

  const linkedEntryIds = new Set(selectedNodeId ? (links[selectedNodeId] ?? []) : [])

  const handleEntryClick = (entry: Entry) => {
    setCurrentEntryId(entry.id)
    if (sessionId == null) return
    const nodeId = linkedNodeForEntry(entry.id, links, selectedNodeId)
    if (nodeId != null) {
      onSelectNode?.(nodeId)
      return
    }
    onOpenEntry?.(sessionId, entry.id, entry.seq)
  }

  // 头部短码（原型 S-07 · 5 条 同款）：88px 宽只放会话 id 与条目数，不放标题。
  const headLabel =
    sessionId == null
      ? '尚无记录'
      : loading && session == null
        ? `#${sessionId} · …`
        : tapeHeadCode(sessionId, count)

  const latestEntry = entries.length > 0 ? entries[entries.length - 1] : null

  return (
    <div className={`tape${collapsed ? ' is-collapsed' : ''}`} aria-label="本次会话记录">
      <div className="tape-head-wrap">
        <button
          type="button"
          className="tape-head"
          title={sessionId == null ? '尚无会话记录' : '打开会话视图'}
          disabled={sessionId == null}
          onClick={() => {
            if (sessionId != null) onOpenSession?.(sessionId)
          }}
        >
          <b>本次会话</b>
          <span title={session?.title ?? undefined}>{headLabel}</span>
        </button>
        <button
          type="button"
          className="tape-toggle"
          aria-label={collapsed ? '展开会话纸带' : '收起会话纸带'}
          title={collapsed ? '展开会话纸带' : '收起会话纸带'}
          onClick={toggleCollapsed}
        >
          {collapsed ? '▴' : '▾'}
        </button>
      </div>

      {collapsed ? (
        <div className="tape-collapsed-bar">
          {latestEntry ? (
            <button
              type="button"
              className="tape-latest-btn"
              onClick={() => handleEntryClick(latestEntry)}
              title="点击跳转到最新记录"
            >
              <i className="tape-dot" style={{ background: `var(--type-${latestEntry.type})` }} aria-hidden="true" />
              <span className="tape-latest-type">{ENTRY_TYPE_LABELS[latestEntry.type]}</span>
              <span className="tape-latest-text">{entrySummaryText(latestEntry.contentMd)}</span>
            </button>
          ) : sessionId == null ? (
            <div className="tape-empty">
              <span>尚无会话记录</span>
              <button type="button" className="tape-start-btn" onClick={() => onStartSession?.()}>
                开始会话
              </button>
            </div>
          ) : (
            <span className="tape-collapsed-hint">本次会话暂无记录</span>
          )}
        </div>
      ) : (
        <div className="tape-list" ref={listRef}>
        {sessionId == null ? (
          <div className="tape-empty">
            <span>尚无会话记录</span>
            <button type="button" className="tape-start-btn" onClick={() => onStartSession?.()}>
              开始会话
            </button>
          </div>
        ) : error != null ? (
          <div className="tape-empty">
            <span>{error}</span>
          </div>
        ) : loading && entries.length === 0 ? (
          <div className="tape-empty">
            <span>加载中…</span>
          </div>
        ) : entries.length === 0 ? (
          <div className="tape-empty">
            <span>本次会话暂无记录</span>
          </div>
        ) : (
          entries.map((entry) => {
            const isLinked = linkedEntryIds.has(entry.id)
            const isCurrent = currentEntryId === entry.id
            const summary = entrySummaryText(entry.contentMd, 300)
            return (
              <button
                key={entry.id}
                type="button"
                draggable
                className={`tape-item${isLinked ? ' is-linked' : ''}${isCurrent ? ' is-current' : ''}${draggingId === entry.id ? ' is-dragging' : ''}`}
                data-entry-id={entry.id}
                data-type={entry.type}
                title={`${ENTRY_TYPE_LABELS[entry.type]} · ${formatTime(entry.createdAt)}\n${summary}\n（拖到画布节点可挂接）`}
                onDragStart={(e) => {
                  e.dataTransfer.setData(ENTRY_DRAG_MIME, String(entry.id))
                  e.dataTransfer.effectAllowed = 'link'
                  setDraggingId(entry.id)
                }}
                onDragEnd={() => setDraggingId(null)}
                onClick={() => handleEntryClick(entry)}
              >
                <span className="tape-meta">
                  <span className="tape-type">
                    <i className="tape-dot" style={{ background: `var(--type-${entry.type})` }} />
                    {ENTRY_TYPE_LABELS[entry.type]}
                  </span>
                  <span className="tape-time">{formatTime(entry.createdAt)}</span>
                </span>
                <span className="tape-text">{entrySummaryText(entry.contentMd)}</span>
              </button>
            )
          })
        )}
        </div>
      )}
    </div>
  )
}
