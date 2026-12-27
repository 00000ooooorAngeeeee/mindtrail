import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SessionView } from './SessionView'
import { exportSessionMarkdown, getSession, updateSession } from '../../api/sessions'
import { addEntry, deleteEntry, updateEntry } from '../../api/entries'
import { MockIntersectionObserver } from '../../test/intersectionObserver'
import type { Entry, Session } from '../../api/types'

vi.mock('../../api/sessions', () => ({
  getSession: vi.fn(),
  updateSession: vi.fn(),
  exportSessionMarkdown: vi.fn(),
}))
vi.mock('../../api/entries', () => ({
  addEntry: vi.fn(),
  updateEntry: vi.fn(),
  deleteEntry: vi.fn(),
}))

const getMock = vi.mocked(getSession)
const updateSessionMock = vi.mocked(updateSession)
const exportMock = vi.mocked(exportSessionMarkdown)
const addEntryMock = vi.mocked(addEntry)
const updateEntryMock = vi.mocked(updateEntry)
const deleteEntryMock = vi.mocked(deleteEntry)

const activeSession = (): Session => ({
  id: 1,
  title: '测试会话',
  status: 'active',
  repoPath: null,
  startedAt: '2025-06-01T09:00:00',
  endedAt: null,
  entryTotal: 2,
  entries: [
    { id: 11, sessionId: 1, seq: 1, type: 'goal', contentMd: '完成目标', tags: ['技术选型'], createdAt: '2025-06-01T09:02:00' },
    { id: 12, sessionId: 1, seq: 2, type: 'error', contentMd: '报错了', tags: [], createdAt: '2025-06-01T09:10:00' },
  ],
})

describe('SessionView 会话详情页（时间线条目）', () => {
  beforeEach(() => {
    getMock.mockReset()
    updateSessionMock.mockReset()
    addEntryMock.mockReset()
    updateEntryMock.mockReset()
    deleteEntryMock.mockReset()
    MockIntersectionObserver.reset()
    localStorage.clear()
    getMock.mockResolvedValue(activeSession())
    exportMock.mockReset()
  })

  it('渲染工具条与时间线条目（已移除状态徽标、#序号、页内标题与返回按钮）', async () => {
    render(<SessionView sessionId={1} />)

    expect(await screen.findByText(/条目 2 条/)).toBeInTheDocument()
    // 界面原型 02：SessionView 不再渲染页内大标题、返回按钮、状态小标签与序号
    expect(screen.queryByRole('heading', { name: '测试会话' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /返回/ })).not.toBeInTheDocument()
    expect(screen.queryByText('记录中')).not.toBeInTheDocument()
    expect(document.querySelector('.status-badge')).toBeNull()
    expect(document.querySelector('.entry-seq')).toBeNull()
    const list = screen.getByRole('list')
    expect(list.querySelector('.entry-type-dot')).toBeTruthy()
    expect(within(list).getByText('目标')).toBeInTheDocument()
    expect(within(list).getByText('完成目标')).toBeInTheDocument()
    expect(within(list).getByText('错误')).toBeInTheDocument()
    expect(within(list).getByText('报错了')).toBeInTheDocument()
    expect(within(list).getByText('09:02')).toBeInTheDocument()
    expect(screen.getByText(/条目 2 条/)).toBeInTheDocument()
  })

  it('页内快速记录框已删除；卡片保留「图标+节点」并把编辑/删除改为纯图标按钮', async () => {
    render(<SessionView sessionId={1} />)
    await screen.findByText(/条目 2 条/)

    expect(document.querySelector('.quick-entry-bar')).toBeNull()
    expect(screen.queryByLabelText('记录内容')).not.toBeInTheDocument()
    expect(screen.getByText('完成目标')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '节点' }).length).toBe(2)
    expect(screen.getAllByRole('button', { name: '编辑条目' }).length).toBe(2)
    expect(screen.getAllByRole('button', { name: '删除条目' }).length).toBe(2)
    expect(screen.queryByText('插入')).not.toBeInTheDocument()
  })

  it('refreshSignal 变化：重载第 1 页并展示外部写入的新条目（快速记录后刷新）', async () => {
    const created: Entry = {
      id: 13,
      sessionId: 1,
      seq: 3,
      type: 'decision',
      contentMd: '全局快速记录的新条目',
      tags: [],
      createdAt: '2025-06-01T09:20:00',
    }
    getMock
      .mockResolvedValueOnce(activeSession())
      .mockResolvedValueOnce({ ...activeSession(), entryTotal: 3, entries: [...(activeSession().entries ?? []), created] })
    const { rerender } = render(<SessionView sessionId={1} refreshSignal={0} />)
    await screen.findByText(/条目 2 条/)
    expect(getMock).toHaveBeenCalledTimes(1)

    rerender(<SessionView sessionId={1} refreshSignal={1} />)

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2))
    expect(getMock).toHaveBeenLastCalledWith(1, 1, 50, 'desc') // 重载第 1 页（PAGE_SIZE=50，倒序最新在前）
    expect(await screen.findByText('全局快速记录的新条目')).toBeInTheDocument()
    expect(screen.getByText(/条目 3 条/)).toBeInTheDocument()
  })

  it('onEntryCountChange：会话加载完成与条目数变化时上报（entryTotal 优先）', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    deleteEntryMock.mockResolvedValue(undefined)
    const onCount = vi.fn()
    render(<SessionView sessionId={1} onEntryCountChange={onCount} />)
    await screen.findByText(/条目 2 条/)

    await waitFor(() => expect(onCount).toHaveBeenCalledWith(2))

    // 删除条目后条目总数变化 → 再次上报（工作区头 meta 跟随）
    fireEvent.click(screen.getAllByRole('button', { name: '删除条目' })[1])
    await waitFor(() => expect(onCount).toHaveBeenCalledWith(1))
  })

  it('onEntryCountChange：entryTotal 缺失时回退已加载条目数', async () => {
    const noTotal = { ...activeSession(), entryTotal: undefined }
    getMock.mockResolvedValue(noTotal)
    const onCount = vi.fn()
    render(<SessionView sessionId={1} onEntryCountChange={onCount} />)
    await screen.findByText(/条目 2 条/)

    await waitFor(() => expect(onCount).toHaveBeenCalledWith(2))
  })

  it('编辑条目：改内容保存调用更新接口并刷新显示', async () => {
    updateEntryMock.mockResolvedValue({ id: 12, sessionId: 1, seq: 2, type: 'error', contentMd: '改后的内容', tags: [], createdAt: '2025-06-01T09:10:00' })
    render(<SessionView sessionId={1} onBack={() => {}} />)
    await screen.findByText('报错了')

    fireEvent.click(screen.getAllByRole('button', { name: '编辑条目' })[1])
    fireEvent.change(screen.getByLabelText('编辑内容'), { target: { value: '改后的内容' } })
    fireEvent.click(screen.getByText('保存'))

    await waitFor(() => expect(updateEntryMock).toHaveBeenCalledWith(12, { contentMd: '改后的内容', type: 'error' }))
    expect(await screen.findByText('改后的内容')).toBeInTheDocument()
  })

  it('删除条目：二次确认后调用删除接口', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    deleteEntryMock.mockResolvedValue(undefined)
    render(<SessionView sessionId={1} onBack={() => {}} />)
    await screen.findByText('报错了')

    fireEvent.click(screen.getAllByRole('button', { name: '删除条目' })[1])

    await waitFor(() => expect(deleteEntryMock).toHaveBeenCalledWith(12))
  })

  it('阶段总结：写入 review 条目并刷新，不锁死记录流', async () => {
    const withSummary: Session = {
      ...activeSession(),
      entryTotal: 3,
      entries: [
        ...(activeSession().entries ?? []),
        { id: 13, sessionId: 1, seq: 3, type: 'review', contentMd: '总结内容', tags: [], createdAt: '2025-06-01T11:00:00' },
      ],
    }
    getMock.mockResolvedValueOnce(activeSession()).mockResolvedValueOnce(withSummary)
    addEntryMock.mockResolvedValue({ id: 13, sessionId: 1, seq: 3, type: 'review', contentMd: '总结内容', tags: [] })
    render(<SessionView sessionId={1} onBack={() => {}} />)
    await screen.findByText(/条目 2 条/)

    fireEvent.click(screen.getByRole('button', { name: '阶段总结' }))
    fireEvent.change(screen.getByLabelText('阶段总结'), { target: { value: '总结内容' } })
    fireEvent.click(screen.getByRole('button', { name: '保存总结' }))

    await waitFor(() => expect(addEntryMock).toHaveBeenCalledWith(1, { type: 'review', contentMd: '总结内容' }))
    expect(updateSessionMock).not.toHaveBeenCalled()
    expect(await screen.findByText('总结内容')).toBeInTheDocument()
    expect(screen.getByText(/条目 3 条/)).toBeInTheDocument()
  })

  it('无限滚动：哨兵进入视口自动加载下一页（每页 50，无「加载更多」按钮）', async () => {
    const makeEntries = (from: number, count: number, content: string): Entry[] =>
      Array.from({ length: count }, (_, i) => ({
        id: from + i,
        sessionId: 1,
        seq: from + i,
        type: 'note',
        contentMd: `${content}${i + 1}`,
        tags: [],
        createdAt: '2025-06-01T09:00:00',
      }))
    getMock
      .mockResolvedValueOnce({ ...activeSession(), entryTotal: 51, entries: makeEntries(1, 50, '条目') })
      .mockResolvedValueOnce({ ...activeSession(), entryTotal: 51, entries: makeEntries(51, 1, '最后') })
    render(<SessionView sessionId={1} onBack={() => {}} />)
    await screen.findByText('条目1')

    expect(screen.queryByText('加载更多')).not.toBeInTheDocument()
    expect(MockIntersectionObserver.instances.length).toBeGreaterThan(0)
    const last = MockIntersectionObserver.instances[MockIntersectionObserver.instances.length - 1]
    last.triggerIntersect()

    await waitFor(() => expect(getMock).toHaveBeenLastCalledWith(1, 2, 50, 'desc'))
    expect(await screen.findByText('最后1')).toBeInTheDocument()
  })

  it('倒序加载与跨页跳转：首次请求传 desc，目标条目在第 2 页时自动翻页定位并高亮', async () => {
    const page1: Entry[] = [
      { id: 201, sessionId: 1, seq: 2, type: 'artifact', contentMd: '较新条目', tags: [], createdAt: '2025-06-02T10:00:00' },
    ]
    const page2: Entry[] = [
      { id: 101, sessionId: 1, seq: 1, type: 'goal', contentMd: '较早目标条目', tags: [], createdAt: '2025-06-01T09:00:00' },
    ]
    getMock
      .mockResolvedValueOnce({ ...activeSession(), entryTotal: 2, entries: page1 })
      .mockResolvedValueOnce({ ...activeSession(), entryTotal: 2, entries: page2 })
    render(<SessionView sessionId={1} initialPage={1} initialHighlightEntryId={101} />)

    await waitFor(() => expect(getMock).toHaveBeenCalledWith(1, 1, 50, 'desc'))
    await waitFor(() => expect(getMock).toHaveBeenCalledWith(1, 2, 50, 'desc'))
    const target = await screen.findByText('较早目标条目')
    expect(target.closest('li')?.classList.contains('entry-flash')).toBe(true)
  })

  it('Ctrl+E 不再由会话页处理（全局快速记录条由 App 统一接管，03 §5）', async () => {
    render(<SessionView sessionId={1} />)
    await screen.findByText(/条目 2 条/)

    fireEvent.keyDown(document, { key: 'e', ctrlKey: true })

    // 页内已无快速记录输入框，Ctrl+E 不会在会话页聚焦任何元素
    expect(screen.queryByLabelText('记录内容')).not.toBeInTheDocument()
  })

  it('不再渲染重型 Git 时间线面板与 commit 徽标', async () => {
    const s: Session = {
      ...activeSession(),
      repoPath: 'D:/repo',
      entries: [
        ...(activeSession().entries ?? []),
        { id: 13, sessionId: 1, seq: 3, type: 'artifact', contentMd: '构建产物 13', tags: [], commits: ['1'.repeat(40)], createdAt: '2025-06-01T09:20:00' },
      ],
    }
    getMock.mockResolvedValue(s)
    render(<SessionView sessionId={1} />)
    await screen.findByText('构建产物 13')

    expect(screen.queryByText(/Git 时间线/)).not.toBeInTheDocument()
    expect(screen.queryByText(/检测到新提交/)).not.toBeInTheDocument()
    expect(document.querySelector('.commit-badge')).toBeNull()
  })

  it('条目卡片 Markdown 渲染：粗体/列表/代码块（06 §9）', async () => {
    const s = activeSession()
    s.entries = [
      ...(s.entries ?? []),
      { id: 13, sessionId: 1, seq: 3, type: 'note', contentMd: '**加粗文本** 与\n\n- 列表项甲\n- 列表项乙\n\n```js\nconst x = 1\n```', tags: [], createdAt: '2025-06-01T09:20:00' },
    ]
    getMock.mockResolvedValue(s)
    render(<SessionView sessionId={1} onBack={() => {}} />)

    const strong = await screen.findByText('加粗文本')
    expect(strong.tagName).toBe('STRONG')
    expect(screen.getByText('列表项甲').tagName).toBe('LI')
    expect(screen.getByText('const x = 1')).toBeInTheDocument()
  })

  it('导出 Markdown：调用导出接口并触发浏览器下载（03 §3.5 头部导出入口）', async () => {
    // jsdom 未实现 createObjectURL/revokeObjectURL：直接装桩并还原
    const origCreate = URL.createObjectURL
    const origRevoke = URL.revokeObjectURL
    const createSpy = vi.fn(() => 'blob:mock')
    const revokeSpy = vi.fn()
    URL.createObjectURL = createSpy
    URL.revokeObjectURL = revokeSpy
    try {
      exportMock.mockResolvedValue('---\nformat: trailmind-session\n---')
      render(<SessionView sessionId={1} onBack={() => {}} />)
      await screen.findByText(/条目 2 条/)

      fireEvent.click(screen.getByText('导出 Markdown'))

      await waitFor(() => expect(exportMock).toHaveBeenCalledWith(1))
      expect(createSpy).toHaveBeenCalled()
      expect(revokeSpy).toHaveBeenCalled()
    } finally {
      URL.createObjectURL = origCreate
      URL.revokeObjectURL = origRevoke
    }
  })
})
