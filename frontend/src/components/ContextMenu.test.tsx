import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { clampMenuPosition, ContextMenu } from './ContextMenu'

describe('ContextMenu 桌面级右键菜单', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('clampMenuPosition：自动钳制防止溢出屏幕右/下边界', () => {
    expect(clampMenuPosition(100, 100, 180, 200, 1280, 720)).toEqual({ left: 100, top: 100 })
    expect(clampMenuPosition(1200, 650, 180, 200, 1280, 720)).toEqual({ left: 1092, top: 512 })
    expect(clampMenuPosition(-10, -20, 180, 200, 1280, 720)).toEqual({ left: 8, top: 8 })
  })

  it('渲染菜单项与颜色行，点击后触发回调并关闭', () => {
    const onClose = vi.fn()
    const onNew = vi.fn()
    const onColor = vi.fn()
    render(
      <ContextMenu
        x={120}
        y={140}
        onClose={onClose}
        ariaLabel="测试菜单"
        items={[
          { label: '新建子节点', icon: <span data-testid="ctx-icon" aria-hidden="true">+</span>, onClick: onNew },
          { label: '禁用项', onClick: vi.fn(), disabled: true },
          { type: 'divider' },
          {
            type: 'colors',
            label: '颜色',
            colors: [{ id: 'amber', label: '琥珀', bg: '#fff3d6', border: '#e6c26e', onSelect: onColor }],
          },
        ]}
      />,
    )

    expect(screen.getByTestId('ctx-icon')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: '新建子节点' }))
    expect(onNew).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: '颜色：琥珀' }))
    expect(onColor).toHaveBeenCalledTimes(1)
  })

  it('按 Esc 或点击外部关闭菜单', () => {
    const onClose = vi.fn()
    render(
      <div>
        <button type="button">外部</button>
        <ContextMenu x={20} y={20} onClose={onClose} items={[{ label: '动作', onClick: vi.fn() }]} />
      </div>,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.mouseDown(screen.getByRole('button', { name: '外部' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
