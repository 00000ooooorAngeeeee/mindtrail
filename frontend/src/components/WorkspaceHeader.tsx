// 紧凑工作区头：面包屑 + 导图/会话切换浮层 + 视图级操作。
// 搜索已上移至侧栏顶部图标行，顶部右侧不再重复放置搜索按钮。
import { useEffect, useRef, useState } from 'react'
import type { Mindmap, Session, Workspace } from '../api/types'
import { formatSessionDate } from '../features/sidebar/commitTime'
import { focusLeftEditor } from '../utils/renameBlur'
import {
  IconCheck,
  IconChevronDown,
  IconMindmap,
  IconPencil,
  IconPlus,
  IconTimeline,
  IconTrash,
} from './Icons'
import './workspace-header.css'

export type ShellView = 'welcome' | 'overview' | 'mindmap' | 'session'

export interface HeaderSwitcherSignal {
  kind: 'mindmap' | 'session'
  seq: number
}

export interface WorkspaceHeaderProps {
  workspace: Workspace | null
  view: ShellView
  title: string
  meta: string | null
  onNewNode?: () => void
  onNewMindmap?: () => void
  /** 跳转「时间线」 */
  onOpenTimeline?: () => void
  /** 顶部 `[ 画布 | 时间线 ]` 切换或点击面包屑项目名返回画布 */
  onOpenCanvas?: () => void
  /** 会话视图：关闭当前会话标签（兼容旧签名）。 */
  onCloseSession?: () => void
  /** 分屏/窄屏抽屉开关（CSS 仅在对应断点显现）。 */
  onToggleSidebarDrawer?: () => void
  onToggleInspectorDrawer?: () => void
  /** 导图切换器数据源与动作 */
  mindmaps?: Mindmap[]
  currentMindmapId?: number | null
  onSelectMindmap?: (id: number) => void
  onCreateMindmap?: (name: string) => Promise<void>
  onRenameMindmap?: (m: Mindmap, name: string) => Promise<void>
  onDeleteMindmap?: (m: Mindmap) => void
  /** 会话切换器数据源与动作 */
  sessions?: Session[]
  currentSessionId?: number | null
  onSelectSession?: (id: number) => void
  onCreateSession?: (title: string) => Promise<void>
  onRenameSession?: (s: Session, title: string) => Promise<void>
  onDeleteSession?: (s: Session) => void
  /** 外部请求打开导图/会话切换浮层并聚焦新建输入框 */
  switcherSignal?: HeaderSwitcherSignal | null
}

type SwitcherKind = 'mindmap' | 'session' | null
type EditingItem = { kind: 'mindmap' | 'session'; id: number } | null

export function WorkspaceHeader({
  workspace,
  view,
  title,
  meta,
  onNewNode,
  onNewMindmap,
  onOpenTimeline,
  onOpenCanvas,
  onCloseSession,
  onToggleSidebarDrawer,
  onToggleInspectorDrawer,
  mindmaps = [],
  currentMindmapId = null,
  onSelectMindmap,
  onCreateMindmap,
  onRenameMindmap,
  onDeleteMindmap,
  sessions = [],
  currentSessionId = null,
  onSelectSession,
  onCreateSession,
  onRenameSession,
  onDeleteSession,
  switcherSignal = null,
}: WorkspaceHeaderProps) {
  const isMindmap = view === 'mindmap'
  const isSession = view === 'session'
  const hasBreadcrumbSwitcher = Boolean(workspace) && (isMindmap || isSession)

  const [openMenu, setOpenMenu] = useState<SwitcherKind>(null)
  const [newName, setNewName] = useState('')
  const [editing, setEditing] = useState<EditingItem>(null)
  const [draft, setDraft] = useState('')
  const [menuError, setMenuError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const switcherRef = useRef<HTMLDivElement | null>(null)
  const createInputRef = useRef<HTMLInputElement | null>(null)

  // 切换工作区或视图时关闭浮层并重置草稿
  useEffect(() => {
    setOpenMenu(null)
    setEditing(null)
    setNewName('')
    setMenuError(null)
  }, [workspace?.id, view])

  // 外部信号：打开对应浮层并聚焦新建输入框
  useEffect(() => {
    if (!switcherSignal) return
    setOpenMenu(switcherSignal.kind)
    setEditing(null)
    setMenuError(null)
    const timer = window.setTimeout(() => createInputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [switcherSignal])

  // Escape 与点击外部关闭浮层
  useEffect(() => {
    if (!openMenu) return
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (switcherRef.current && !switcherRef.current.contains(target)) {
        setOpenMenu(null)
        setEditing(null)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editing) setEditing(null)
        else setOpenMenu(null)
      }
    }
    // 捕获阶段监听：防止 React Flow 底层 d3-zoom 在画布 mousedown 上调用 stopImmediatePropagation 阻断外部点击收起
    document.addEventListener('mousedown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [openMenu, editing])

  const submitCreate = async () => {
    const trimmed = newName.trim()
    if (!trimmed || submitting) return
    setMenuError(null)
    setSubmitting(true)
    try {
      if (openMenu === 'mindmap' && onCreateMindmap) {
        await onCreateMindmap(trimmed)
      } else if (openMenu === 'session' && onCreateSession) {
        await onCreateSession(trimmed)
      }
      setNewName('')
      setOpenMenu(null)
    } catch (e) {
      setMenuError(e instanceof Error ? e.message : '创建失败')
    } finally {
      setSubmitting(false)
    }
  }

  const submitRename = async () => {
    if (!editing) return
    const trimmed = draft.trim()
    const target = editing
    setEditing(null)
    if (!trimmed) return
    setMenuError(null)
    try {
      if (target.kind === 'mindmap' && onRenameMindmap) {
        const m = mindmaps.find((x) => x.id === target.id)
        if (m && m.name !== trimmed) await onRenameMindmap(m, trimmed)
      } else if (target.kind === 'session' && onRenameSession) {
        const s = sessions.find((x) => x.id === target.id)
        if (s && s.title !== trimmed) await onRenameSession(s, trimmed)
      }
    } catch (e) {
      setMenuError(e instanceof Error ? e.message : '重命名失败')
    }
  }

  const renderMenu = () => {
    if (!openMenu || !workspace) return null
    const isMmMenu = openMenu === 'mindmap'
    return (
      <div
        className="header-switcher-menu"
        role="dialog"
        aria-label={isMmMenu ? '切换或新建导图' : '切换或新建会话'}
      >
        <div className="header-switcher-head">
          <span>{isMmMenu ? '导图' : '会话'}</span>
          <span className="n">{isMmMenu ? mindmaps.length : sessions.length}</span>
        </div>
        {menuError && (
          <p className="header-switcher-error" role="alert">
            {menuError}
          </p>
        )}
        <ul className="header-switcher-list">
          {isMmMenu ? (
            <>
              {mindmaps.map((m) => (
                <li key={m.id} className={`header-switcher-row${currentMindmapId === m.id ? ' is-current' : ''}`}>
                  {editing?.kind === 'mindmap' && editing.id === m.id ? (
                    <span className="item-edit">
                      <input
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void submitRename()
                          else if (e.key === 'Escape') {
                            e.stopPropagation()
                            setEditing(null)
                          }
                        }}
                        onBlur={(e) => {
                          if (focusLeftEditor(e.relatedTarget)) setEditing(null)
                        }}
                        autoFocus
                        aria-label="重命名导图"
                      />
                      <button
                        type="button"
                        className="header-icon-btn"
                        title="保存"
                        aria-label="保存名称"
                        onClick={() => void submitRename()}
                      >
                        <IconCheck size={13} />
                      </button>
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="header-switcher-item"
                        aria-current={currentMindmapId === m.id ? 'true' : undefined}
                        onClick={() => {
                          onSelectMindmap?.(m.id)
                          setOpenMenu(null)
                        }}
                      >
                        <span className="nm">{m.name}</span>
                        <span className="ct">{m.nodeCount ?? 0} 节点</span>
                      </button>
                      {(onRenameMindmap || onDeleteMindmap) && (
                        <span className="header-switcher-actions">
                          {onRenameMindmap && (
                            <button
                              type="button"
                              className="header-icon-btn"
                              title="重命名"
                              aria-label={`重命名 ${m.name}`}
                              onClick={() => {
                                setEditing({ kind: 'mindmap', id: m.id })
                                setDraft(m.name)
                              }}
                            >
                              <IconPencil size={13} />
                            </button>
                          )}
                          {onDeleteMindmap && (
                            <button
                              type="button"
                              className="header-icon-btn danger"
                              title="删除"
                              aria-label={`删除 ${m.name}`}
                              onClick={() => {
                                onDeleteMindmap(m)
                                setOpenMenu(null)
                              }}
                            >
                              <IconTrash size={13} />
                            </button>
                          )}
                        </span>
                      )}
                    </>
                  )}
                </li>
              ))}
              {mindmaps.length === 0 && <li className="header-switcher-empty">还没有导图</li>}
            </>
          ) : (
            <>
              {sessions.map((s) => (
                <li key={s.id} className={`header-switcher-row${currentSessionId === s.id ? ' is-current' : ''}`}>
                  {editing?.kind === 'session' && editing.id === s.id ? (
                    <span className="item-edit">
                      <input
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void submitRename()
                          else if (e.key === 'Escape') {
                            e.stopPropagation()
                            setEditing(null)
                          }
                        }}
                        onBlur={(e) => {
                          if (focusLeftEditor(e.relatedTarget)) setEditing(null)
                        }}
                        autoFocus
                        aria-label="重命名会话"
                      />
                      <button
                        type="button"
                        className="header-icon-btn"
                        title="保存"
                        aria-label="保存名称"
                        onClick={() => void submitRename()}
                      >
                        <IconCheck size={13} />
                      </button>
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="header-switcher-item"
                        aria-current={currentSessionId === s.id ? 'true' : undefined}
                        onClick={() => {
                          onSelectSession?.(s.id)
                          setOpenMenu(null)
                        }}
                      >
                        <span className="nm">{s.title}</span>
                        <span className="ct">
                          {s.entryCount ?? 0} 条 · {formatSessionDate(s.startedAt)}
                        </span>
                      </button>
                      {(onRenameSession || onDeleteSession) && (
                        <span className="header-switcher-actions">
                          {onRenameSession && (
                            <button
                              type="button"
                              className="header-icon-btn"
                              title="重命名"
                              aria-label={`重命名 ${s.title}`}
                              onClick={() => {
                                setEditing({ kind: 'session', id: s.id })
                                setDraft(s.title)
                              }}
                            >
                              <IconPencil size={13} />
                            </button>
                          )}
                          {onDeleteSession && (
                            <button
                              type="button"
                              className="header-icon-btn danger"
                              title="删除"
                              aria-label={`删除 ${s.title}`}
                              onClick={() => {
                                onDeleteSession(s)
                                setOpenMenu(null)
                              }}
                            >
                              <IconTrash size={13} />
                            </button>
                          )}
                        </span>
                      )}
                    </>
                  )}
                </li>
              ))}
              {sessions.length === 0 && <li className="header-switcher-empty">还没有会话</li>}
            </>
          )}
        </ul>
        <form
          className="header-switcher-create"
          onSubmit={(e) => {
            e.preventDefault()
            void submitCreate()
          }}
        >
          <input
            ref={createInputRef}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={isMmMenu ? '输入导图名称' : '输入会话标题'}
            aria-label={isMmMenu ? '输入导图名称' : '输入会话标题'}
          />
          <button type="submit" disabled={!newName.trim() || submitting}>
            {isMmMenu ? '新建' : '开始'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className={`workspace${isMindmap ? ' is-compact' : ''}`}>
      <div className="ws-left">
        {onToggleSidebarDrawer && (
          <button
            type="button"
            className="chip drawer-btn drawer-sidebar-btn"
            aria-label="打开侧边栏"
            onClick={onToggleSidebarDrawer}
          >
            侧栏
          </button>
        )}
        {hasBreadcrumbSwitcher ? (
          <div className="ws-inline">
            <div className="crumbs">
              <button
                type="button"
                className="crumb-ws-btn"
                title={workspace ? `返回「${workspace.name}」画布` : undefined}
                onClick={() => (onOpenCanvas ?? onCloseSession)?.()}
              >
                {workspace?.name ?? '未选择工作区'}
              </button>
              <span>/</span>
            </div>
            <div className="header-switcher-anchor" ref={switcherRef}>
              <button
                type="button"
                className="header-switcher-btn"
                aria-haspopup="dialog"
                aria-expanded={openMenu === (isMindmap ? 'mindmap' : 'session')}
                onClick={() => {
                  const target: SwitcherKind = isMindmap ? 'mindmap' : 'session'
                  setOpenMenu((cur) => (cur === target ? null : target))
                  setEditing(null)
                  setMenuError(null)
                }}
              >
                <h1 className="ws-inline-title">{title}</h1>
                <IconChevronDown size={13} />
              </button>
              {renderMenu()}
            </div>
            {meta && <span className="ws-meta">{meta}</span>}
          </div>
        ) : (
          <div className="ws-inline header-switcher-anchor" ref={switcherRef}>
            <h1 className="ws-inline-title">{title}</h1>
            {meta && <span className="ws-meta">{meta}</span>}
            {renderMenu()}
          </div>
        )}
      </div>
      <div className="ws-right">
        {isMindmap && onToggleInspectorDrawer && (
          <button
            type="button"
            className="chip drawer-btn drawer-inspector-btn"
            aria-label="打开节点详情"
            onClick={onToggleInspectorDrawer}
          >
            详情
          </button>
        )}
        {view === 'mindmap' && (
          <button className="primary" id="addNodeBtn" type="button" onClick={onNewNode}>
            <IconPlus size={13} />
            <span>新建节点</span>
          </button>
        )}
        {view === 'overview' && (
          <button
            className="primary"
            type="button"
            onClick={() => {
              if (onNewMindmap) {
                onNewMindmap()
              } else {
                setOpenMenu('mindmap')
                window.setTimeout(() => createInputRef.current?.focus(), 0)
              }
            }}
          >
            <IconPlus size={13} />
            <span>新建导图</span>
          </button>
        )}
        {workspace && (onOpenCanvas || onOpenTimeline) && (
          <nav className="ws-view-switch" aria-label="切换画布与时间线">
            <button
              type="button"
              className={`ws-view-btn${isMindmap ? ' active' : ''}`}
              aria-pressed={isMindmap}
              onClick={() => (onOpenCanvas ?? onCloseSession)?.()}
            >
              <IconMindmap size={13} />
              <span>画布</span>
            </button>
            <button
              type="button"
              className={`ws-view-btn${isSession ? ' active' : ''}`}
              aria-pressed={isSession}
              onClick={() => onOpenTimeline?.()}
            >
              <IconTimeline size={13} />
              <span>时间线</span>
            </button>
          </nav>
        )}
      </div>
    </div>
  )
}
