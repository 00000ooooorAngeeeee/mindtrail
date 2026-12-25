import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { StatusPill } from './StatusPill'
import { __resetToastsForTest, showToast } from '../utils/toast'

describe('StatusPill 按需全局提示胶囊', () => {
  afterEach(() => {
    __resetToastsForTest()
  })

  it('无活跃提示时不渲染任何 DOM', () => {
    const { container } = render(<StatusPill />)
    expect(container.firstChild).toBeNull()
  })

  it('显示撤销按钮并在点击后触发回调且收起', () => {
    const onUndo = vi.fn()
    render(<StatusPill />)

    act(() => {
      showToast('已删除节点「过程记录」', { actionLabel: '撤销', onAction: onUndo, durationMs: 0 })
    })

    expect(screen.getByRole('status')).toHaveTextContent('已删除节点「过程记录」')
    fireEvent.click(screen.getByRole('button', { name: '撤销' }))
    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
