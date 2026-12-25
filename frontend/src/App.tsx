// 应用壳层（路线A精修版：Antigravity 极简扁平侧栏 + 面包屑导图/会话切换器 + 顶部仓库浮层 + 无标签轻盈版）。
// 浏览器态贴边铺满无 .titlebar；Wails 桌面壳态保留 frameless 拖拽顶栏与窗口按钮。
// 三栏 = 248px 扁平侧栏（可折叠 56px 轨道）| 画布/视图列 | 300px 节点详情检视栏（仅导图视图）。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from './store/useAppStore'
import { useSettingsStore } from './store/useSettingsStore'
import { fetchHealth } from './api/health'
import { subscribeLiveEvents } from './api/events'
import { deleteWithUndo } from './utils/undoDelete'
import { createMindmap, deleteMindmap, renameMindmap } from './api/mindmaps'
import { createSession, deleteSession, updateSession } from './api/sessions'
import { addEntry } from './api/entries'
import type { Mindmap, Session, Workspace } from './api/types'
import { MindMapEditor, type MindMapEditorHandle, type MindMapViewState } from './features/mindmap/MindMapEditor'
import { PAGE_SIZE, SessionView } from './features/session/SessionView'
import { SearchOverlay, type SearchNavigateTarget } from './features/search/SearchOverlay'
import { SettingsPanel, type SettingsTab } from './features/settings/SettingsPanel'
import { Sidebar } from './features/sidebar/Sidebar'
import {
  EMPTY_NAV_HISTORY,
  canGoBack,
  canGoForward,
  loadPinnedWorkspaceIds,
  loadSidebarSort,
  pushNav,
  replaceNav,
  savePinnedWorkspaceIds,
  saveSidebarSort,
  stepBack,
  stepForward,
  togglePinnedWorkspaceId,
  type NavEntry,
  type NavHistory,
  type SidebarSortMode,
} from './features/sidebar/sidebarState'
import { WorkspaceOverview } from './features/workspace/WorkspaceOverview'
import { useWorkspaceIndex } from './features/workspace/useWorkspaceIndex'
import { TopBar } from './components/TopBar'
import { WorkspaceHeader, type HeaderSwitcherSignal, type ShellView } from './components/WorkspaceHeader'
import { QuickRecordBar, type QuickRecordInput, type QuickRecordResult } from './components/QuickRecordBar'
import { StatusPill } from './components/StatusPill'
import './App.css'

/** 会话定位跳转参数（从搜索/导图卡片进入特定条目时使用）。 */
interface SessionJump {
  sessionId: number
  page?: number
  entryId?: number
}

/** 删除撤销窗口内的本地乐观移除。 */
type PendingSet = Set<number>

function pickDefaultMindmap(wsId: number, list: Mindmap[]): Mindmap | null {
  if (list.length === 0) return null
  let savedMmId: number | null = null
  try {
    const raw = window.localStorage.getItem(`trailmind.lastMindmap.${wsId}`)
    if (raw && /^\d+$/.test(raw)) savedMmId = Number(raw)
  } catch {
    /* ignore */
  }
  return (savedMmId != null ? list.find((m) => m.id === savedMmId) : null) ?? list[0]
}

export default function App() {
  const { health, workspaces, loading, creating, error, load, create, rename, remove } = useAppStore()
  const hasWindowRuntime = typeof window !== 'undefined' && Boolean(window.runtime?.WindowMinimise)

  const [open, setOpen] = useState<Workspace | null>(null)
  const [openMindmapId, setOpenMindmapId] = useState<number | null>(null)
  const [sessionViewOpen, setSessionViewOpen] = useState(false)
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null)
  const [sessionJump, setSessionJump] = useState<SessionJump | null>(null)
  /** 最近一次打开的会话（回到画布后仍作为「本次会话」纸张带数据源）。 */
  const [lastSessionId, setLastSessionId] = useState<number | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general')
  const [mindmapHighlight, setMindmapHighlight] = useState<string | null>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('trailmind.sidebarCollapsed') === '1'
    } catch {
      return false
    }
  })
  const [pinnedWsIds, setPinnedWsIds] = useState<number[]>(loadPinnedWorkspaceIds)
  const [sidebarSort, setSidebarSort] = useState<SidebarSortMode>(loadSidebarSort)
  const [navHistory, setNavHistory] = useState<NavHistory>(EMPTY_NAV_HISTORY)
  const [drawerSidebarOpen, setDrawerSidebarOpen] = useState(false)
  const [drawerInspectorOpen, setDrawerInspectorOpen] = useState(false)
  const [switcherSignal, setSwitcherSignal] = useState<HeaderSwitcherSignal | null>(null)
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
  // 启动自动恢复开关：仅在目标工作区索引完全就绪（loadedWsId === open.id）后才选中其默认导图，彻底防串台。
  const autoOpenedWsRef = useRef(false)
  const autoOpenedMmForWsRef = useRef<number | null>(null)
  const navRestoringRef = useRef(false)
  const pendingReplaceNavRef = useRef(false)

  const index = useWorkspaceIndex(open)
  const visibleWorkspaces = workspaces.filter((w) => !pendingWsDelete.has(w.id))

  const mindmaps = useMemo(() => index.mindmaps.filter((m) => !pendingMmDelete.has(m.id)), [index.mindmaps, pendingMmDelete])
  const sessions = useMemo(() => index.sessions.filter((s) => !pendingSsDelete.has(s.id)), [index.sessions, pendingSsDelete])

  // 持久化侧栏固定与排序偏好
  useEffect(() => {
    savePinnedWorkspaceIds(pinnedWsIds)
  }, [pinnedWsIds])

  useEffect(() => {
    saveSidebarSort(sidebarSort)
  }, [sidebarSort])

  // 窗口拉宽超出断点时自动关闭抽屉状态，防止残余遮罩挡住页面
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 1320) setDrawerInspectorOpen(false)
      if (window.innerWidth > 1080) setDrawerSidebarOpen(false)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // 启动自动选中上次（或首个）工作区
  useEffect(() => {
    if (autoOpenedWsRef.current || open || loading || visibleWorkspaces.length === 0) return
    autoOpenedWsRef.current = true
    let savedId: number | null = null
    try {
      const raw = window.localStorage.getItem('trailmind.lastWorkspaceId')
      if (raw && /^\d+$/.test(raw)) savedId = Number(raw)
    } catch {
      /* ignore */
    }
    const target = (savedId != null ? visibleWorkspaces.find((w) => w.id === savedId) : null) ?? visibleWorkspaces[0]
    if (target) setOpen(target)
  }, [loading, open, visibleWorkspaces])

  // 选中工作区且该工作区索引已同步加载完成后，自动打开上次（或首个）导图；绝不使用上一个工作区的缓存列表
  useEffect(() => {
    if (!open || autoOpenedMmForWsRef.current === open.id) return
    if (index.loadedWsId !== open.id) return
    if (openMindmapId != null || sessionViewOpen || settingsOpen) {
      autoOpenedMmForWsRef.current = open.id
      return
    }
    autoOpenedMmForWsRef.current = open.id
    const target = pickDefaultMindmap(open.id, mindmaps)
    if (target) {
      pendingReplaceNavRef.current = true
      setOpenMindmapId(target.id)
    }
  }, [open, index.loadedWsId, mindmaps, openMindmapId, sessionViewOpen, settingsOpen])

  // 记住上次打开的工作区与导图（仅当当前导图确属当前工作区时才持久化，防止串写 localStorage）
  useEffect(() => {
    if (!open) return
    try {
      window.localStorage.setItem('trailmind.lastWorkspaceId', String(open.id))
    } catch {
      /* ignore */
    }
  }, [open])

  useEffect(() => {
    if (!open || openMindmapId == null || index.loadedWsId !== open.id) return
    if (!mindmaps.some((m) => m.id === openMindmapId)) return
    try {
      window.localStorage.setItem(`trailmind.lastMindmap.${open.id}`, String(openMindmapId))
    } catch {
      /* ignore */
    }
  }, [open, openMindmapId, index.loadedWsId, mindmaps])

  // 订阅 SSE：Agent 通过 MCP 自动创建会话或追加记录时，实时刷新侧栏会话列表与计数
  useEffect(() => {
    if (!open) return
    const wsId = open.id
    return subscribeLiveEvents((ev) => {
      if (ev.kind === 'session' && (ev.workspaceId == null || ev.workspaceId === wsId)) {
        void index.reloadSessions()
      }
    })
  }, [open, index])

  // 启动加载工作区列表与设置
  useEffect(() => {
    void load()
  }, [load])

  // 后端启动比 Vite 慢时，首次加载失败后每 2s 轮询 /api/v1/health，就绪即自动重拉。
  useEffect(() => {
    if (!error || health != null) return
    let cancelled = false
    let retries = 0
    const MAX_RETRIES = 10
    const timer = window.setInterval(() => {
      if (cancelled || retries >= MAX_RETRIES) {
        window.clearInterval(timer)
        return
      }
      retries++
      void fetchHealth()
        .then(() => {
          if (cancelled) return
          window.clearInterval(timer)
          void load()
          void useSettingsStore.getState().load()
        })
        .catch(() => {
          /* 继续等待后端启动 */
        })
    }, 2000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [error, health, load])

  useEffect(() => {
    const store = useSettingsStore.getState()
    void store.load()
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => useSettingsStore.getState().applyForSystemPreference(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // 当前解析主题（侧栏主题图标与切换依据）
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

  // 侧栏折叠持久化
  useEffect(() => {
    try {
      window.localStorage.setItem('trailmind.sidebarCollapsed', sidebarCollapsed ? '1' : '0')
    } catch {
      /* localStorage 不可用时静默忽略 */
    }
  }, [sidebarCollapsed])

  const showSessionView = sessionViewOpen && activeSessionId != null && openMindmapId == null

  const view: ShellView = !open
    ? 'welcome'
    : openMindmapId != null
      ? 'mindmap'
      : showSessionView
        ? 'session'
        : 'overview'

  const showInspector = view === 'mindmap' && Boolean(mindmapView?.hasSelectedNode)
  useEffect(() => {
    if (!showInspector) setDrawerInspectorOpen(false)
  }, [showInspector])

  /** 本次会话：当前打开 > 最近打开 > 工作区最新会话（「本次会话」纸张带、快速记录与时间线入口共用）。 */
  const currentSessionId =
    (showSessionView ? activeSessionId : null) ??
    lastSessionId ??
    sessions.find((s) => s.status === 'active')?.id ??
    sessions[0]?.id ??
    null
  const currentSession = sessions.find((s) => s.id === currentSessionId) ?? null

  const viewTitle =
    view === 'mindmap'
      ? index.mindmaps.find((m) => m.id === openMindmapId)?.name ?? '导图'
      : view === 'session'
        ? currentSession?.title ?? '会话'
        : view === 'overview'
          ? open?.name ?? '项目'
          : '开始'

  const viewMeta = (() => {
    if (view === 'mindmap') return mindmapView ? `${mindmapView.nodeCount} 个节点 · ${mindmapView.entryCount} 条记录` : '加载中…'
    if (view === 'session') return `${sessionEntryCount} 条记录`
    if (view === 'overview') return `${mindmaps.length} 张导图 · ${sessions.length} 个会话`
    return null
  })()

  // ---------- 导航历史记录 ----------

  useEffect(() => {
    if (loading) return
    if (navRestoringRef.current) {
      navRestoringRef.current = false
      return
    }
    const entry: NavEntry = {
      workspaceId: open?.id ?? null,
      view,
      mindmapId: view === 'mindmap' ? openMindmapId : null,
      sessionId: view === 'session' ? activeSessionId : null,
    }
    if (view === 'welcome' && visibleWorkspaces.length > 0) return
    setNavHistory((prev) => {
      if (pendingReplaceNavRef.current) {
        pendingReplaceNavRef.current = false
        return replaceNav(prev, entry)
      }
      return pushNav(prev, entry)
    })
  }, [loading, open?.id, view, openMindmapId, activeSessionId, visibleWorkspaces.length])

  // ---------- 单会话视图 ----------

  const openSession = useCallback((sessionId: number, jump?: { page?: number; entryId?: number }) => {
    setOpenMindmapId(null)
    setSettingsOpen(false)
    setDrawerSidebarOpen(false)
    setActiveSessionId(sessionId)
    setLastSessionId(sessionId)
    setSessionJump(jump ? { sessionId, page: jump.page, entryId: jump.entryId } : null)
    setSessionViewOpen(true)
    setSessionEntryCount(0)
  }, [])

  const closeSessionView = useCallback(() => {
    setSessionViewOpen(false)
    setSessionJump(null)
  }, [])

  // ---------- 历史前进 / 后退 ----------

  const applyNavEntry = useCallback(
    (entry: NavEntry) => {
      navRestoringRef.current = true
      const ws = entry.workspaceId != null ? workspaces.find((w) => w.id === entry.workspaceId) ?? null : null
      autoOpenedMmForWsRef.current = ws ? ws.id : null
      setOpen(ws)
      setMindmapHighlight(null)
      setDrawerSidebarOpen(false)
      setDrawerInspectorOpen(false)
      setSettingsOpen(false)

      if (!ws || entry.view === 'welcome' || entry.view === 'overview') {
        setOpenMindmapId(null)
        closeSessionView()
        return
      }

      if (entry.view === 'mindmap' && entry.mindmapId != null) {
        if (view !== 'mindmap' || openMindmapId !== entry.mindmapId) setMindmapView(null)
        closeSessionView()
        setOpenMindmapId(entry.mindmapId)
        return
      }

      if (entry.view === 'session' && entry.sessionId != null) {
        openSession(entry.sessionId)
      }
    },
    [workspaces, closeSessionView, openSession, view, openMindmapId],
  )

  const handleNavBack = useCallback(() => {
    const res = stepBack(navHistory)
    if (!res.entry) return
    setNavHistory(res.history)
    applyNavEntry(res.entry)
  }, [navHistory, applyNavEntry])

  const handleNavForward = useCallback(() => {
    const res = stepForward(navHistory)
    if (!res.entry) return
    setNavHistory(res.history)
    applyNavEntry(res.entry)
  }, [navHistory, applyNavEntry])

  // ---------- 导航 ----------

  const requestSwitcher = useCallback((kind: HeaderSwitcherSignal['kind']) => {
    setSwitcherSignal((prev) => ({ kind, seq: (prev?.seq ?? 0) + 1 }))
  }, [])

  const handleSearchNavigate = useCallback(
    (t: SearchNavigateTarget) => {
      setSearchOpen(false)
      const targetWs = workspaces.find((w) => w.id === t.workspaceId) ?? null
      autoOpenedMmForWsRef.current = targetWs ? targetWs.id : null
      setOpen(targetWs)
      setSettingsOpen(false)
      setMindmapHighlight(null)
      if (t.kind === 'mindmap') {
        setMindmapHighlight(t.nodeId)
        setOpenMindmapId(t.mindmapId)
      } else if (t.kind === 'entry') {
        openSession(t.sessionId, { page: Math.floor((t.seq - 1) / PAGE_SIZE) + 1, entryId: t.entryId })
      } else {
        openSession(t.sessionId)
      }
    },
    [workspaces, openSession],
  )

  const handleOpenSessionEntry = useCallback(
    (sessionId: number, entryId: number, seq: number) => {
      openSession(sessionId, { page: Math.floor((seq - 1) / PAGE_SIZE) + 1, entryId })
    },
    [openSession],
  )

  const handleOpenMindmapNode = useCallback(
    (workspaceId: number, mindmapId: number, nodeId: string) => {
      const targetWs = workspaces.find((w) => w.id === workspaceId) ?? null
      autoOpenedMmForWsRef.current = targetWs ? targetWs.id : null
      setOpen(targetWs)
      setSettingsOpen(false)
      setMindmapHighlight(nodeId)
      setOpenMindmapId(mindmapId)
    },
    [workspaces],
  )

  /** 零门槛隐形记录流：存在活跃会话则直接复用，否则静默新建一条默认记录流。 */
  const ensureActiveSession = useCallback(async (): Promise<number | null> => {
    if (!open) return null
    const existing =
      (currentSession && currentSession.status === 'active' ? currentSession : null) ??
      sessions.find((s) => s.status === 'active') ??
      null
    if (existing) return existing.id
    const created = await createSession(open.id, { title: `${open.name} · 记录流` })
    setLastSessionId(created.id)
    void index.reloadSessions()
    return created.id
  }, [open, currentSession, sessions, index])

  const handleOpenTimeline = useCallback(() => {
    if (!open) return
    setDrawerSidebarOpen(false)
    if (currentSessionId != null) {
      openSession(currentSessionId)
      return
    }
    void ensureActiveSession().then((sid) => {
      if (sid != null) openSession(sid)
    })
  }, [open, currentSessionId, openSession, ensureActiveSession])

  const handleOpenSettings = useCallback(() => {
    setDrawerSidebarOpen(false)
    setSettingsTab('general')
    setSettingsOpen(true)
  }, [])

  const handleOpenMcp = useCallback(() => {
    setDrawerSidebarOpen(false)
    setSettingsTab('mcp')
    setSettingsOpen(true)
  }, [])

  // Logo 点击：返回当前项目的主导图画布（已在当前导图时不动 mindmapView，防止顶栏永久卡在「加载中…」）
  const handleGoHome = useCallback(() => {
    if (!open) return
    setDrawerSidebarOpen(false)
    setSettingsOpen(false)
    closeSessionView()
    if (index.loadedWsId === open.id) {
      const target = pickDefaultMindmap(open.id, mindmaps)
      if (target) {
        autoOpenedMmForWsRef.current = open.id
        if (view === 'mindmap' && openMindmapId === target.id) return
        setMindmapHighlight(null)
        setOpenMindmapId(target.id)
        setMindmapView(null)
      } else {
        setOpenMindmapId(null)
      }
    } else {
      autoOpenedMmForWsRef.current = null
      setOpenMindmapId(null)
    }
  }, [open, index.loadedWsId, mindmaps, view, openMindmapId, closeSessionView])

  // ---------- 工作区 ----------

  const handleCreateWorkspace = async (name: string) => {
    const before = new Set(useAppStore.getState().workspaces.map((w) => w.id))
    await create(name)
    const created = useAppStore.getState().workspaces.find((w) => !before.has(w.id))
    if (created) {
      autoOpenedMmForWsRef.current = created.id
      setOpen(created)
      setSettingsOpen(false)
      setMindmapHighlight(null)
      closeSessionView()
      setActiveSessionId(null)
      setLastSessionId(null)
      setMindmapView(null)
      setDrawerSidebarOpen(false)
      try {
        const mm = await createMindmap(created.id, '主导图')
        setOpenMindmapId(mm.id)
      } catch {
        setOpenMindmapId(null)
      }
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
        setPinnedWsIds((prev) => prev.filter((id) => id !== ws.id))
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
      closeSessionView()
      setActiveSessionId(null)
      setOpenMindmapId(null)
      setLastSessionId(null)
      setMindmapView(null)
    }
  }

  const handleTogglePinWorkspace = useCallback((id: number) => {
    setPinnedWsIds((prev) => togglePinnedWorkspaceId(prev, id))
  }, [])

  const handleToggleSortMode = useCallback(() => {
    setSidebarSort((prev) => (prev === 'recent' ? 'name' : 'recent'))
  }, [])

  const handleSelectWorkspace = (ws: Workspace) => {
    setDrawerSidebarOpen(false)
    if (open?.id === ws.id) {
      handleGoHome()
      return
    }
    autoOpenedMmForWsRef.current = null
    setOpen(ws)
    setOpenMindmapId(null)
    setSettingsOpen(false)
    setMindmapHighlight(null)
    closeSessionView()
    setActiveSessionId(null)
    setLastSessionId(null)
    setMindmapView(null)
    setSessionEntryCount(0)
  }

  // ---------- 导图 ----------

  const handleOpenMindmap = (id: number) => {
    setSettingsOpen(false)
    setMindmapHighlight(null)
    if (view !== 'mindmap' || openMindmapId !== id) setMindmapView(null)
    setOpenMindmapId(id)
  }

  const createMindmapAction = async (name: string) => {
    if (!open) return
    const created = await createMindmap(open.id, name)
    await index.reloadMindmaps()
    handleOpenMindmap(created.id)
  }

  const renameMindmapAction = async (m: Mindmap, name: string) => {
    await renameMindmap(m.id, name)
    await index.reloadMindmaps()
  }

  const deleteMindmapAction = (m: Mindmap) => {
    const wasCurrent = openMindmapId === m.id
    const nextTarget = mindmaps.find((x) => x.id !== m.id) ?? null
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
        setOpenMindmapId((cur) => (cur === m.id ? (nextTarget?.id ?? null) : cur))
      },
      optimisticRemove: () => {
        setPendingMmDelete((prev) => new Set(prev).add(m.id))
        if (wasCurrent) {
          setMindmapHighlight(null)
          setMindmapView(null)
          setOpenMindmapId(nextTarget ? nextTarget.id : null)
        }
      },
      optimisticRestore: () => {
        setPendingMmDelete((prev) => {
          const next = new Set(prev)
          next.delete(m.id)
          return next
        })
        if (wasCurrent) {
          setMindmapView(null)
          setOpenMindmapId(m.id)
        }
        void index.reloadMindmaps()
      },
    })
  }

  // ---------- 会话 ----------

  const createSessionAction = async (title: string) => {
    if (!open) return
    const created = await createSession(open.id, { title })
    await index.reloadSessions()
    openSession(created.id)
  }

  const renameSessionAction = async (s: Session, title: string) => {
    await updateSession(s.id, { title })
    await index.reloadSessions()
  }

  const deleteSessionAction = (s: Session) => {
    const wasCurrent = activeSessionId === s.id
    const nextSession = sessions.find((x) => x.id !== s.id) ?? null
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
        setActiveSessionId((cur) => (cur === s.id ? (nextSession?.id ?? null) : cur))
        setLastSessionId((cur) => (cur === s.id ? (nextSession?.id ?? null) : cur))
        if (currentSessionId === s.id) setSessionEntryCount(0)
      },
      optimisticRemove: () => {
        setPendingSsDelete((prev) => new Set(prev).add(s.id))
        if (wasCurrent) {
          if (nextSession) {
            openSession(nextSession.id)
          } else {
            closeSessionView()
            setActiveSessionId(null)
          }
        }
        if (lastSessionId === s.id) setLastSessionId(nextSession?.id ?? null)
      },
      optimisticRestore: () => {
        setPendingSsDelete((prev) => {
          const next = new Set(prev)
          next.delete(s.id)
          return next
        })
        if (wasCurrent) openSession(s.id)
        else if (lastSessionId === s.id) setLastSessionId(s.id)
        void index.reloadSessions()
      },
    })
  }

  // ---------- 快速记录 ----------

  const handleRecord = useCallback(
    async ({ type, contentMd }: QuickRecordInput): Promise<QuickRecordResult> => {
      if (!open) {
        return { ok: false, message: '先选择一个项目' }
      }
      try {
        const sid = await ensureActiveSession()
        if (sid == null) return { ok: false, message: '无法创建记录流' }
        const entry = await addEntry(sid, { type, contentMd })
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
    [open, ensureActiveSession, openMindmapId, index],
  )

  const captureDisabledReason = !open ? '先选择一个项目' : null

  const handleMindmapViewState = useCallback((s: MindMapViewState) => {
    setMindmapView((prev) =>
      prev &&
      prev.nodeCount === s.nodeCount &&
      prev.dirty === s.dirty &&
      prev.saving === s.saving &&
      prev.entryCount === s.entryCount &&
      prev.sessionId === s.sessionId &&
      prev.hasSelectedNode === s.hasSelectedNode
        ? prev
        : s,
    )
  }, [])

  const closeSettings = useCallback(() => {
    setSettingsOpen(false)
  }, [])

  return (
    <div
      className={`desktop${hasWindowRuntime ? ' is-desktop-shell' : ' is-browser'}`}
      onContextMenu={(e) => {
        const el = e.target as HTMLElement | null
        if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
        e.preventDefault()
      }}
    >
      <TopBar viewTitle={viewTitle} workspaceName={open?.name ?? null} theme={resolvedTheme} onToggleTheme={toggleTheme} />

      {searchOpen && <SearchOverlay onClose={() => setSearchOpen(false)} onNavigate={handleSearchNavigate} />}

      {settingsOpen && (
        <SettingsPanel initialTab={settingsTab} version={health?.version ?? null} onClose={closeSettings} />
      )}

      {error && (
        <div className="app-error" role="alert">
          {error}
        </div>
      )}

      <div
        className={`app${drawerSidebarOpen ? ' drawer-sidebar-open' : ''}${drawerInspectorOpen ? ' drawer-inspector-open' : ''}`}
        data-sidebar={sidebarCollapsed ? 'collapsed' : 'expanded'}
      >
        {(drawerSidebarOpen || drawerInspectorOpen) && (
          <div
            className="drawer-mask"
            aria-hidden="true"
            onClick={() => {
              setDrawerSidebarOpen(false)
              setDrawerInspectorOpen(false)
            }}
          />
        )}

        <div className={`body${showInspector ? '' : ' flat'}`}>
          <Sidebar
            workspaces={visibleWorkspaces}
            currentWorkspace={open}
            view={view}
            settingsOpen={settingsOpen}
            settingsTab={settingsTab}
            pinnedIds={pinnedWsIds}
            sortMode={sidebarSort}
            canGoBack={canGoBack(navHistory)}
            canGoForward={canGoForward(navHistory)}
            collapsed={sidebarCollapsed}
            creatingWorkspace={creating}
            onToggleCollapsed={() => setSidebarCollapsed((v) => !v)}
            onGoBack={handleNavBack}
            onGoForward={handleNavForward}
            onOpenSearch={() => setSearchOpen(true)}
            onGoHome={handleGoHome}
            onOpenTimeline={handleOpenTimeline}
            onOpenMcp={handleOpenMcp}
            onOpenSettings={handleOpenSettings}
            onSelectWorkspace={handleSelectWorkspace}
            onCreateWorkspace={handleCreateWorkspace}
            onRenameWorkspace={handleRenameWorkspace}
            onDeleteWorkspace={handleDeleteWorkspace}
            onTogglePinWorkspace={handleTogglePinWorkspace}
            onToggleSortMode={handleToggleSortMode}
          />

          <main className={`main-col${view === 'mindmap' ? ' canvas-col' : ''}`}>
            <WorkspaceHeader
              workspace={open}
              view={view}
              title={viewTitle}
              meta={viewMeta}
              onNewNode={() => mmRef.current?.addNode()}
              onNewMindmap={() => requestSwitcher('mindmap')}
              repoPath={open?.repoPath ?? null}
              repoBranch={index.branch}
              commits={index.commits}
              onOpenTimeline={handleOpenTimeline}
              onOpenCanvas={handleGoHome}
              onCloseSession={handleGoHome}
              onToggleSidebarDrawer={() => {
                setDrawerInspectorOpen(false)
                setDrawerSidebarOpen((v) => !v)
              }}
              onToggleInspectorDrawer={
                showInspector
                  ? () => {
                      setDrawerSidebarOpen(false)
                      setDrawerInspectorOpen((v) => !v)
                    }
                  : undefined
              }
              mindmaps={mindmaps}
              currentMindmapId={openMindmapId}
              onSelectMindmap={handleOpenMindmap}
              onCreateMindmap={createMindmapAction}
              onRenameMindmap={renameMindmapAction}
              onDeleteMindmap={deleteMindmapAction}
              sessions={sessions}
              currentSessionId={activeSessionId ?? currentSessionId}
              onSelectSession={(id) => openSession(id)}
              onCreateSession={createSessionAction}
              onRenameSession={renameSessionAction}
              onDeleteSession={deleteSessionAction}
              switcherSignal={switcherSignal}
            />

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
                onOpenSession={(sessionId) => openSession(sessionId)}
                onStartSession={handleOpenTimeline}
                onViewState={handleMindmapViewState}
                onQuickRecord={handleRecord}
                quickRecordDisabledReason={captureDisabledReason}
                quickRecordInputRef={captureInputRef}
              />
            ) : view === 'session' && activeSessionId != null ? (
              <div className="session-view-wrap">
                <SessionView
                  key={activeSessionId}
                  sessionId={activeSessionId}
                  initialPage={sessionJump?.sessionId === activeSessionId ? sessionJump.page : undefined}
                  initialHighlightEntryId={sessionJump?.sessionId === activeSessionId ? sessionJump.entryId : undefined}
                  onOpenMindmapNode={handleOpenMindmapNode}
                  refreshSignal={recordSignal}
                  onEntryCountChange={setSessionEntryCount}
                />
                <div className="session-composer-wrap">
                  <QuickRecordBar
                    variant="session"
                    inputRef={captureInputRef}
                    disabledReason={captureDisabledReason}
                    onSubmit={handleRecord}
                  />
                </div>
              </div>
            ) : view === 'overview' && open ? (
              <WorkspaceOverview
                ws={open}
                mindmaps={mindmaps}
                sessions={sessions}
                onNewMindmap={() => requestSwitcher('mindmap')}
                onNewSession={() => requestSwitcher('session')}
                onOpenMindmap={handleOpenMindmap}
                onOpenSession={openSession}
              />
            ) : (
              <section className="workspace-welcome">
                <p className="muted">
                  {loading
                    ? '加载中…'
                    : visibleWorkspaces.length === 0
                      ? '在左侧新建一个项目开始，或从已有项目进入。'
                      : '从左侧选择一个项目进入。'}
                </p>
              </section>
            )}
          </main>

          {showInspector && <aside className="inspector" ref={setInspectorSlot} aria-label="节点详情" />}
        </div>

        <StatusPill />
      </div>
    </div>
  )
}
