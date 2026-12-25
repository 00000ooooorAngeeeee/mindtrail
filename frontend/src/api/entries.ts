import { del, post, put } from './client'
import type { Entry, EntryType } from './types'

/** 追加条目入参（04 §5）：seq 由后端事务内分配。 */
export interface AddEntryInput {
  type: EntryType
  contentMd: string
}

/** 追加条目（04 §5）。 */
export function addEntry(sessionId: number, input: AddEntryInput): Promise<Entry> {
  return post<Entry>(`/sessions/${sessionId}/entries`, input)
}

/** 编辑条目（contentMd/type）。 */
export function updateEntry(id: number, input: { contentMd?: string; type?: EntryType }): Promise<Entry> {
  return put<Entry>(`/entries/${id}`, input)
}

export function deleteEntry(id: number): Promise<void> {
  return del<void>(`/entries/${id}`)
}
