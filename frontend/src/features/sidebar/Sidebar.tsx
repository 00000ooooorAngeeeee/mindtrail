// 侧栏（界面原型 02 §6「侧栏规则」严格实装）：
// 三段式——顶部工作区 switcher + 路径（固定）、中部 导图/会话/标签/最近提交 分组滚动、底部 新建/设置/搜索/版本（固定）；
// 折叠为 56px 图标轨（展开 + 四个分组入口 + 新建 + 设置）。
// 交互：工作区切换（含新建/重命名/删除/批量删除）、导图/会话打开与行内重命名/删除（撤销 toast 由 App）、
// 分组按需批量删除、标签云过滤（activeTagId 高亮）、最近提交只读；新建入口按分组内联表单。
import { useCallback, useEffect, useRef, useState } from 'react'
import type { GitCommit, Mindmap, Session, TagInfo, Workspace } from '../../api/types'
import { useBatchSelect } from '../../utils/useBatchSelect'
import { batchConfirmText } from '../../utils/batchSelection'
import { focusLeftEditor } from '../../utils/renameBlur'
import { commitFirstLine, formatCommitTime, formatSessionDate } from './commitTime'
import './sidebar.css'

export type SidebarCreateKind = 'workspace' | 'mindmap' | 'session'

/** 外部（工作区头 / 空态引导）请求打开某分组的新建表单。seq 递增触发。 */
export interface SidebarCreateSignal {
  kind: SidebarCreateKind
  seq: number
}

export interface SidebarProps {
  workspaces: Workspace[]
  currentWorkspace: Workspace | null
  mindmaps: Mindmap[]
  sessions: Session[]
  tags: TagInfo[]
  commits: GitCommit[]
  /** 当前工作区是否有关联仓库（false 时「最近提交」显示未关联提示）。 */
  hasRepo: boolean
  currentMindmapId: number | null
  activeSessionId: number | null
  activeTagId: number | null
  collapsed: boolean
  creatingWorkspace: boolean
  createSignal: SidebarCreateSignal | null
  onToggleCollapsed: () => void
  onSelectWorkspace: (ws: Workspace) => void
  onCreateWorkspace: (name: string) => Promise<void>
  onRenameWorkspace: (ws: Workspace, name: string) => Promise<void>
  onDeleteWorkspace: (ws: Workspace) => void
  onBatchDeleteWorkspaces: (ids: number[]) => Promise<void>
  onOpenMindmap: (id: number) => void
  onOpenSession: (id: number) => void
  onOpenTags: () => void
  onOpenTag: (tagId: number) => void
  onCreateMindmap: (name: string) => Promise<void>
  onRenameMindmap: (m: Mindmap, name: string) => Promise<void>
  onDeleteMindmap: (m: Mindmap) => void
  /** 批量删除导图（可选；未提供时退回逐条撤销删除）。 */
  onBatchDeleteMindmaps?: (ids: number[]) => Promise<void>
  onCreateSession: (title: string) => Promise<void>
  onRenameSession: (s: Session, title: string) => Promise<void>
  onDeleteSession: (s: Session) => void
  /** 批量删除会话（可选；未提供时退回逐条撤销删除）。 */
  onBatchDeleteSessions?: (ids: number[]) => Promise<void>
  onOpenSettings: () => void
  onOpenSearch: () => void
  version: string | null
}

type Editing = { kind: 'workspace' | 'mindmap' | 'session'; id: number } | null

export function Sidebar(props: SidebarProps) {
  const {
    workspaces,
    currentWorkspace,
    mindmaps,
    sessions,
    tags,
    commits,
    hasRepo,
    currentMindmapId,
    activeSessionId,
    activeTagId,
    collapsed,
    creatingWorkspace,
    createSignal,
  } = props

  const [wsMenuOpen, setWsMenuOpen] = useState(false)
  const [createKind, setCreateKind] = useState<SidebarCreateKind | null>(null)
  const [newWsName, setNewWsName] = useState('')
  const [mmName, setMmName] = useState('')
  const [sessionTitle, setSessionTitle] = useState('')
  const [editing, setEditing] = useState<Editing>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const wsInputRef = useRef<HTMLInputElement | null>(null)
  const mmInputRef = useRef<HTMLInputElement | null>(null)
  const ssInputRef = useRef<HTMLInputElement | null>(null)

  const wsBatch = useBatchSelect(workspaces.map((w) => w.id))
  const mmBatch = useBatchSelect(mindmaps.map((m) => m.id))
  const ssBatch = useBatchSelect(sessions.map((s) => s.id))

  // 外部新建信号：打开对应内联表单并聚焦。
  useEffect(() => {
    if (!createSignal) return
    setCreateKind(createSignal.kind)
    const timer = window.setTimeout(() => {
      if (createSignal.kind === 'workspace') wsInputRef.current?.focus()
      else if (createSignal.kind === 'mindmap') mmInputRef.current?.focus()
      else ssInputRef.current?.focus()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [createSignal])

  // 切换工作区：关闭菜单/表单/批量状态，回到分组顶部。
  useEffect(() => {
    setWsMenuOpen(false)
    setCreateKind(null)
    setEditing(null)
    setError(null)
    wsBatch.exit()
    mmBatch.exit()
    ssBatch.exit()
    if (scrollRef.current) scrollRef.current.scrollTop = 0
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentWorkspace?.id])

  const showGroup = useCallback((id: string) => {
    // 折叠态点 rail 图标：展开 + 滚到分组（等展开后一帧再滚）
    if (collapsed) props.onToggleCollapsed()
    window.requestAnimationFrame(() => {
      const el = document.getElementById(id)
      el?.scrollIntoView({ block: 'start' })
    })
  }, [collapsed, props])

  const run = async (fn: () => Promise<void>) => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败')
    }
  }

  const submitWorkspaceCreate = async () => {
    const name = newWsName.trim()
    if (!name || creatingWorkspace) return
    await run(async () => {
      await props.onCreateWorkspace(name)
      setNewWsName('')
      setCreateKind(null)
    })
  }

  const submitMindmapCreate = async () => {
    const name = mmName.trim()
    if (!name) return
    await run(async () => {
      await props.onCreateMindmap(name)
      setMmName('')
      setCreateKind(null)
    })
  }

  const submitSessionCreate = async () => {
    const title = sessionTitle.trim()
    if (!title) return
    await run(async () => {
      await props.onCreateSession(title)
      setSessionTitle('')
      setCreateKind(null)
    })
  }

  const startRename = (kind: Editing extends null ? never : 'workspace' | 'mindmap' | 'session', id: number, name: string) => {
    setEditing({ kind, id })
    setDraft(name)
  }

  const submitRename = async () => {
    if (!editing) return
    const name = draft.trim()
    if (!name) {
      setEditing(null)
      return
    }
    const target = editing
    setEditing(null)
    await run(async () => {
      if (target.kind === 'workspace' && currentWorkspace) await props.onRenameWorkspace(currentWorkspace, name)
      else if (target.kind === 'mindmap') {
        const m = mindmaps.find((x) => x.id === target.id)
        if (m) await props.onRenameMindmap(m, name)
      } else if (target.kind === 'session') {
        const s = sessions.find((x) => x.id === target.id)
        if (s) await props.onRenameSession(s, name)
      }
    })
  }

  const batchDeleteWorkspaces = async () => {
    const ids = workspaces.filter((w) => wsBatch.selected.has(w.id)).map((w) => w.id)
    if (ids.length === 0) return
    if (!confirm(batchConfirmText('工作区', ids.length, true))) return
    await run(async () => {
      await props.onBatchDeleteWorkspaces(ids)
      wsBatch.exit()
    })
  }

  const batchDeleteMindmaps = async () => {
    const ids = mindmaps.filter((m) => mmBatch.selected.has(m.id)).map((m) => m.id)
    if (ids.length === 0) return
    if (!confirm(batchConfirmText('导图', ids.length))) return
    if (props.onBatchDeleteMindmaps) {
      await run(async () => {
        await props.onBatchDeleteMindmaps!(ids)
        mmBatch.exit()
      })
      return
    }
    for (const id of ids) props.onDeleteMindmap(mindmaps.find((m) => m.id === id)!)
    mmBatch.exit()
  }

  const batchDeleteSessions = async () => {
    const ids = sessions.filter((s) => ssBatch.selected.has(s.id)).map((s) => s.id)
    if (ids.length === 0) return
    if (!confirm(batchConfirmText('会话', ids.length))) return
    if (props.onBatchDeleteSessions) {
      await run(async () => {
        await props.onBatchDeleteSessions!(ids)
        ssBatch.exit()
      })
      return
    }
    for (const id of ids) props.onDeleteSession(sessions.find((s) => s.id === id)!)
    ssBatch.exit()
  }

  const renderRenameInput = () => (
    <span className="item-edit">
      <input
        className="side-rename"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submitRename()
          else if (e.key === 'Escape') setEditing(null)
        }}
        onBlur={(e) => {
          if (focusLeftEditor(e.relatedTarget)) setEditing(null)
        }}
        autoFocus
        aria-label="重命名"
      />
      <button type="button" className="row-tool" onClick={() => void submitRename()}>
        保存
      </button>
    </span>
  )

  return (
    <aside className={`sidebar${collapsed ? ' collapsed' : ''}`} aria-label="工作区索引">
      {/* 展开态 */}
      <div className="side-full">
        <div className="side-top">
          <div className="side-top-row">
            <div className="side-ws">
              {currentWorkspace ? (
                editing?.kind === 'workspace' ? (
                  renderRenameInput()
                ) : (
                  <button
                    type="button"
                    className="side-ws-btn"
                    title="切换 / 管理工作区"
                    aria-haspopup="true"
                    aria-expanded={wsMenuOpen}
                    onClick={() => setWsMenuOpen((v) => !v)}
                  >
                    <b>{currentWorkspace.name}</b>
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m5 6 3 3 3-3" />
                    </svg>
                  </button>
                )
              ) : (
                <button type="button" className="side-ws-btn" onClick={() => setWsMenuOpen((v) => !v)}>
                  <b>工作区</b>
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="m5 6 3 3 3-3" />
                  </svg>
                </button>
              )}
            </div>
            <button
              className="collapse-btn"
              id="collapseBtn"
              type="button"
              title="收起侧边栏"
              aria-label="收起侧边栏"
              onClick={props.onToggleCollapsed}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
                <path d="M6.5 3v10M10 6 8 8l2 2" />
              </svg>
            </button>
          </div>
          <div className="side-path" title={currentWorkspace?.repoPath ?? undefined}>
            {currentWorkspace?.repoPath ?? '未关联仓库'}
          </div>
        </div>

        {wsMenuOpen && (
          <div className="ws-menu" role="dialog" aria-label="工作区管理">
            <div className="ws-menu-head">
              <span>工作区</span>
              <button type="button" className="row-tool" onClick={() => setWsMenuOpen(false)}>
                ×
              </button>
            </div>
            <ul className="ws-menu-list">
              {workspaces.map((ws) => (
                <li key={ws.id}>
                  {wsBatch.selectMode && (
                    <input
                      type="checkbox"
                      className="batch-checkbox"
                      checked={wsBatch.selected.has(ws.id)}
                      onChange={() => wsBatch.toggle(ws.id)}
                      aria-label={`选择 ${ws.name}`}
                    />
                  )}
                  <button
                    type="button"
                    className={`ws-menu-item${ws.id === currentWorkspace?.id ? ' active' : ''}`}
                    onClick={() => {
                      if (wsBatch.selectMode) {
                        wsBatch.toggle(ws.id)
                      } else {
                        props.onSelectWorkspace(ws)
                        setWsMenuOpen(false)
                      }
                    }}
                  >
                    <span className="nm">{ws.name}</span>
                    <span className="ct">
                      {ws.mindmapCount ?? 0} 导图 · {ws.sessionCount ?? 0} 会话
                    </span>
                  </button>
                </li>
              ))}
              {workspaces.length === 0 && <li className="ws-menu-empty">还没有工作区</li>}
            </ul>
            <div className="ws-menu-create">
              <input
                ref={wsInputRef}
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void submitWorkspaceCreate()
                }}
                placeholder="新建工作区名称"
                aria-label="新建工作区名称"
              />
              <button type="button" onClick={() => void submitWorkspaceCreate()} disabled={!newWsName.trim() || creatingWorkspace}>
                新建
              </button>
            </div>
            <div className="ws-menu-actions">
              {currentWorkspace && !wsBatch.selectMode && (
                <>
                  <button
                    type="button"
                    className="row-tool"
                    onClick={() => {
                      startRename('workspace', currentWorkspace.id, currentWorkspace.name)
                      setWsMenuOpen(false)
                    }}
                  >
                    重命名当前
                  </button>
                  <button type="button" className="row-tool danger" onClick={() => props.onDeleteWorkspace(currentWorkspace)}>
                    删除当前
                  </button>
                </>
              )}
              {wsBatch.selectMode ? (
                <>
                  <button type="button" className="row-tool" onClick={() => (wsBatch.isAllSelected ? wsBatch.clearSelection() : wsBatch.selectAll())}>
                    {wsBatch.isAllSelected ? '取消全选' : '全选'}
                  </button>
                  <button type="button" className="row-tool danger" onClick={() => void batchDeleteWorkspaces()}>
                    批量删除（{wsBatch.selectedCount}）
                  </button>
                  <button type="button" className="row-tool" onClick={wsBatch.exit}>
                    退出
                  </button>
                </>
              ) : (
                workspaces.length > 0 && (
                  <button type="button" className="row-tool" onClick={wsBatch.enter}>
                    批量选择
                  </button>
                )
              )}
            </div>
          </div>
        )}

        <div className="side-scroll" ref={scrollRef}>
          {error && <p className="side-error" role="alert">{error}</p>}
          {!currentWorkspace ? (
            <div className="sidebar-empty">
              <p>选择或新建一个工作区开始</p>
              <button type="button" className="new-btn" onClick={() => setWsMenuOpen(true)}>
                ＋ 新建工作区
              </button>
            </div>
          ) : (
            <>
              {/* 导图 */}
              <div className="sec-head" id="group-maps">
                <span>导图</span>
                <span className="sec-tools">
                  <button type="button" className="sec-add" title="新建导图" aria-label="新建导图" onClick={() => setCreateKind(createKind === 'mindmap' ? null : 'mindmap')}>
                    ＋
                  </button>
                  <button type="button" className="sec-batch" title="批量操作" onClick={() => (mmBatch.selectMode ? mmBatch.exit() : mmBatch.enter())}>
                    {mmBatch.selectMode ? '退出' : '批量'}
                  </button>
                </span>
                <span className="n">{mindmaps.length}</span>
              </div>
              {mmBatch.selectMode && (
                <div className="side-batch">
                  <button type="button" onClick={() => (mmBatch.isAllSelected ? mmBatch.clearSelection() : mmBatch.selectAll())}>
                    {mmBatch.isAllSelected ? '取消全选' : '全选'}
                  </button>
                  <button type="button" className="danger" disabled={mmBatch.selectedCount === 0} onClick={() => void batchDeleteMindmaps()}>
                    删除（{mmBatch.selectedCount}）
                  </button>
                </div>
              )}
              <ul className="tree">
                {mindmaps.map((m) => (
                  <li key={m.id} className="side-row">
                    {mmBatch.selectMode && (
                      <input
                        type="checkbox"
                        className="batch-checkbox"
                        checked={mmBatch.selected.has(m.id)}
                        onChange={() => mmBatch.toggle(m.id)}
                        aria-label={`选择 ${m.name}`}
                      />
                    )}
                    {editing?.kind === 'mindmap' && editing.id === m.id ? (
                      renderRenameInput()
                    ) : (
                      <>
                        <button
                          type="button"
                          className="tree-item"
                          aria-current={currentMindmapId === m.id}
                          onClick={() => (mmBatch.selectMode ? mmBatch.toggle(m.id) : props.onOpenMindmap(m.id))}
                          title={m.name}
                        >
                          <span className="nm">{m.name}</span>
                          <span className="ct">{m.nodeCount ?? 0}</span>
                        </button>
                        <span className="row-tools">
                          <button type="button" title="重命名" aria-label={`重命名 ${m.name}`} onClick={() => startRename('mindmap', m.id, m.name)}>
                            ✎
                          </button>
                          <button type="button" className="danger" title="删除" aria-label={`删除 ${m.name}`} onClick={() => props.onDeleteMindmap(m)}>
                            ✕
                          </button>
                        </span>
                      </>
                    )}
                  </li>
                ))}
                {mindmaps.length === 0 && !createKind && <li className="side-hint">暂无导图</li>}
              </ul>
              {createKind === 'mindmap' && (
                <form
                  className="side-create"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void submitMindmapCreate()
                  }}
                >
                  <input
                    ref={mmInputRef}
                    value={mmName}
                    onChange={(e) => setMmName(e.target.value)}
                    placeholder="输入导图名称"
                    aria-label="输入导图名称"
                  />
                  <button type="submit" disabled={!mmName.trim()}>
                    新建
                  </button>
                </form>
              )}

              {/* 会话 */}
              <div className="sec-head" id="group-sessions">
                <span>会话</span>
                <span className="sec-tools">
                  <button type="button" className="sec-add" title="开始会话" aria-label="开始会话" onClick={() => setCreateKind(createKind === 'session' ? null : 'session')}>
                    ＋
                  </button>
                  <button type="button" className="sec-batch" title="批量操作" onClick={() => (ssBatch.selectMode ? ssBatch.exit() : ssBatch.enter())}>
                    {ssBatch.selectMode ? '退出' : '批量'}
                  </button>
                </span>
                <span className="n">{sessions.length}</span>
              </div>
              {ssBatch.selectMode && (
                <div className="side-batch">
                  <button type="button" onClick={() => (ssBatch.isAllSelected ? ssBatch.clearSelection() : ssBatch.selectAll())}>
                    {ssBatch.isAllSelected ? '取消全选' : '全选'}
                  </button>
                  <button type="button" className="danger" disabled={ssBatch.selectedCount === 0} onClick={() => void batchDeleteSessions()}>
                    删除（{ssBatch.selectedCount}）
                  </button>
                </div>
              )}
              <div className="sess-list">
                {sessions.map((s) => (
                  <div key={s.id} className="side-row">
                    {ssBatch.selectMode && (
                      <input
                        type="checkbox"
                        className="batch-checkbox"
                        checked={ssBatch.selected.has(s.id)}
                        onChange={() => ssBatch.toggle(s.id)}
                        aria-label={`选择 ${s.title}`}
                      />
                    )}
                    {editing?.kind === 'session' && editing.id === s.id ? (
                      renderRenameInput()
                    ) : (
                      <>
                        <button
                          type="button"
                          className="sess-item"
                          aria-current={activeSessionId === s.id}
                          title={`${s.title}${s.status === 'completed' ? '（已完成）' : ''}`}
                          onClick={() => (ssBatch.selectMode ? ssBatch.toggle(s.id) : props.onOpenSession(s.id))}
                        >
                          <span className="sess-line">
                            <span className="nm">{s.title}</span>
                            <span className="dt">{formatSessionDate(s.startedAt)}</span>
                          </span>
                        </button>
                        <span className="row-tools">
                          <button type="button" title="重命名" aria-label={`重命名 ${s.title}`} onClick={() => startRename('session', s.id, s.title)}>
                            ✎
                          </button>
                          <button type="button" className="danger" title="删除" aria-label={`删除 ${s.title}`} onClick={() => props.onDeleteSession(s)}>
                            ✕
                          </button>
                        </span>
                      </>
                    )}
                  </div>
                ))}
                {sessions.length === 0 && !createKind && <p className="side-hint">暂无会话</p>}
              </div>
              {createKind === 'session' && (
                <form
                  className="side-create"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void submitSessionCreate()
                  }}
                >
                  <input
                    ref={ssInputRef}
                    value={sessionTitle}
                    onChange={(e) => setSessionTitle(e.target.value)}
                    placeholder="输入会话标题"
                    aria-label="输入会话标题"
                  />
                  <button type="submit" disabled={!sessionTitle.trim()}>
                    开始
                  </button>
                </form>
              )}

              <div className="divider" />

              {/* 标签 */}
              <div className="sec-head" id="group-tags">
                <span>标签</span>
                <button type="button" className="sec-more" onClick={props.onOpenTags}>
                  全部
                </button>
                <span className="n">{tags.length}</span>
              </div>
              <div className="tag-cloud">
                {tags.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`tag${activeTagId === t.id ? ' on' : ''}`}
                    onClick={() => props.onOpenTag(t.id)}
                    title={`${t.name} · ${t.entryCount} 条`}
                  >
                    {t.name} <b>{t.entryCount}</b>
                  </button>
                ))}
                {tags.length === 0 && <span className="side-hint">暂无标签</span>}
              </div>

              <div className="divider" />

              {/* 最近提交 */}
              <div className="sec-head" id="group-commits">
                <span>最近提交</span>
                <span className="n">{commits.length}</span>
              </div>
              <ul className="commits">
                {commits.map((c) => (
                  <li key={c.hash} title={`${c.hash}\n${c.message}`}>
                    <span className="h">{c.hash.slice(0, 7)}</span>
                    <b>{commitFirstLine(c.message)}</b>
                    <em>{formatCommitTime(c.time)}</em>
                  </li>
                ))}
                {commits.length === 0 && (
                  <li className="commits-empty">{hasRepo ? '尚无提交' : '未关联仓库'}</li>
                )}
              </ul>
            </>
          )}
        </div>

        <div className="side-footer">
          <button
            className="new-btn"
            id="sideNewBtn"
            type="button"
            onClick={() => {
              if (!currentWorkspace) {
                setCreateKind('workspace')
                setWsMenuOpen(true)
                return
              }
              setCreateKind(createKind ? null : 'mindmap')
              window.requestAnimationFrame(() => mmInputRef.current?.focus())
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3v10M3 8h10" />
            </svg>
            新建
          </button>
          <div className="side-actions">
            <button className="side-action" onClick={props.onOpenSettings}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="8" cy="8" r="2.4" />
                <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1" />
              </svg>
              设置
            </button>
            <button className="side-action" onClick={props.onOpenSearch}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="7" cy="7" r="4.2" />
                <path d="m10.4 10.4 3 3" />
              </svg>
              搜索
            </button>
          </div>
          <div className="side-ver">{props.version ? `v${props.version}` : '后端未连接'}</div>
        </div>
      </div>

      {/* 折叠态 56px 图标轨 */}
      <div className="side-rail" aria-label="折叠侧边栏">
        <button className="rail-btn rail-expand" type="button" title="展开侧边栏" aria-label="展开侧边栏" onClick={props.onToggleCollapsed}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
            <path d="M6.5 3v10M8 6l2 2-2 2" />
          </svg>
        </button>
        <div className="rail-sep" />
        <button className="rail-btn" type="button" data-jump="group-maps" title="导图" aria-label="导图" onClick={() => showGroup('group-maps')}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="2.2" />
            <path d="M10.2 8h2.6M5.8 8H3.2M8 10.2v2.6M8 5.8V3.2" />
          </svg>
        </button>
        <button className="rail-btn" type="button" data-jump="group-sessions" title="会话" aria-label="会话" onClick={() => showGroup('group-sessions')}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 4.2h10v6.6H7.2L4.2 13v-2.2H3z" />
          </svg>
        </button>
        <button className="rail-btn" type="button" data-jump="group-tags" title="标签" aria-label="标签" onClick={() => showGroup('group-tags')}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3h5l5 5-5 5-5-5z" />
            <circle cx="5.6" cy="5.6" r=".8" />
          </svg>
        </button>
        <button className="rail-btn" type="button" data-jump="group-commits" title="最近提交" aria-label="最近提交" onClick={() => showGroup('group-commits')}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="5" cy="8" r="1.9" />
            <circle cx="11" cy="8" r="1.9" />
            <path d="M6.9 8h2.2M3.1 8H1.4M14.6 8h-1.7" />
          </svg>
        </button>
        <div className="rail-spacer" />
        <button
          className="rail-btn rail-add"
          type="button"
          title="新建导图"
          aria-label="新建导图"
          onClick={() => {
            props.onToggleCollapsed()
            window.requestAnimationFrame(() => mmInputRef.current?.focus())
          }}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 3v10M3 8h10" />
          </svg>
        </button>
        <button className="rail-btn" type="button" title="设置" aria-label="设置" onClick={props.onOpenSettings}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="2.4" />
            <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1" />
          </svg>
        </button>
      </div>
    </aside>
  )
}
