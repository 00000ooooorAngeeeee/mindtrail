// 极简扁平侧栏纯函数：固定项目（localStorage）、排序、紧凑相对时间、导航历史栈。
import type { Workspace } from '../../api/types'
import { parseBackendTime } from './commitTime'

export const PINNED_STORAGE_KEY = 'trailmind.pinnedWorkspaces'
export const SORT_STORAGE_KEY = 'trailmind.sidebarSort'
export const MAX_NAV_HISTORY = 50

export type SidebarSortMode = 'recent' | 'name'

export function loadPinnedWorkspaceIds(): number[] {
  try {
    const raw = window.localStorage.getItem(PINNED_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const seen = new Set<number>()
    const result: number[] = []
    for (const item of parsed) {
      if (typeof item === 'number' && Number.isInteger(item) && item > 0 && !seen.has(item)) {
        seen.add(item)
        result.push(item)
      }
    }
    return result
  } catch {
    return []
  }
}

export function savePinnedWorkspaceIds(ids: number[]): void {
  try {
    const dedup = Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0)))
    window.localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(dedup))
  } catch {
    /* localStorage 不可用时静默忽略 */
  }
}

export function togglePinnedWorkspaceId(ids: number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids]
}

export function loadSidebarSort(): SidebarSortMode {
  try {
    const raw = window.localStorage.getItem(SORT_STORAGE_KEY)
    return raw === 'name' ? 'name' : 'recent'
  } catch {
    return 'recent'
  }
}

export function saveSidebarSort(mode: SidebarSortMode): void {
  try {
    window.localStorage.setItem(SORT_STORAGE_KEY, mode)
  } catch {
    /* localStorage 不可用时静默忽略 */
  }
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** 紧凑相对时间：`<1m` 刚刚、`<60m` `18m`、`<24h` `10h`、`<100d` `1d`、`>=100d` `YYYY-MM`。 */
export function formatRelativeAge(iso: string | null | undefined, now: Date = new Date()): string {
  const d = parseBackendTime(iso)
  if (!d) return ''
  const diffMs = now.getTime() - d.getTime()
  if (diffMs <= 0) return '刚刚'
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return '刚刚'
  if (diffMin < 60) return `${diffMin}m`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour}h`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 100) return `${diffDay}d`
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`
}

function compareWorkspaces(a: Workspace, b: Workspace, sort: SidebarSortMode): number {
  if (sort === 'name') {
    return a.name.localeCompare(b.name, 'zh-CN')
  }
  const ta = parseBackendTime(a.updatedAt)?.getTime() ?? 0
  const tb = parseBackendTime(b.updatedAt)?.getTime() ?? 0
  if (tb !== ta) return tb - ta
  return b.id - a.id
}

export function partitionWorkspaces(
  workspaces: Workspace[],
  pinnedIds: number[],
  sort: SidebarSortMode,
): { pinned: Workspace[]; recent: Workspace[] } {
  const pinnedSet = new Set(pinnedIds)
  const pinned: Workspace[] = []
  const recent: Workspace[] = []
  for (const ws of workspaces) {
    if (pinnedSet.has(ws.id)) pinned.push(ws)
    else recent.push(ws)
  }
  pinned.sort((a, b) => compareWorkspaces(a, b, sort))
  recent.sort((a, b) => compareWorkspaces(a, b, sort))
  return { pinned, recent }
}

// ---- 导航历史栈（供侧栏 ← / → 使用） ----

export interface NavEntry {
  workspaceId: number | null
  view: 'welcome' | 'overview' | 'mindmap' | 'session'
  mindmapId: number | null
  sessionId: number | null
}

export interface NavHistory {
  entries: NavEntry[]
  index: number
}

export const EMPTY_NAV_HISTORY: NavHistory = { entries: [], index: -1 }

export function sameNavEntry(a: NavEntry | undefined, b: NavEntry | undefined): boolean {
  if (!a || !b) return false
  return (
    a.workspaceId === b.workspaceId &&
    a.view === b.view &&
    a.mindmapId === b.mindmapId &&
    a.sessionId === b.sessionId
  )
}

export function pushNav(history: NavHistory, entry: NavEntry): NavHistory {
  const cur = history.entries[history.index]
  if (sameNavEntry(cur, entry)) return history
  const base = history.entries.slice(0, history.index + 1)
  base.push(entry)
  if (base.length > MAX_NAV_HISTORY) {
    const overflow = base.length - MAX_NAV_HISTORY
    base.splice(0, overflow)
  }
  return { entries: base, index: base.length - 1 }
}

export function replaceNav(history: NavHistory, entry: NavEntry): NavHistory {
  if (history.entries.length === 0 || history.index < 0) {
    return { entries: [entry], index: 0 }
  }
  const cur = history.entries[history.index]
  if (sameNavEntry(cur, entry)) return history
  const next = history.entries.slice(0, history.index + 1)
  next[history.index] = entry
  return { entries: next, index: history.index }
}

export function canGoBack(history: NavHistory): boolean {
  return history.index > 0
}

export function canGoForward(history: NavHistory): boolean {
  return history.index >= 0 && history.index < history.entries.length - 1
}

export function stepBack(history: NavHistory): { history: NavHistory; entry: NavEntry | null } {
  if (!canGoBack(history)) return { history, entry: null }
  const index = history.index - 1
  return { history: { entries: history.entries, index }, entry: history.entries[index] }
}

export function stepForward(history: NavHistory): { history: NavHistory; entry: NavEntry | null } {
  if (!canGoForward(history)) return { history, entry: null }
  const index = history.index + 1
  return { history: { entries: history.entries, index }, entry: history.entries[index] }
}
