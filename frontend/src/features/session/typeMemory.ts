import type { EntryType } from '../../api/types'
import { PRIMARY_ENTRY_TYPES } from '../mindmap/nodeMarkers'

export const ENTRY_TYPE_STORAGE_KEY = 'trailmind.entryType'

/**
 * 将历史 11 类记录类型平滑映射至 4 大核心类型：
 * 拍板(decision) / 踩坑(error) / 进展(artifact) / 待办(next)。
 */
export function normalizePrimaryType(raw: string | null | undefined): EntryType {
  if (raw === 'decision' || raw === 'error' || raw === 'artifact' || raw === 'next') return raw
  if (raw === 'goal') return 'next'
  return 'artifact'
}

/** 读回上次使用的核心记录类型；无记录、旧类型或脏数据平滑归一化。 */
export function loadEntryType(): EntryType {
  try {
    const value = localStorage.getItem(ENTRY_TYPE_STORAGE_KEY)
    if (value && (PRIMARY_ENTRY_TYPES as readonly string[]).includes(value)) {
      return value as EntryType
    }
    return normalizePrimaryType(value)
  } catch {
    return 'artifact'
  }
}

export function saveEntryType(type: EntryType): void {
  try {
    localStorage.setItem(ENTRY_TYPE_STORAGE_KEY, normalizePrimaryType(type))
  } catch {
    // 写入失败静默忽略：记忆是体验增强，不阻塞记录本身
  }
}
