import { useEffect, useMemo, useRef, useState } from 'react'
import { searchGlobal } from '../../api/search'
import {
  SEARCH_RESULT_LABELS,
  SEARCH_RESULT_TYPES,
  type SearchMindmapHit,
  type SearchEntryHit,
  type SearchResults,
  type SearchResultType,
  type SearchSessionHit,
} from '../../api/types'
import { ENTRY_TYPE_LABELS } from '../../api/types'
import { IconMindmap, IconSession } from '../../components/Icons'
import { splitHighlight, tokenizeQuery } from './highlight'
import './search.css'

/** 跳转目标（PRD D2「点击结果定位到对应工作区/导图/会话及具体条目」），由 App 统一导航。 */
export type SearchNavigateTarget =
  | { kind: 'mindmap'; workspaceId: number; mindmapId: number; nodeId: string | null }
  | { kind: 'entry'; workspaceId: number; sessionId: number; entryId: number; seq: number }
  | { kind: 'session'; workspaceId: number; sessionId: number }

type Tab = 'all' | SearchResultType

/** 搜索防抖间隔（避免每键一次请求；后端另有 30s 结果缓存，04 §8）。 */
const DEBOUNCE_MS = 300

/**
 * 全局搜索浮层（M4 任务一，PRD D1/D2 + 03 §5 Ctrl+K / §7.3 空态）：
 * 视觉为界面原型 02 的命令面板 `.cmdk`（fixed 遮罩、480px 白卡片、输入行 + kbd Esc、底部键位提示），
 * 逻辑不变：顶部输入框（自动聚焦，Esc 关闭）→ 类型 Tab（全部/导图/条目/会话，带计数）→ 分组结果列表；
 * 片段关键词 <mark> 高亮（04 §6.3 前端高亮）；点击结果回调跳转（定位信息由后端命中行提供）。
 */
export function SearchOverlay({
  onClose,
  onNavigate,
}: {
  onClose: () => void
  onNavigate: (target: SearchNavigateTarget) => void
}) {
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<Tab>('all')
  const [results, setResults] = useState<SearchResults | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const trimmed = q.trim()
    if (!trimmed) {
      setResults(null)
      setError(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const timer = setTimeout(() => {
      searchGlobal(trimmed, { type: tab })
        .then((r) => {
          setResults(r)
          setError(null)
        })
        .catch((e) => {
          setResults(null)
          setError(e instanceof Error ? e.message : '搜索失败')
        })
        .finally(() => setLoading(false))
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [q, tab])

  const tokens = useMemo(() => tokenizeQuery(q), [q])
  const counts = useMemo(
    () => ({
      all: results ? results.mindmaps.length + results.entries.length + results.sessions.length : 0,
      mindmap: results?.mindmaps.length ?? 0,
      entry: results?.entries.length ?? 0,
      session: results?.sessions.length ?? 0,
    }),
    [results],
  )

  const flatTargets = useMemo<SearchNavigateTarget[]>(() => {
    if (!results) return []
    const mm = results.mindmaps.map((hit): SearchNavigateTarget => ({
      kind: 'mindmap',
      workspaceId: hit.workspaceId,
      mindmapId: hit.id,
      nodeId: hit.nodeId,
    }))
    const en = results.entries.map((hit): SearchNavigateTarget => ({
      kind: 'entry',
      workspaceId: hit.workspaceId,
      sessionId: hit.sessionId,
      entryId: hit.id,
      seq: hit.seq,
    }))
    const ss = results.sessions.map((hit): SearchNavigateTarget => ({
      kind: 'session',
      workspaceId: hit.workspaceId,
      sessionId: hit.id,
    }))
    if (tab === 'mindmap') return mm
    if (tab === 'entry') return en
    if (tab === 'session') return ss
    return [...mm, ...en, ...ss]
  }, [results, tab])

  useEffect(() => {
    setActiveIndex(0)
  }, [results, tab])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
      return
    }
    if (flatTargets.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((prev) => (prev + 1) % flatTargets.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((prev) => (prev - 1 + flatTargets.length) % flatTargets.length)
    } else if (e.key === 'Enter') {
      const target = flatTargets[activeIndex]
      if (target) {
        e.preventDefault()
        onNavigate(target)
      }
    }
  }

  return (
    <div className="cmdk" onMouseDown={onClose} onKeyDown={onKeyDown}>
      <div className="cmdk-panel" role="dialog" aria-modal="true" aria-label="全局搜索" onMouseDown={(e) => e.stopPropagation()}>
        <div className="cmdk-input">
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索导图节点、条目与会话…"
            aria-label="搜索关键词"
          />
          <kbd aria-hidden="true">Esc</kbd>
        </div>

        <div className="cmdk-tabs" role="tablist">
          {(['all', ...SEARCH_RESULT_TYPES] as Tab[]).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              className={`cmdk-tab${tab === t ? ' active' : ''}`}
              onClick={() => setTab(t)}
            >
              {t === 'all' ? '全部' : SEARCH_RESULT_LABELS[t]}
              <span className="cmdk-tab-count">{counts[t]}</span>
            </button>
          ))}
        </div>

        <div className="cmdk-body">
          {!q.trim() && <p className="cmdk-hint">输入关键词，搜索全部工作区的导图节点文本、条目标题/正文与会话标题</p>}
          {loading && <p className="cmdk-hint">搜索中…</p>}
          {!loading && error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!loading && !error && results && counts.all === 0 && (
            <div className="cmdk-empty">
              <p className="cmdk-hint">未找到，试试其他关键词</p>
            </div>
          )}
          {!loading && !error && results && counts.all > 0 && (
            <ul className="cmdk-list">
              {tab === 'all' ? (
                <>
                  {counts.mindmap > 0 && <SectionHeader label="导图" count={counts.mindmap} />}
                  {results.mindmaps.map((hit, i) => (
                    <MindmapRow
                      key={`m${hit.id}`}
                      hit={hit}
                      tokens={tokens}
                      selected={activeIndex === i}
                      onHover={() => setActiveIndex(i)}
                      onNavigate={onNavigate}
                    />
                  ))}
                  {counts.entry > 0 && <SectionHeader label="条目" count={counts.entry} />}
                  {results.entries.map((hit, i) => {
                    const idx = results.mindmaps.length + i
                    return (
                      <EntryRow
                        key={`e${hit.id}`}
                        hit={hit}
                        tokens={tokens}
                        selected={activeIndex === idx}
                        onHover={() => setActiveIndex(idx)}
                        onNavigate={onNavigate}
                      />
                    )
                  })}
                  {counts.session > 0 && <SectionHeader label="会话" count={counts.session} />}
                  {results.sessions.map((hit, i) => {
                    const idx = results.mindmaps.length + results.entries.length + i
                    return (
                      <SessionRow
                        key={`s${hit.id}`}
                        hit={hit}
                        tokens={tokens}
                        selected={activeIndex === idx}
                        onHover={() => setActiveIndex(idx)}
                        onNavigate={onNavigate}
                      />
                    )
                  })}
                </>
              ) : tab === 'mindmap' ? (
                results.mindmaps.map((hit, i) => (
                  <MindmapRow
                    key={`m${hit.id}`}
                    hit={hit}
                    tokens={tokens}
                    selected={activeIndex === i}
                    onHover={() => setActiveIndex(i)}
                    onNavigate={onNavigate}
                  />
                ))
              ) : tab === 'entry' ? (
                results.entries.map((hit, i) => (
                  <EntryRow
                    key={`e${hit.id}`}
                    hit={hit}
                    tokens={tokens}
                    selected={activeIndex === i}
                    onHover={() => setActiveIndex(i)}
                    onNavigate={onNavigate}
                  />
                ))
              ) : (
                results.sessions.map((hit, i) => (
                  <SessionRow
                    key={`s${hit.id}`}
                    hit={hit}
                    tokens={tokens}
                    selected={activeIndex === i}
                    onHover={() => setActiveIndex(i)}
                    onNavigate={onNavigate}
                  />
                ))
              )}
            </ul>
          )}
        </div>

        <div className="cmdk-foot" aria-hidden="true">
          <span>↑↓ 选择</span>
          <span>Enter 执行</span>
          <span>Esc 关闭</span>
        </div>
      </div>
    </div>
  )
}

function SectionHeader({ label, count }: { label: string; count: number }) {
  return (
    <li className="cmdk-section-header" aria-hidden="true">
      {label} · {count}
    </li>
  )
}

function Highlighted({ text, tokens }: { text: string; tokens: string[] }) {
  return (
    <>
      {splitHighlight(text, tokens).map((seg, i) =>
        seg.hit ? <mark key={i}>{seg.text}</mark> : <span key={i}>{seg.text}</span>,
      )}
    </>
  )
}

function MindmapRow({
  hit,
  tokens,
  selected,
  onHover,
  onNavigate,
}: {
  hit: SearchMindmapHit
  tokens: string[]
  selected: boolean
  onHover: () => void
  onNavigate: (t: SearchNavigateTarget) => void
}) {
  return (
    <li aria-selected={selected} onMouseEnter={onHover}>
      <button
        className="cmdk-hit"
        aria-label={hit.name}
        onClick={() => onNavigate({ kind: 'mindmap', workspaceId: hit.workspaceId, mindmapId: hit.id, nodeId: hit.nodeId })}
      >
        <span className="cmdk-hit-title">
          <IconMindmap size={13} className="cmdk-hit-icon" />
          <span>
            <Highlighted text={hit.name} tokens={tokens} />
          </span>
        </span>
        <span className="cmdk-hit-snippet">
          <Highlighted text={hit.snippet} tokens={tokens} />
        </span>
        <span className="cmdk-hit-meta">
          {hit.workspaceName} · {hit.nodeCount} 节点
        </span>
      </button>
    </li>
  )
}

function EntryRow({
  hit,
  tokens,
  selected,
  onHover,
  onNavigate,
}: {
  hit: SearchEntryHit
  tokens: string[]
  selected: boolean
  onHover: () => void
  onNavigate: (t: SearchNavigateTarget) => void
}) {
  return (
    <li aria-selected={selected} onMouseEnter={onHover}>
      <button
        className="cmdk-hit"
        aria-label={`#${hit.seq} ${ENTRY_TYPE_LABELS[hit.type]} ${hit.sessionTitle}`}
        onClick={() =>
          onNavigate({
            kind: 'entry',
            workspaceId: hit.workspaceId,
            sessionId: hit.sessionId,
            entryId: hit.id,
            seq: hit.seq,
          })
        }
      >
        <span className="cmdk-hit-title">
          #{hit.seq} {ENTRY_TYPE_LABELS[hit.type]} · <Highlighted text={hit.sessionTitle} tokens={tokens} />
        </span>
        <span className="cmdk-hit-snippet">
          <Highlighted text={hit.snippet} tokens={tokens} />
        </span>
        <span className="cmdk-hit-meta">{hit.workspaceName}</span>
      </button>
    </li>
  )
}

function SessionRow({
  hit,
  tokens,
  selected,
  onHover,
  onNavigate,
}: {
  hit: SearchSessionHit
  tokens: string[]
  selected: boolean
  onHover: () => void
  onNavigate: (t: SearchNavigateTarget) => void
}) {
  return (
    <li aria-selected={selected} onMouseEnter={onHover}>
      <button
        className="cmdk-hit"
        aria-label={hit.title}
        onClick={() => onNavigate({ kind: 'session', workspaceId: hit.workspaceId, sessionId: hit.id })}
      >
        <span className="cmdk-hit-title">
          <IconSession size={13} className="cmdk-hit-icon" />
          <span>
            <Highlighted text={hit.title} tokens={tokens} />
          </span>
        </span>
        <span className="cmdk-hit-meta">
          {hit.workspaceName} · {hit.status === 'completed' ? '已完成' : '进行中'}
        </span>
      </button>
    </li>
  )
}
