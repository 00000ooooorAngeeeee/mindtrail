// 应用壳层（界面原型 02「办公静音版」严格实装，docs/prototypes/2026-11-22-ui/index.html）：
// 40px 顶栏 → 纸面 .app（60px 工作区头 + 三栏 body + 72px 快速记录条）。
// 三栏 = 248px 侧栏（可折叠 56px 轨道）| 画布/视图列 | 300px 节点详情检视栏（仅导图视图）。
// 导图视图的中间列与检视栏由 MindMapEditor 负责（检视栏经 portal 填充），本文件持有导航与数据索引。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from './store/useAppStore'
import { useSettingsStore } from './store/useSettingsStore'
import { useKeymap } from './utils/useKeymap'
import { deleteWithUndo } from './utils/undoDelete'
import { getSession } from './api/sessions'
import { createMindmap, deleteMindmap, renameMindmap, batchDeleteMindmaps } from './api/mindmaps'
import { createSession, deleteSession, updateSession, batchDeleteSessions } from './api/sessions'
import { addEntry } from './api/entries'
import type { Mindmap, Session, Workspace } from './api/types'
import { MindMapEditor, type MindMapEditorHandle, type MindMapViewState } from './features/mindmap/MindMapEditor'
import { PAGE_SIZE, SessionView } from './features/session/SessionView'
import { SearchOverlay, type SearchNavigateTarget } from './features/search/SearchOverlay'
import { SettingsPanel } from './features/settings/SettingsPanel'
import { Sidebar, type SidebarCreateSignal } from './features/sidebar/Sidebar'
import { TagSection } from './features/tag/TagSection'
import { WorkspaceOverview } from './features/workspace/WorkspaceOverview'
import { useWorkspaceIndex } from './features/workspace/useWorkspaceIndex'
import { Toaster } from './components/Toaster'
import { TopBar } from './components/TopBar'
import { WorkspaceHeader, type ShellView } from './components/WorkspaceHeader'
import { QuickRecordBar, type QuickRecordInput, type QuickRecordResult } from './components/QuickRecordBar'
import './App.css'

/** 多会话并行视图（v1.1 P1）标签：会话 + 跳转定位参数（打开瞬间有效）。 */
interface SessionTab {
  sessionId: number
  title: string
  page?: number
  entryId?: number
}

/** 删除撤销窗口内的本地乐观移除（Sidebar 列表过滤用；到期真删或撤销恢复后清空）。 */
type PendingSet = Set<number>

export default function App() {
  const { health, workspaces, loading, creating, error, load, create, rename, remove, removeBatch } = useAppStore()

  const [open, setOpen] = useState<Workspace | null>(null)
  const [openMindmapId, setOpenMindmapId] = useState<number | null>(null)
  const [sessionTabs, setSessionTabs] = useState<SessionTab[]>([])
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null)
  /** 最近一次打开的会话（关闭标签/进入导图后仍作为「本次会话」纸张带数据源）。 */
  const [lastSessionId, setLastSessionId] = useState<number | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [mindmapHighlight, setMindmapHighlight] = useState<string | null>(null)
  const [tagsViewWs, setTagsViewWs] = useState<Workspace | null>(null)
  const [activeTagId, setActiveTagId] = useState<number | null>(null)
  const [tagFocusSignal, setTagFocusSignal] = useState(0)
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('trailmind.sidebarCollapsed') === '1'
    } catch {
      return false
    }
  })
  const [createSignal, setCreateSignal] = useState<SidebarCreateSignal | null>(null)
  const [mindmapView, setMindmapView] = useState<MindMapViewState | null>(null)
  const [sessionEntryCount, setSessionEntryCount] = useState(0)
  /** 快速记录写入后自增：导图纸张带 / 会话视图据此刷新。 */
  const [recordSignal, setRecordSignal] = useState(0)
  const [inspectorSlot, setInspectorSlot] = useState<HTMLElement | null>(null)
  const [pendingWsDelete, setPendingWsDelete] = useState<PendingSet>(() => new Set())
  const [pendingMmDelete, setPendingMmDelete] = useState<PendingSet>(() => new Set())
  const [pendingSsDelete, setPendingSsDelete] = useState<PendingSet>(() => new Set())

  const mmRef = useRef<MindMapEditorHandle | null>(null)
  const captureInputRef = useRef<HTMLInputElement>(null)

  const index = useWorkspaceIndex(open)
  const visibleWorkspaces = workspaces.filter((w) => !pendingWsDelete.has(w.id))

  const mindmaps = useMemo(() => index.mindmaps.filter((m) => !pendingMmDelete.has(m.id)), [index.mindmaps, pendingMmDelete])
  const sessions = useMemo(() => index.sessions.filter((s) => !pendingSsDelete.has(s.id)), [index.sessions, pendingSsDelete])

  // 启动加载工作区列表与设置（主题跟随系统时监听系统变化）
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    const store = useSettingsStore.getState()
    void store.load()
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => useSettingsStore.getState().applyForSystemPreference(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // 当前解析主题（顶栏按钮文案 + 切换依据）；设置 store 写入 data-theme 后同步
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  )
  useEffect(() => {
    const el = document.documentElement
    const obs = new MutationObserver(() => setResolvedTheme(el.dataset.theme === 'dark' ? 'dark' : 'light'))
    obs.observe(el, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])
  const toggleTheme = useCallback(() => {
    void useSettingsStore.getState().setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
  }, [resolvedTheme])

  // 快捷键：Ctrl+K 搜索、Ctrl+, 设置、Ctrl+E 聚焦快速记录（v1.2 P2 可自定义 keymap）
  const { matches } = useKeymap()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matches('globalSearch', e)) {
        e.preventDefault()
        setSearchOpen(true)
      } else if (matches('openSettings', e)) {
        e.preventDefault()
        setSettingsOpen((v) => !v)
      } else if (matches('focusQuickRecord', e)) {
        e.preventDefault()
        captureInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [matches])

  // 侧栏折叠持久化
  useEffect(() => {
    try {
      window.localStorage.setItem('trailmind.sidebarCollapsed', sidebarCollapsed ? '1' : '0')
    } catch {
      /* localStorage 不可用时静默忽略 */
    }
  }, [sidebarCollapsed])

  const showSessionTabs = sessionTabs.length > 0 && !settingsOpen && openMindmapId == null && tagsViewWs == null

  const view: ShellView = !open
    ? settingsOpen
      ? 'settings'
      : 'welcome'
    : settingsOpen
      ? 'settings'
      : openMindmapId != null
        ? 'mindmap'
        : tagsViewWs
          ? 'tags'
          : showSessionTabs
            ? 'session'
            : 'overview'

  /** 本次会话：激活标签 > 最近打开 > 工作区最新会话（「本次会话」纸张带与快速记录共用）。 */
  const currentSessionId =
    (showSessionTabs ? activeSessionId : null) ??
    lastSessionId ??
    sessions.find((s) => s.status === 'active')?.id ??
    sessions[0]?.id ??
    null
  const activeSession = sessionTabs.find((t) => t.sessionId === activeSessionId)
  const currentSession = activeSession ?? sessions.find((s) => s.id === currentSessionId) ?? null

  const viewTitle = settingsOpen
    ? '设置'
    : view === 'mindmap'
      ? index.mindmaps.find((m) => m.id === openMindmapId)?.name ?? '导图'
      : view === 'session'
        ? currentSession?.title ?? '会话'
        : view === 'tags'
          ? '标签'
          : view === 'overview'
            ? '工作区总览'
            : '开始'

  const viewMeta = (() => {
    if (view === 'mindmap') return mindmapView ? `${mindmapView.nodeCount} 个节点 · ${mindmapView.entryCount} 条记录` : '加载中…'
    if (view === 'session') return `${sessionEntryCount} 条记录`
    if (view === 'tags') return `${index.tags.length} 个标签`
    if (view === 'overview') return `${mindmaps.length} 张导图 · ${sessions.length} 个会话`
    return null
  })()

  /** 60px 工作区头标题：总览显示工作区名，其余与顶栏当前视图名一致。 */
  const headerTitle = view === 'overview' ? open?.name ?? '工作区' : viewTitle

  // ---------- 会话标签 ----------

  const openSessionTab = useCallback((sessionId: number, jump?: { page?: number; entryId?: number }) => {
    setOpenMindmapId(null)
    setTagsViewWs(null)
    setSettingsOpen(false)
    setActiveSessionId(sessionId)
    setLastSessionId(sessionId)
    setSessionEntryCount(0)
    setSessionTabs((prev) => {
      const exists = prev.some((t) => t.sessionId === sessionId)
      if (exists) {
        return prev.map((t) =>
          t.sessionId === sessionId
            ? { ...t, page: jump?.page ?? t.page, entryId: jump?.entryId ?? t.entryId }
            : t,
        )
      }
      return [...prev, { sessionId, title: `会话 #${sessionId}`, page: jump?.page, entryId: jump?.entryId }]
    })
    getSession(sessionId, 1, 1)
      .then((s) => {
        setSessionTabs((cur) => cur.map((t) => (t.sessionId === sessionId ? { ...t, title: s.title } : t)))
      })
      .catch(() => {
        /* 标题拉取失败保留占位标题 */
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const closeSessionTab = useCallback((sessionId: number) => {
    setSessionTabs((prev) => {
      const next = prev.filter((t) => t.sessionId !== sessionId)
      setActiveSessionId((cur) => {
        if (cur !== sessionId) return cur
        if (next.length === 0) return null
        const idx = prev.findIndex((t) => t.sessionId === sessionId)
        return next[Math.max(0, idx - 1)].sessionId
      })
      return next
    })
  }, [])

  const closeAllSessionTabs = useCallback(() => {
    setSessionTabs([])
    setActiveSessionId(null)
  }, [])

  // 侧栏会话重命名后同步标签标题
  useEffect(() => {
    setSessionTabs((prev) =>
      prev.map((t) => {
        const s = index.sessions.find((x) => x.id === t.sessionId)
        return s && s.title !== t.title ? { ...t, title: s.title } : t
      }),
    )
  }, [index.sessions])

  // ---------- 导航 ----------

  const handleSearchNavigate = useCallback(
    (t: SearchNavigateTarget) => {
      setSearchOpen(false)
      setOpen(workspaces.find((w) => w.id === t.workspaceId) ?? null)
      setSettingsOpen(false)
      setMindmapHighlight(null)
      setTagsViewWs(null)
      if (t.kind === 'mindmap') {
        setMindmapHighlight(t.nodeId)
        setOpenMindmapId(t.mindmapId)
      } else if (t.kind === 'entry') {
        openSessionTab(t.sessionId, { page: Math.floor((t.seq - 1) / PAGE_SIZE) + 1, entryId: t.entryId })
      } else {
        openSessionTab(t.sessionId)
      }
    },
    [workspaces, openSessionTab],
  )

  const handleOpenSessionEntry = useCallback(
    (sessionId: number, entryId: number, seq: number) => {
      openSessionTab(sessionId, { page: Math.floor((seq - 1) / PAGE_SIZE) + 1, entryId })
    },
    [openSessionTab],
  )

  const handleOpenMindmapNode = useCallback(
    (workspaceId: number, mindmapId: number, nodeId: string) => {
      setOpen(workspaces.find((w) => w.id === workspaceId) ?? null)
      setTagsViewWs(null)
      setSettingsOpen(false)
      setMindmapHighlight(nodeId)
      setOpenMindmapId(mindmapId)
    },
    [workspaces],
  )

  const handleBrowseTags = useCallback(() => {
    setSearchOpen(false)
    setOpenMindmapId(null)
    const target = open ?? (workspaces.length > 0 ? workspaces[0] : null)
    if (target) {
      setOpen(target)
      setTagsViewWs(target)
      setActiveTagId(null)
      setTagFocusSignal((s) => s + 1)
    }
  }, [open, workspaces])

  // ---------- 工作区 ----------

  const handleCreateWorkspace = async (name: string) => {
    const before = new Set(useAppStore.getState().workspaces.map((w) => w.id))
    await create(name)
    const created = useAppStore.getState().workspaces.find((w) => !before.has(w.id))
    if (created) {
      setOpen(created)
      setOpenMindmapId(null)
      setTagsViewWs(null)
      setSettingsOpen(false)
      setMindmapHighlight(null)
      closeAllSessionTabs()
      setLastSessionId(null)
      setMindmapView(null)
    }
  }

  const handleRenameWorkspace = async (ws: Workspace, name: string) => {
    await rename(ws.id, name)
    if (open?.id === ws.id) setOpen((prev) => (prev ? { ...prev, name } : prev))
  }

  const handleDeleteWorkspace = (ws: Workspace) => {
    deleteWithUndo({
      label: `工作区「${ws.name}」`,
      performDelete: async () => {
        await remove(ws.id)
        setPendingWsDelete((prev) => {
          const next = new Set(prev)
          next.delete(ws.id)
          return next
        })
      },
      optimisticRemove: () => setPendingWsDelete((prev) => new Set(prev).add(ws.id)),
      optimisticRestore: () =>
        setPendingWsDelete((prev) => {
          const next = new Set(prev)
          next.delete(ws.id)
          return next
        }),
    })
    if (open?.id === ws.id) {
      setOpen(null)
      closeAllSessionTabs()
      setOpenMindmapId(null)
      setTagsViewWs(null)
      setLastSessionId(null)
      setMindmapView(null)
    }
  }

  const handleBatchDeleteWorkspaces = async (ids: number[]) => {
    await removeBatch(ids)
    if (open && ids.includes(open.id)) {
      setOpen(null)
      closeAllSessionTabs()
      setOpenMindmapId(null)
      setTagsViewWs(null)
      setLastSessionId(null)
      setMindmapView(null)
    }
  }

  const handleSelectWorkspace = (ws: Workspace) => {
    setOpen(ws)
    setOpenMindmapId(null)
    setTagsViewWs(null)
    setSettingsOpen(false)
    setActiveTagId(null)
    setMindmapHighlight(null)
    closeAllSessionTabs()
    setLastSessionId(null)
    setMindmapView(null)
    setSessionEntryCount(0)
  }

  // ---------- 导图 ----------

  const handleOpenMindmap = (id: number) => {
    setTagsViewWs(null)
    setSettingsOpen(false)
    setMindmapHighlight(null)
    setOpenMindmapId(id)
    setMindmapView(null)
  }

  const createMindmapAction = async (name: string) => {
    if (!open) return
    await createMindmap(open.id, name)
    await index.reloadMindmaps()
  }

  const renameMindmapAction = async (m: Mindmap, name: string) => {
    await renameMindmap(m.id, name)
    await index.reloadMindmaps()
  }

  const deleteMindmapAction = (m: Mindmap) => {
    deleteWithUndo({
      label: `导图「${m.name}」`,
      performDelete: async () => {
        await deleteMindmap(m.id)
        setPendingMmDelete((prev) => {
          const next = new Set(prev)
          next.delete(m.id)
          return next
        })
        await index.reloadMindmaps()
        if (openMindmapId === m.id) setOpenMindmapId(null)
      },
      optimisticRemove: () => setPendingMmDelete((prev) => new Set(prev).add(m.id)),
      optimisticRestore: () => {
        setPendingMmDelete((prev) => {
          const next = new Set(prev)
          next.delete(m.id)
          return next
        })
        void index.reloadMindmaps()
      },
    })
  }

  // ---------- 会话 ----------

  const createSessionAction = async (title: string) => {
    if (!open) return
    const created = await createSession(open.id, { title })
    await index.reloadSessions()
    setLastSessionId(created.id)
  }

  const batchDeleteMindmapAction = async (ids: number[]) => {
    await batchDeleteMindmaps(ids)
    await index.reloadMindmaps()
    if (openMindmapId != null && ids.includes(openMindmapId)) setOpenMindmapId(null)
  }

  const batchDeleteSessionAction = async (ids: number[]) => {
    await batchDeleteSessions(ids)
    await index.reloadSessions()
    const activeId = activeSessionId
    if (activeId != null && ids.includes(activeId)) closeSessionTab(activeId)
    if (lastSessionId != null && ids.includes(lastSessionId)) setLastSessionId(null)
  }

  const renameSessionAction = async (s: Session, title: string) => {
    await updateSession(s.id, { title })
    await index.reloadSessions()
  }

  const deleteSessionAction = (s: Session) => {
    deleteWithUndo({
      label: `会话「${s.title}」`,
      performDelete: async () => {
        await deleteSession(s.id)
        setPendingSsDelete((prev) => {
          const next = new Set(prev)
          next.delete(s.id)
          return next
        })
        await index.reloadSessions()
        if (activeSessionId === s.id) closeSessionTab(s.id)
        if (lastSessionId === s.id) setLastSessionId(null)
        if (currentSessionId === s.id) setSessionEntryCount(0)
      },
      optimisticRemove: () => setPendingSsDelete((prev) => new Set(prev).add(s.id)),
      optimisticRestore: () => {
        setPendingSsDelete((prev) => {
          const next = new Set(prev)
          next.delete(s.id)
          return next
        })
        void index.reloadSessions()
      },
    })
  }

  // ---------- 标签 / 搜索 ----------

  const handleOpenTags = (tagId: number | null = null) => {
    if (!open) return
    setSettingsOpen(false)
    setOpenMindmapId(null)
    setTagsViewWs(open)
    setActiveTagId(tagId)
  }

  // ---------- 快速记录 ----------

  const handleRecord = useCallback(
    async ({ type, contentMd }: QuickRecordInput): Promise<QuickRecordResult> => {
      if (currentSessionId == null) {
        return { ok: false, message: '先开始一次会话后才能记录' }
      }
      try {
        const entry = await addEntry(currentSessionId, { type, contentMd })
        let nodeText: string | null = null
        if (openMindmapId != null && mmRef.current) {
          nodeText = await mmRef.current.linkEntryToSelected(entry.id)
        }
        setRecordSignal((s) => s + 1)
        void index.reloadSessions()
        return { ok: true, message: nodeText ? `已记录到「${nodeText}」` : '已记录' }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : '记录失败' }
      }
    },
    [currentSessionId, openMindmapId, index],
  )

  const captureDisabledReason = !open
    ? '先选择一个工作区'
    : currentSessionId == null
      ? '先开始一次会话后才能记录'
      : null

  const handleMindmapViewState = useCallback((s: MindMapViewState) => {
    setMindmapView((prev) =>
      prev &&
      prev.mode === s.mode &&
      prev.nodeCount === s.nodeCount &&
      prev.dirty === s.dirty &&
      prev.saving === s.saving &&
      prev.entryCount === s.entryCount &&
      prev.sessionId === s.sessionId
        ? prev
        : s,
    )
  }, [])

  const requestCreate = (kind: SidebarCreateSignal['kind']) => {
    setCreateSignal((prev) => ({ kind, seq: (prev?.seq ?? 0) + 1 }))
  }

  const settingsBack = () => {
    setSettingsOpen(false)
  }

  return (
    <div className="desktop">
      <TopBar viewTitle={viewTitle} workspaceName={open?.name ?? null} theme={resolvedTheme} onToggleTheme={toggleTheme} />

      {searchOpen && (
        <SearchOverlay onClose={() => setSearchOpen(false)} onNavigate={handleSearchNavigate} onBrowseTags={handleBrowseTags} />
      )}

      {error && (
        <div className="app-error" role="alert">
          {error}
        </div>
      )}

      <div
        className={`app${view === 'settings' ? ' settings-view' : ''}`}
        data-mode={mindmapView?.mode ?? 'tree'}
        data-sidebar={sidebarCollapsed ? 'collapsed' : 'expanded'}
      >
        <WorkspaceHeader
          workspace={open}
          view={view}
          title={headerTitle}
          meta={viewMeta}
          mode={mindmapView?.mode ?? 'tree'}
          onModeChange={(m) => mmRef.current?.requestMode(m)}
          onNewNode={() => mmRef.current?.addNode()}
          onNewMindmap={() => requestCreate('mindmap')}
          onSearch={() => setSearchOpen(true)}
          repoPath={open?.repoPath ?? null}
          repoBranch={index.branch}
          onRepoClick={() => setSettingsOpen(true)}
          onBack={settingsBack}
          onCloseSession={() => {
            if (activeSessionId != null) closeSessionTab(activeSessionId)
          }}
        />

        <div className={`body${view === 'mindmap' ? '' : ' flat'}`}>
          <Sidebar
            workspaces={visibleWorkspaces}
            currentWorkspace={open}
            mindmaps={mindmaps}
            sessions={sessions}
            tags={index.tags}
            commits={index.commits}
            hasRepo={Boolean(open?.repoPath)}
            currentMindmapId={openMindmapId}
            activeSessionId={activeSessionId ?? currentSessionId}
            activeTagId={activeTagId}
            collapsed={sidebarCollapsed}
            creatingWorkspace={creating}
            createSignal={createSignal}
            onToggleCollapsed={() => setSidebarCollapsed((v) => !v)}
            onSelectWorkspace={handleSelectWorkspace}
            onCreateWorkspace={handleCreateWorkspace}
            onRenameWorkspace={handleRenameWorkspace}
            onDeleteWorkspace={handleDeleteWorkspace}
            onBatchDeleteWorkspaces={handleBatchDeleteWorkspaces}
            onOpenMindmap={handleOpenMindmap}
            onOpenSession={openSessionTab}
            onOpenTags={() => handleOpenTags(null)}
            onOpenTag={(tagId) => handleOpenTags(tagId)}
            onCreateMindmap={createMindmapAction}
            onRenameMindmap={renameMindmapAction}
            onDeleteMindmap={deleteMindmapAction}
            onBatchDeleteMindmaps={batchDeleteMindmapAction}
            onCreateSession={createSessionAction}
            onRenameSession={renameSessionAction}
            onDeleteSession={deleteSessionAction}
            onBatchDeleteSessions={batchDeleteSessionAction}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenSearch={() => setSearchOpen(true)}
            version={health?.version ?? null}
          />

          <main className={`main-col${view === 'mindmap' ? ' canvas-col' : ''}`}>
            {view === 'mindmap' && openMindmapId != null ? (
              <MindMapEditor
                ref={mmRef}
                mindmapId={openMindmapId}
                highlightNodeId={mindmapHighlight}
                inspectorSlot={inspectorSlot}
                sessionId={currentSessionId}
                recordSignal={recordSignal}
                repoPath={open?.repoPath ?? null}
                onOpenEntry={handleOpenSessionEntry}
                onOpenSession={(sessionId) => openSessionTab(sessionId)}
                onStartSession={() => requestCreate('session')}
                onViewState={handleMindmapViewState}
              />
            ) : view === 'session' ? (
              <div className="session-tabs-area">
                <div className="session-tabs" role="tablist" aria-label="打开的会话">
                  {sessionTabs.map((t) => (
                    <div key={t.sessionId} className={`session-tab${t.sessionId === activeSessionId ? ' active' : ''}`}>
                      <button
                        role="tab"
                        aria-label={t.title}
                        aria-selected={t.sessionId === activeSessionId}
                        className="session-tab-title"
                        title={t.title}
                        onClick={() => {
                          setActiveSessionId(t.sessionId)
                          setLastSessionId(t.sessionId)
                          setSessionEntryCount(0)
                        }}
                      >
                        {t.title}
                      </button>
                      <button className="session-tab-close" aria-label={`关闭 ${t.title}`} onClick={() => closeSessionTab(t.sessionId)}>
                        ×
                      </button>
                    </div>
                  ))}
                  <button className="session-tab-new" aria-label="打开更多会话" onClick={() => requestCreate('session')}>
                    ＋
                  </button>
                </div>
                {sessionTabs.map((t) => (
                  <div
                    key={t.sessionId}
                    role="tabpanel"
                    className="session-tab-pane"
                    style={{ display: t.sessionId === activeSessionId ? undefined : 'none' }}
                  >
                    <SessionView
                      sessionId={t.sessionId}
                      initialPage={t.page}
                      initialHighlightEntryId={t.entryId}
                      onOpenMindmapNode={handleOpenMindmapNode}
                      refreshSignal={recordSignal}
                      onEntryCountChange={t.sessionId === activeSessionId ? setSessionEntryCount : undefined}
                    />
                  </div>
                ))}
              </div>
            ) : view === 'tags' && tagsViewWs ? (
              <div className="view-page tag-view-wrap">
                <div className={`tag-section-anchor${tagFocusSignal ? ' tag-section-flash' : ''}`}>
                  <TagSection ws={tagsViewWs} onOpenSessionEntry={handleOpenSessionEntry} initialTagId={activeTagId ?? undefined} />
                </div>
              </div>
            ) : view === 'settings' ? (
              <div className="view-page">
                <SettingsPanel onBack={settingsBack} />
              </div>
            ) : view === 'overview' && open ? (
              <WorkspaceOverview
                ws={open}
                mindmaps={mindmaps}
                sessions={sessions}
                tags={index.tags}
                onNewMindmap={() => requestCreate('mindmap')}
                onNewSession={() => requestCreate('session')}
                onOpenMindmap={handleOpenMindmap}
                onOpenSession={openSessionTab}
                onOpenTags={() => handleOpenTags(null)}
              />
            ) : (
              <section className="workspace-welcome">
                <p className="muted">
                  {loading
                    ? '加载中…'
                    : visibleWorkspaces.length === 0
                      ? '在左侧新建一个工作区开始，或从已有工作区进入。'
                      : '从左侧选择一个工作区进入。'}
                </p>
              </section>
            )}
          </main>

          {view === 'mindmap' && <aside className="inspector" ref={setInspectorSlot} aria-label="节点详情" />}
        </div>

        {view !== 'settings' && (
          <QuickRecordBar inputRef={captureInputRef} disabledReason={captureDisabledReason} onSubmit={handleRecord} />
        )}
      </div>

      <Toaster />
    </div>
  )
}
