import { beforeEach, describe, expect, it } from 'vitest'
import { ENTRY_TYPE_STORAGE_KEY, loadEntryType, normalizePrimaryType, saveEntryType } from './typeMemory'

describe('typeMemory：收口为 4 大核心记录类型（拍板/踩坑/进展/待办）', () => {
  beforeEach(() => localStorage.clear())

  it('未保存过时默认 artifact（进展）', () => {
    expect(loadEntryType()).toBe('artifact')
  })

  it('4 大核心类型读写与覆盖生效', () => {
    saveEntryType('decision')
    expect(loadEntryType()).toBe('decision')
    saveEntryType('error')
    expect(loadEntryType()).toBe('error')
    saveEntryType('next')
    expect(loadEntryType()).toBe('next')
  })

  it('历史旧类型平滑归一化至 4 大核心类型', () => {
    expect(normalizePrimaryType('goal')).toBe('next')
    expect(normalizePrimaryType('action')).toBe('artifact')
    expect(normalizePrimaryType('review')).toBe('artifact')
    localStorage.setItem(ENTRY_TYPE_STORAGE_KEY, 'goal')
    expect(loadEntryType()).toBe('next')
    localStorage.setItem(ENTRY_TYPE_STORAGE_KEY, 'action')
    expect(loadEntryType()).toBe('artifact')
  })

  it('非法或空存量值回退默认 artifact', () => {
    localStorage.setItem(ENTRY_TYPE_STORAGE_KEY, 'todo')
    expect(loadEntryType()).toBe('artifact')
    localStorage.setItem(ENTRY_TYPE_STORAGE_KEY, '')
    expect(loadEntryType()).toBe('artifact')
  })
})
