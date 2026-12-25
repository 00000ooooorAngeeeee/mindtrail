// 极简扁平侧栏（路线A：对齐 Antigravity 侧栏结构）：
// 顶部图标行（Logo / 折叠 / ← / → / 搜索）→ 通栏「＋ 新建项目」圆角白按钮 → 2 个轻量导航项（时间线 / AI 接入）
// → 中部扁平项目列表（已固定 / 最近，右键或悬停 ⋯ 管理）→ 底部固定「⚙ 设置」+ 主题切换。
// 折叠态为 56px 图标轨，展开与折叠条件渲染避免隐藏重复 DOM。
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Workspace } from '../../api/types'
import type { ShellView } from '../../components/WorkspaceHeader'
import type { SettingsTab } from '../settings/SettingsPanel'
import { ContextMenu, type ContextMenuItem } from '../../components/ContextMenu'
import {
  IconActiveGrid,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconMcp,
  IconMore,
  IconPencil,
  IconPin,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSidebarToggle,
  IconSort,
  IconTimeline,
  IconTrash,
} from '../../components/Icons'
import { focusLeftEditor } from '../../utils/renameBlur'
import { formatRelativeAge, partitionWorkspaces, type SidebarSortMode } from './sidebarState'
import './sidebar.css'

export interface SidebarProps {
  workspaces: Workspace[]
  currentWorkspace: Workspace | null
  view: ShellView
  settingsOpen: boolean
  settingsTab: SettingsTab
  pinnedIds: number[]
  sortMode: SidebarSortMode
  canGoBack: boolean
  canGoForward: boolean
  collapsed: boolean
  creatingWorkspace: boolean
  onToggleCollapsed: () => void
  onGoBack: () => void
  onGoForward: () => void
  onOpenSearch: () => void
  onGoHome: () => void
  onOpenTimeline: () => void
  onOpenMcp: () => void
  onOpenSettings: () => void
  onSelectWorkspace: (ws: Workspace) => void
  onCreateWorkspace: (name: string) => Promise<void>
  onRenameWorkspace: (ws: Workspace, name: string) => Promise<void>
  onDeleteWorkspace: (ws: Workspace) => void
  onTogglePinWorkspace: (id: number) => void
  onToggleSortMode: () => void
}

export function Sidebar(props: SidebarProps) {
  const {
    workspaces,
    currentWorkspace,
    view,
    settingsOpen,
    settingsTab,
    pinnedIds,
    sortMode,
    canGoBack,
    canGoForward,
    collapsed,
    creatingWorkspace,
  } = props

  const [createOpen, setCreateOpen] = useState(false)
  const [newWsName, setNewWsName] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: ContextMenuItem[]; label: string } | null>(null)

  const newWsInputRef = useRef<HTMLInputElement | null>(null)
  const focusAfterExpandRef = useRef(false)

  useEffect(() => {
    if (!createOpen) return
    const timer = window.setTimeout(() => newWsInputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [createOpen])

  useEffect(() => {
    if (!collapsed && focusAfterExpandRef.current) {
      focusAfterExpandRef.current = false
      setCreateOpen(true)
    }
  }, [collapsed])

  const { pinned, recent } = useMemo(
    () => partitionWorkspaces(workspaces, pinnedIds, sortMode),
    [workspaces, pinnedIds, sortMode],
  )

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds])

  const sortLabel =
    sortMode === 'recent' ? '当前按最近更新排序，点击按名称排序' : '当前按名称排序，点击按最近更新排序'

  const run = async (fn: () => Promise<void>) => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败')
    }
  }

  const submitCreate = async () => {
    const name = newWsName.trim()
    if (!name || creatingWorkspace) return
    await run(async () => {
      await props.onCreateWorkspace(name)
      setNewWsName('')
      setCreateOpen(false)
    })
  }

  const startRename = (ws: Workspace) => {
    setEditingId(ws.id)
    setDraft(ws.name)
  }

  const submitRename = async () => {
    if (editingId == null) return
    const target = workspaces.find((w) => w.id === editingId)
    const name = draft.trim()
    setEditingId(null)
    if (!target || !name || name === target.name) return
    await run(async () => {
      await props.onRenameWorkspace(target, name)
    })
  }

  const openProjectMenu = (x: number, y: number, ws: Workspace) => {
    const isPinned = pinnedSet.has(ws.id)
    const items: ContextMenuItem[] = [
      {
        label: isPinned ? '取消固定' : '固定到顶部',
        icon: <IconPin size={14} />,
        onClick: () => props.onTogglePinWorkspace(ws.id),
      },
      {
        label: '重命名',
        icon: <IconPencil size={14} />,
        onClick: () => startRename(ws),
      },
      { type: 'divider' },
      {
        label: '删除项目',
        icon: <IconTrash size={14} />,
        danger: true,
        onClick: () => props.onDeleteWorkspace(ws),
      },
    ]
    setContextMenu({ x, y, items, label: `${ws.name}操作菜单` })
  }

  const renderProjectRow = (ws: Workspace) => {
    const isActive = currentWorkspace?.id === ws.id
    const age = formatRelativeAge(ws.updatedAt)

    if (editingId === ws.id) {
      return (
        <div key={ws.id} className="side-proj-row is-editing">
          <span className="item-edit">
            <input
              className="side-rename"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitRename()
                else if (e.key === 'Escape') setEditingId(null)
              }}
              onBlur={(e) => {
                if (focusLeftEditor(e.relatedTarget)) setEditingId(null)
              }}
              autoFocus
              aria-label="重命名项目"
            />
            <button
              type="button"
              className="row-tool row-tool-icon"
              title="保存"
              aria-label="保存项目名称"
              onClick={() => void submitRename()}
            >
              <IconCheck size={13} />
            </button>
          </span>
        </div>
      )
    }

    return (
      <div
        key={ws.id}
        className={`side-proj-row${isActive ? ' is-active' : ''}`}
        onContextMenu={(e) => {
          e.preventDefault()
          e.stopPropagation()
          openProjectMenu(e.clientX, e.clientY, ws)
        }}
      >
        <button
          type="button"
          className="side-proj-item"
          aria-current={isActive ? 'true' : undefined}
          title={ws.repoPath ? `${ws.name}\n${ws.repoPath}` : ws.name}
          onClick={() => props.onSelectWorkspace(ws)}
        >
          <span className="nm">{ws.name}</span>
          <span className="side-proj-meta" aria-hidden="true">
            {isActive ? (
              <span className="side-active-mark">
                <IconActiveGrid size={12} />
              </span>
            ) : age ? (
              <span className="age">{age}</span>
            ) : null}
          </span>
        </button>
        <button
          type="button"
          className="side-proj-more"
          aria-label={`更多操作：${ws.name}`}
          title="更多操作"
          onClick={(e) => {
            e.stopPropagation()
            const rect = e.currentTarget.getBoundingClientRect()
            openProjectMenu(rect.right - 4, rect.bottom + 4, ws)
          }}
        >
          <IconMore size={13} />
        </button>
      </div>
    )
  }

  const renderSortBtn = () => (
    <button
      type="button"
      className="side-sort-btn"
      aria-label="切换项目排序"
      title={sortLabel}
      onClick={props.onToggleSortMode}
    >
      <IconSort size={13} />
    </button>
  )

  return (
    <aside className={`sidebar${collapsed ? ' collapsed' : ''}`} aria-label="项目侧边栏">
      {collapsed ? (
        <div className="side-rail" aria-label="折叠侧边栏">
          <button
            className="rail-btn rail-expand"
            type="button"
            title="展开侧边栏"
            aria-label="展开侧边栏"
            onClick={props.onToggleCollapsed}
          >
            <IconSidebarToggle size={16} />
          </button>
          <div className="rail-sep" />
          <button
            className="rail-btn rail-add"
            type="button"
            title="新建项目"
            aria-label="新建项目"
            onClick={() => {
              focusAfterExpandRef.current = true
              props.onToggleCollapsed()
            }}
          >
            <IconPlus size={15} />
          </button>
          <button
            className="rail-btn"
            type="button"
            title="搜索"
            aria-label="搜索或打开命令面板"
            onClick={props.onOpenSearch}
          >
            <IconSearch size={16} />
          </button>
          <button
            className="rail-btn"
            type="button"
            title="时间线"
            aria-label="时间线"
            disabled={!currentWorkspace}
            onClick={props.onOpenTimeline}
          >
            <IconTimeline size={16} />
          </button>
          <button
            className="rail-btn"
            type="button"
            title="AI 接入"
            aria-label="AI 接入"
            onClick={props.onOpenMcp}
          >
            <IconMcp size={16} />
          </button>
          <div className="rail-spacer" />
          <button
            className="rail-btn"
            type="button"
            title="设置"
            aria-label="设置"
            onClick={props.onOpenSettings}
          >
            <IconSettings size={16} />
          </button>
        </div>
      ) : (
        <div className="side-full">
          <div className="side-top-bar">
            <button
              type="button"
              className="side-logo-btn"
              title="思迹 · 返回当前项目画布"
              aria-label="思迹返回画布"
              onClick={props.onGoHome}
            >
              <span className="logo side-logo" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
            </button>
            <div className="side-top-icons">
              <button
                type="button"
                className="side-icon-btn"
                id="collapseBtn"
                title="收起侧边栏"
                aria-label="收起侧边栏"
                onClick={props.onToggleCollapsed}
              >
                <IconSidebarToggle size={15} />
              </button>
              <button
                type="button"
                className="side-icon-btn"
                title="后退"
                aria-label="后退"
                disabled={!canGoBack}
                onClick={props.onGoBack}
              >
                <IconArrowLeft size={15} />
              </button>
              <button
                type="button"
                className="side-icon-btn"
                title="前进"
                aria-label="前进"
                disabled={!canGoForward}
                onClick={props.onGoForward}
              >
                <IconArrowRight size={15} />
              </button>
              <button
                type="button"
                className="side-icon-btn"
                id="searchBtn"
                title="搜索"
                aria-label="搜索或打开命令面板"
                onClick={props.onOpenSearch}
              >
                <IconSearch size={15} />
              </button>
            </div>
          </div>

          <div className="side-primary-wrap">
            <button
              type="button"
              className="side-new-pill"
              id="sideNewBtn"
              aria-expanded={createOpen}
              onClick={() => setCreateOpen((v) => !v)}
            >
              <IconPlus size={14} />
              <span>新建项目</span>
            </button>
            {createOpen && (
              <form
                className="side-create-inline"
                onSubmit={(e) => {
                  e.preventDefault()
                  void submitCreate()
                }}
              >
                <input
                  ref={newWsInputRef}
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setCreateOpen(false)
                      setNewWsName('')
                    }
                  }}
                  placeholder="输入项目名称"
                  aria-label="输入项目名称"
                />
                <button type="submit" disabled={!newWsName.trim() || creatingWorkspace}>
                  创建
                </button>
              </form>
            )}
          </div>

          <nav className="side-nav" aria-label="快捷入口">
            <button
              type="button"
              className="side-nav-item"
              aria-current={view === 'session' ? 'page' : undefined}
              disabled={!currentWorkspace}
              onClick={props.onOpenTimeline}
            >
              <IconTimeline size={15} />
              <span>时间线</span>
            </button>
            <button
              type="button"
              className="side-nav-item"
              aria-current={settingsOpen && settingsTab === 'mcp' ? 'page' : undefined}
              onClick={props.onOpenMcp}
            >
              <IconMcp size={15} />
              <span>AI 接入</span>
            </button>
          </nav>

          <div className="side-scroll">
            {error && (
              <p className="side-error" role="alert">
                {error}
              </p>
            )}
            {workspaces.length === 0 ? (
              <div className="sidebar-empty">
                <p>还没有项目</p>
                <button type="button" className="side-empty-btn" onClick={() => setCreateOpen(true)}>
                  新建第一个项目
                </button>
              </div>
            ) : (
              <>
                {pinned.length > 0 && (
                  <section className="side-group" aria-label="已固定项目">
                    <div className="side-group-head">
                      <span>已固定</span>
                      {renderSortBtn()}
                    </div>
                    <div className="side-proj-list">{pinned.map(renderProjectRow)}</div>
                  </section>
                )}

                <section className="side-group" aria-label="最近项目">
                  <div className="side-group-head">
                    <span>最近</span>
                    {pinned.length === 0 && renderSortBtn()}
                  </div>
                  <div className="side-proj-list">
                    {recent.map(renderProjectRow)}
                    {recent.length === 0 && <p className="side-hint">全部项目已固定</p>}
                  </div>
                </section>
              </>
            )}
          </div>

          <div className="side-footer">
            <button
              type="button"
              className="side-footer-settings"
              aria-current={settingsOpen && settingsTab !== 'mcp' ? 'page' : undefined}
              onClick={props.onOpenSettings}
            >
              <IconSettings size={15} />
              <span>设置</span>
            </button>
          </div>
        </div>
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
    </aside>
  )
}
