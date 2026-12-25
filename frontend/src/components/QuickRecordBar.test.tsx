import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QuickRecordBar } from './QuickRecordBar'
import { ENTRY_TYPE_STORAGE_KEY } from '../features/session/typeMemory'

describe('QuickRecordBar 收口 4 核心类型', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('只展示 4 个直觉主类型胶囊（拍板/踩坑/进展/待办），无更多类型下拉', async () => {
    const onSubmit = vi.fn(async () => ({ ok: true, message: '已记录' }))
    render(<QuickRecordBar variant="inspector" targetLabel="核心模块" onSubmit={onSubmit} />)

    expect(screen.getByText('记到「核心模块」')).toBeInTheDocument()
    expect(screen.getAllByRole('radio')).toHaveLength(4)
    expect(screen.getByRole('radio', { name: '拍板' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '踩坑' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '进展' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '待办' })).toBeInTheDocument()
    expect(screen.queryByTitle('更多记录类型')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: '踩坑' }))
    fireEvent.change(screen.getByLabelText('快速记录'), { target: { value: '修复 SSE 代理缓冲' } })
    fireEvent.click(screen.getByRole('button', { name: '记录' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ type: 'error', contentMd: '修复 SSE 代理缓冲' }))
    expect(await screen.findByRole('status')).toHaveTextContent('已记录')
  })

  it('localStorage 遗留旧类型平滑归一化为 4 核心类型之一', async () => {
    window.localStorage.setItem(ENTRY_TYPE_STORAGE_KEY, 'review')
    const onSubmit = vi.fn(async () => ({ ok: true, message: '已记录' }))
    render(<QuickRecordBar variant="session" onSubmit={onSubmit} />)

    expect(screen.getByRole('radio', { name: '进展' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.change(screen.getByLabelText('快速记录'), { target: { value: '收工进展' } })
    fireEvent.keyDown(screen.getByLabelText('快速记录'), { key: 'Enter' })

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ type: 'artifact', contentMd: '收工进展' }))
  })
})
