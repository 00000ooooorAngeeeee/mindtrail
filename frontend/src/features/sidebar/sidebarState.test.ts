import { beforeEach, describe, expect, it } from 'vitest'
import type { Workspace } from '../../api/types'
import {
  EMPTY_NAV_HISTORY,
  MAX_NAV_HISTORY,
  canGoBack,
  canGoForward,
  formatRelativeAge,
  loadPinnedWorkspaceIds,
  loadSidebarSort,
  partitionWorkspaces,
  pushNav,
  replaceNav,
  savePinnedWorkspaceIds,
  saveSidebarSort,
  stepBack,
  stepForward,
  togglePinnedWorkspaceId,
  type NavEntry,
} from './sidebarState'

describe('sidebarState', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('formatRelativeAge 输出紧凑相对时间与非法兜底', () => {
    const localNow = new Date(2026, 11, 25, 20, 0, 0)
    const tzNow = new Date('2026-12-25T20:00:00+08:00')
    expect(formatRelativeAge(null, tzNow)).toBe('')
    expect(formatRelativeAge('not-a-date', tzNow)).toBe('')
    expect(formatRelativeAge('2026-12-25T20:05:00+08:00', tzNow)).toBe('刚刚')
    expect(formatRelativeAge('2026-12-25T19:59:30+08:00', tzNow)).toBe('刚刚')
    expect(formatRelativeAge('2026-12-25T19:42:00+08:00', tzNow)).toBe('18m')
    expect(formatRelativeAge('2026-12-25T10:00:00', localNow)).toBe('10h')
    expect(formatRelativeAge('2026-12-24T19:00:00+08:00', tzNow)).toBe('1d')
    expect(formatRelativeAge('2026-12-15T20:00:00+08:00', tzNow)).toBe('10d')
    expect(formatRelativeAge('2025-11-01T12:00:00+08:00', tzNow)).toBe('2025-11')
  })

  it('pinnedIds 读写去重与切换', () => {
    expect(loadPinnedWorkspaceIds()).toEqual([])
    savePinnedWorkspaceIds([3, 1, 3, -1, 0])
    expect(loadPinnedWorkspaceIds()).toEqual([3, 1])
    expect(togglePinnedWorkspaceId([3, 1], 5)).toEqual([5, 3, 1])
    expect(togglePinnedWorkspaceId([5, 3, 1], 3)).toEqual([5, 1])
  })

  it('sortMode 默认 recent 并持久化', () => {
    expect(loadSidebarSort()).toBe('recent')
    saveSidebarSort('name')
    expect(loadSidebarSort()).toBe('name')
  })

  it('partitionWorkspaces 按固定分组并支持最近更新与名称排序', () => {
    const items: Workspace[] = [
      { id: 1, name: '乙项目', updatedAt: '2026-12-25T10:00:00' },
      { id: 2, name: '甲项目', updatedAt: '2026-12-24T10:00:00' },
      { id: 3, name: '丙项目', updatedAt: '2026-12-25T18:00:00' },
      { id: 4, name: '丁项目', updatedAt: '2026-12-20T10:00:00' },
    ]
    const byRecent = partitionWorkspaces(items, [2, 4], 'recent')
    expect(byRecent.pinned.map((w) => w.id)).toEqual([2, 4])
    expect(byRecent.recent.map((w) => w.id)).toEqual([3, 1])

    const byName = partitionWorkspaces(items, [2, 4], 'name')
    expect(byName.pinned.map((w) => w.name)).toEqual(['丁项目', '甲项目'])
    expect(byName.recent.map((w) => w.name)).toEqual(['丙项目', '乙项目'])
  })

  it('导航历史支持 push/replace/back/forward、截断前进分支与上限', () => {
    const mk = (view: NavEntry['view'], mindmapId: number | null = null): NavEntry => ({
      workspaceId: 1,
      view,
      mindmapId,
      sessionId: null,
    })

    let h = pushNav(EMPTY_NAV_HISTORY, mk('overview'))
    expect(canGoBack(h)).toBe(false)
    expect(canGoForward(h)).toBe(false)

    // replaceNav 替换瞬态 overview，避免多余一步回退
    h = replaceNav(h, mk('mindmap', 10))
    expect(h.entries).toHaveLength(1)
    expect(h.entries[0].mindmapId).toBe(10)

    // 重复不入栈
    h = pushNav(h, mk('mindmap', 10))
    expect(h.entries).toHaveLength(1)

    h = pushNav(h, mk('session'))
    h = pushNav(h, mk('mindmap', 20))
    expect(canGoBack(h)).toBe(true)

    const back1 = stepBack(h)
    expect(back1.entry?.view).toBe('session')
    h = back1.history
    expect(canGoForward(h)).toBe(true)

    // 从中间 push 截断前进分支
    h = pushNav(h, mk('overview'))
    expect(canGoForward(h)).toBe(false)
    expect(h.entries.map((e) => e.view)).toEqual(['mindmap', 'session', 'overview'])

    const back2 = stepBack(h)
    h = back2.history
    const fwd = stepForward(h)
    expect(fwd.entry?.view).toBe('overview')

    // 超过上限裁切头部
    let big = EMPTY_NAV_HISTORY
    for (let i = 0; i < MAX_NAV_HISTORY + 10; i++) {
      big = pushNav(big, mk('mindmap', i + 1))
    }
    expect(big.entries).toHaveLength(MAX_NAV_HISTORY)
    expect(big.index).toBe(MAX_NAV_HISTORY - 1)
    expect(big.entries[0].mindmapId).toBe(11)
  })
})
