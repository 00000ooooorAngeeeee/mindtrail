// 当前工作区索引数据（导图 / 会话 / 最近提交 / 仓库分支）。
// 关键防串台守卫：内部记录 loadedWsId；若 wsId !== loadedWsId，同步返回空列表并标记 loading=true，
// 杜绝切换项目首帧把上一个项目的导图/会话当成新项目的默认项打开。
import { useCallback, useEffect, useRef, useState } from 'react'
import { listMindmaps } from '../../api/mindmaps'
import { listSessions } from '../../api/sessions'
import { getCommits, getRepoStatus } from '../../api/git'
import type { GitCommit, Mindmap, Session, Workspace } from '../../api/types'

/** 顶栏仓库浮层展示的最近提交条数。 */
export const RECENT_COMMIT_LIMIT = 5

export interface WorkspaceIndex {
  /** 当前已完整加载的工作区 id（未就绪或切换中为 null）。 */
  loadedWsId: number | null
  mindmaps: Mindmap[]
  sessions: Session[]
  commits: GitCommit[]
  /** 当前仓库分支（无仓库/校验失败为 null）。 */
  branch: string | null
  loading: boolean
  error: string | null
  reload: () => Promise<void>
  reloadMindmaps: () => Promise<void>
  reloadSessions: () => Promise<void>
  reloadCommits: () => Promise<void>
  /** 乐观更新（删除撤销窗口内本地移除/恢复，避免重拉把已移除项拉回）。 */
  patchMindmaps: (fn: (list: Mindmap[]) => Mindmap[]) => void
  patchSessions: (fn: (list: Session[]) => Session[]) => void
}

interface IndexState {
  loadedWsId: number | null
  mindmaps: Mindmap[]
  sessions: Session[]
  commits: GitCommit[]
  branch: string | null
}

const EMPTY: IndexState = {
  loadedWsId: null,
  mindmaps: [],
  sessions: [],
  commits: [],
  branch: null,
}

/**
 * 拉取当前工作区索引。ws 为 null（未选工作区）时返回空数据。
 * 每次 reload 携带递增令牌，晚到的旧响应直接丢弃（快速切换工作区时不串数据）。
 */
export function useWorkspaceIndex(ws: Workspace | null): WorkspaceIndex {
  const wsId = ws?.id ?? null
  const repoPath = ws?.repoPath ?? null
  const [data, setData] = useState<IndexState>(EMPTY)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reqRef = useRef(0)

  const reload = useCallback(async () => {
    const token = ++reqRef.current
    if (wsId == null) {
      setData(EMPTY)
      setLoading(false)
      setError(null)
      return
    }
    setData(EMPTY)
    setLoading(true)
    setError(null)
    try {
      const [mindmaps, sessions] = await Promise.all([
        listMindmaps(wsId),
        listSessions(wsId),
      ])
      if (token !== reqRef.current) return
      setData({ loadedWsId: wsId, mindmaps, sessions, commits: [], branch: null })
    } catch (e) {
      if (token !== reqRef.current) return
      setError(e instanceof Error ? e.message : '加载工作区数据失败')
    } finally {
      if (token === reqRef.current) setLoading(false)
    }
    // 仓库信息独立失败（未关联仓库/非法路径不阻塞其它分组）
    if (!repoPath) {
      if (token === reqRef.current) setData((prev) => ({ ...prev, commits: [], branch: null }))
      return
    }
    try {
      const [status, commits] = await Promise.all([
        getRepoStatus(repoPath),
        getCommits(repoPath, { limit: RECENT_COMMIT_LIMIT }),
      ])
      if (token !== reqRef.current) return
      setData((prev) => ({ ...prev, commits, branch: status.branch ?? null }))
    } catch {
      if (token === reqRef.current) setData((prev) => ({ ...prev, commits: [], branch: null }))
    }
  }, [wsId, repoPath])

  useEffect(() => {
    void reload()
  }, [reload])

  const reloadMindmaps = useCallback(async () => {
    if (wsId == null) return
    const target = wsId
    try {
      const mindmaps = await listMindmaps(target)
      setData((prev) => (prev.loadedWsId === target ? { ...prev, mindmaps } : prev))
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载导图失败')
    }
  }, [wsId])

  const reloadSessions = useCallback(async () => {
    if (wsId == null) return
    const target = wsId
    try {
      const sessions = await listSessions(target)
      setData((prev) => (prev.loadedWsId === target ? { ...prev, sessions } : prev))
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载会话失败')
    }
  }, [wsId])

  const reloadCommits = useCallback(async () => {
    if (!repoPath || wsId == null) {
      setData((prev) => ({ ...prev, commits: [], branch: null }))
      return
    }
    const target = wsId
    try {
      const [status, commits] = await Promise.all([
        getRepoStatus(repoPath),
        getCommits(repoPath, { limit: RECENT_COMMIT_LIMIT }),
      ])
      setData((prev) => (prev.loadedWsId === target ? { ...prev, commits, branch: status.branch ?? null } : prev))
    } catch {
      setData((prev) => (prev.loadedWsId === target ? { ...prev, commits: [], branch: null } : prev))
    }
  }, [repoPath, wsId])

  const patchMindmaps = useCallback((fn: (list: Mindmap[]) => Mindmap[]) => {
    setData((prev) => ({ ...prev, mindmaps: fn(prev.mindmaps) }))
  }, [])
  const patchSessions = useCallback((fn: (list: Session[]) => Session[]) => {
    setData((prev) => ({ ...prev, sessions: fn(prev.sessions) }))
  }, [])

  const isSynced = wsId != null && data.loadedWsId === wsId

  return {
    loadedWsId: isSynced ? wsId : null,
    mindmaps: isSynced ? data.mindmaps : EMPTY.mindmaps,
    sessions: isSynced ? data.sessions : EMPTY.sessions,
    commits: isSynced ? data.commits : EMPTY.commits,
    branch: isSynced ? data.branch : null,
    loading: wsId != null && (!isSynced || loading),
    error,
    reload,
    reloadMindmaps,
    reloadSessions,
    reloadCommits,
    patchMindmaps,
    patchSessions,
  }
}
