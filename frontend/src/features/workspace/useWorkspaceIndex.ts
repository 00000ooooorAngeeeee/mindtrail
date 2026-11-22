// 当前工作区索引数据（界面原型 02 侧栏三段式 + 工作区头统计 + 快速记录会话选择）：
// 导图 / 会话 / 标签 / 最近提交 / 仓库分支。由 App 统一持有一份数据后再传给 Sidebar，
// 避免旧实现「侧栏内部分别拉取、工作区头与纸张会话带各拿不到」的割裂。
// 单测覆盖纯函数归并逻辑（reducer 级）在 `useWorkspaceIndex.test.ts` 之外，这里以 API 编排为主。
import { useCallback, useEffect, useRef, useState } from 'react'
import { listMindmaps } from '../../api/mindmaps'
import { listSessions } from '../../api/sessions'
import { listTags } from '../../api/tags'
import { getCommits, getRepoStatus } from '../../api/git'
import type { GitCommit, Mindmap, Session, TagInfo, Workspace } from '../../api/types'

/** 侧栏「最近提交」条数（原型展示 3 条）。 */
export const RECENT_COMMIT_LIMIT = 3

export interface WorkspaceIndex {
  mindmaps: Mindmap[]
  sessions: Session[]
  tags: TagInfo[]
  commits: GitCommit[]
  /** 当前仓库分支（无仓库/校验失败为 null）。 */
  branch: string | null
  loading: boolean
  error: string | null
  reload: () => Promise<void>
  reloadMindmaps: () => Promise<void>
  reloadSessions: () => Promise<void>
  reloadTags: () => Promise<void>
  reloadCommits: () => Promise<void>
  /** 乐观更新（删除撤销窗口内本地移除/恢复，避免重拉把已移除项拉回）。 */
  patchMindmaps: (fn: (list: Mindmap[]) => Mindmap[]) => void
  patchSessions: (fn: (list: Session[]) => Session[]) => void
  patchTags: (fn: (list: TagInfo[]) => TagInfo[]) => void
}

const EMPTY: Pick<WorkspaceIndex, 'mindmaps' | 'sessions' | 'tags' | 'commits' | 'branch'> = {
  mindmaps: [],
  sessions: [],
  tags: [],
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
  const [data, setData] = useState(EMPTY)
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
    setLoading(true)
    setError(null)
    try {
      const [mindmaps, sessions, tags] = await Promise.all([
        listMindmaps(wsId),
        listSessions(wsId),
        listTags(wsId),
      ])
      if (token !== reqRef.current) return
      setData((prev) => ({ ...prev, mindmaps, sessions, tags }))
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
      if (token !== reqRef.current) return
      setData((prev) => ({ ...prev, commits: [], branch: null }))
    }
  }, [wsId, repoPath])

  useEffect(() => {
    void reload()
  }, [reload])

  const reloadMindmaps = useCallback(async () => {
    if (wsId == null) return
    try {
      const mindmaps = await listMindmaps(wsId)
      setData((prev) => ({ ...prev, mindmaps }))
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载导图失败')
    }
  }, [wsId])

  const reloadSessions = useCallback(async () => {
    if (wsId == null) return
    try {
      const sessions = await listSessions(wsId)
      setData((prev) => ({ ...prev, sessions }))
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载会话失败')
    }
  }, [wsId])

  const reloadTags = useCallback(async () => {
    if (wsId == null) return
    try {
      const tags = await listTags(wsId)
      setData((prev) => ({ ...prev, tags }))
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载标签失败')
    }
  }, [wsId])

  const reloadCommits = useCallback(async () => {
    if (!repoPath) {
      setData((prev) => ({ ...prev, commits: [], branch: null }))
      return
    }
    try {
      const [status, commits] = await Promise.all([
        getRepoStatus(repoPath),
        getCommits(repoPath, { limit: RECENT_COMMIT_LIMIT }),
      ])
      setData((prev) => ({ ...prev, commits, branch: status.branch ?? null }))
    } catch {
      setData((prev) => ({ ...prev, commits: [], branch: null }))
    }
  }, [repoPath])

  const patchMindmaps = useCallback((fn: (list: Mindmap[]) => Mindmap[]) => {
    setData((prev) => ({ ...prev, mindmaps: fn(prev.mindmaps) }))
  }, [])
  const patchSessions = useCallback((fn: (list: Session[]) => Session[]) => {
    setData((prev) => ({ ...prev, sessions: fn(prev.sessions) }))
  }, [])
  const patchTags = useCallback((fn: (list: TagInfo[]) => TagInfo[]) => {
    setData((prev) => ({ ...prev, tags: fn(prev.tags) }))
  }, [])

  return {
    ...data,
    loading,
    error,
    reload,
    reloadMindmaps,
    reloadSessions,
    reloadTags,
    reloadCommits,
    patchMindmaps,
    patchSessions,
    patchTags,
  }
}
