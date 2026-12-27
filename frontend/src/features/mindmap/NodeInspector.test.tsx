import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NodeInspector } from './NodeInspector'
import { getNodeLinks } from '../../api/linkage'
import { getSession } from '../../api/sessions'
import type { MindmapNode } from './content'

vi.mock('../../api/linkage', () => ({ getNodeLinks: vi.fn() }))
vi.mock('../../api/sessions', () => ({ getSession: vi.fn() }))

const getNodeLinksMock = vi.mocked(getNodeLinks)
const getSessionMock = vi.mocked(getSession)

const sampleNode: MindmapNode = {
  id: 'n2',
  text: '过程记录',
  note: '',
  tags: ['核心'],
  style: { color: 'default', bold: false, shape: 'rounded' },
  parentId: 'n1',
  layout: null,
  collapsed: false,
  sticky: false,
}

describe('NodeInspector 即点即改工作台（方案A）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getNodeLinksMock.mockResolvedValue([])
    getSessionMock.mockResolvedValue({
      id: 5,
      workspaceId: 1,
      title: '测试会话',
      status: 'active',
      startedAt: '2026-12-24T10:00:00',
      entryTotal: 1,
      entries: [{ id: 11, sessionId: 5, seq: 1, type: 'decision', contentMd: '保留 Wails', tags: [] }],
    })
  })

  it('点击标题与摘句可就地编辑并触发回调', async () => {
    const onUpdateText = vi.fn()
    const onUpdateNote = vi.fn()
    render(
      <NodeInspector
        mindmapId={1}
        mindmapName="产品全景"
        node={sampleNode}
        selectedCount={1}
        linkCount={0}
        onLocate={vi.fn()}
        onUpdateStyles={vi.fn()}
        onUpdateText={onUpdateText}
        onUpdateNote={onUpdateNote}
        onOpenEntry={vi.fn()}
      />,
    )

    // 改标题
    fireEvent.click(screen.getByTitle('点击编辑标题'))
    const titleInput = screen.getByLabelText('编辑节点标题')
    fireEvent.change(titleInput, { target: { value: '过程与证据' } })
    fireEvent.keyDown(titleInput, { key: 'Enter' })
    expect(onUpdateText).toHaveBeenCalledWith('过程与证据')

    // 改斜体摘句
    fireEvent.click(screen.getByTitle('点击编辑摘句'))
    const noteInput = screen.getByLabelText('编辑节点摘句')
    fireEvent.change(noteInput, { target: { value: '每条决策都能追溯' } })
    fireEvent.blur(noteInput)
    expect(onUpdateNote).toHaveBeenCalledWith('每条决策都能追溯')

    // 确认不再渲染标签编辑区
    expect(screen.queryByText('标签')).not.toBeInTheDocument()
  })

  it('点击「关联」展开内联勾选列表并调用 onToggleEntryLink；底栏4枚纯图标按钮可触发回调', async () => {
    const onToggleEntryLink = vi.fn()
    const onLocate = vi.fn()
    const onAddChild = vi.fn()
    const onDeleteNode = vi.fn()
    render(
      <NodeInspector
        mindmapId={1}
        mindmapName="产品全景"
        node={sampleNode}
        selectedCount={1}
        linkCount={0}
        sessionId={5}
        onLocate={onLocate}
        onUpdateStyles={vi.fn()}
        onAddChild={onAddChild}
        onDeleteNode={onDeleteNode}
        onToggleEntryLink={onToggleEntryLink}
        onOpenEntry={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '关联' }))
    expect(await screen.findByText('保留 Wails')).toBeInTheDocument()
    const checkbox = screen.getByRole('checkbox')
    fireEvent.click(checkbox)
    await waitFor(() => expect(onToggleEntryLink).toHaveBeenCalledWith(11, true))

    // 底栏4枚纯图标按钮（无可见文字，靠 aria-label 与 title 识别）
    fireEvent.click(screen.getByRole('button', { name: '在地图中定位' }))
    expect(onLocate).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '新建子节点' }))
    expect(onAddChild).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '删除节点' }))
    expect(onDeleteNode).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: '样式' })).toBeInTheDocument()
  })

  it('节点含 commit 时展示已提交标记、提交消息与提交时间，支持清除', () => {
    const onClearCommit = vi.fn()
    render(
      <NodeInspector
        mindmapId={1}
        mindmapName="产品全景"
        node={{
          ...sampleNode,
          commit: { message: 'feat(desktop): 新增Windows系统托盘', time: '2026-12-26T14:49:00' },
        }}
        selectedCount={1}
        linkCount={0}
        onLocate={vi.fn()}
        onClearCommit={onClearCommit}
        onUpdateStyles={vi.fn()}
        onOpenEntry={vi.fn()}
      />,
    )
    expect(screen.getByText('已提交')).toBeInTheDocument()
    expect(screen.getByText('feat(desktop): 新增Windows系统托盘')).toBeInTheDocument()
    expect(screen.getByText(/12-26 14:49/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '清除提交标记' }))
    expect(onClearCommit).toHaveBeenCalledTimes(1)
  })

  it('未选中节点时展示导图指挥板、待确认 AI 新枝清单与底部快速记录', async () => {
    const onSelectDraftNode = vi.fn()
    const onConfirmAllDrafts = vi.fn()
    const onQuickRecord = vi.fn(async () => ({ ok: true, message: '已记录' }))
    render(
      <NodeInspector
        mindmapId={1}
        mindmapName="产品全景"
        node={null}
        selectedCount={0}
        linkCount={0}
        totalNodes={8}
        totalEntries={5}
        draftNodes={[{ id: 'n5', text: 'MCP 接入' }]}
        onSelectDraftNode={onSelectDraftNode}
        onConfirmAllDrafts={onConfirmAllDrafts}
        onQuickRecord={onQuickRecord}
        onLocate={vi.fn()}
        onUpdateStyles={vi.fn()}
        onOpenEntry={vi.fn()}
      />,
    )

    expect(screen.getByText('导图概览')).toBeInTheDocument()
    expect(screen.getByText('8')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'MCP 接入' }))
    expect(onSelectDraftNode).toHaveBeenCalledWith('n5')
    fireEvent.click(screen.getByRole('button', { name: '全部确认' }))
    expect(onConfirmAllDrafts).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('快速记录')).toBeInTheDocument()
  })
})
