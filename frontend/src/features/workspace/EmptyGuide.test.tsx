import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { EmptyGuide } from './EmptyGuide'

describe('EmptyGuide 新工作区空态引导（03 §7.1，M4 任务五）', () => {
  it('渲染居中引导卡片：标题、双入口按钮与 30 秒快速上手提示', () => {
    render(<EmptyGuide workspaceName="项目A" onNewMindmap={vi.fn()} onNewSession={vi.fn()} />)

    expect(screen.getByText('开始使用「项目A」')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /新建第一张导图/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /开始第一次会话/ })).toBeInTheDocument()
    expect(screen.getByText('30 秒快速上手')).toBeInTheDocument()
    // 快速上手步骤：右缘/右键 → 检视栏与纸带拖拽 → 快速记录与搜索
    expect(screen.getByText(/悬停节点右侧点击/)).toBeInTheDocument()
    expect(screen.getByText(/点击右侧检视栏直接修改节点标题/)).toBeInTheDocument()
    expect(screen.getByText(/用底部快速记录条随时记录过程/)).toBeInTheDocument()
  })

  it('点击「新建第一张导图」回调，且不会误触会话入口', () => {
    const onNewMindmap = vi.fn()
    const onNewSession = vi.fn()
    render(<EmptyGuide workspaceName="项目A" onNewMindmap={onNewMindmap} onNewSession={onNewSession} />)

    fireEvent.click(screen.getByRole('button', { name: /新建第一张导图/ }))

    expect(onNewMindmap).toHaveBeenCalledTimes(1)
    expect(onNewSession).not.toHaveBeenCalled()
  })

  it('点击「开始第一次会话」回调', () => {
    const onNewMindmap = vi.fn()
    const onNewSession = vi.fn()
    render(<EmptyGuide workspaceName="项目A" onNewMindmap={onNewMindmap} onNewSession={onNewSession} />)

    fireEvent.click(screen.getByRole('button', { name: /开始第一次会话/ }))

    expect(onNewSession).toHaveBeenCalledTimes(1)
    expect(onNewMindmap).not.toHaveBeenCalled()
  })
})
