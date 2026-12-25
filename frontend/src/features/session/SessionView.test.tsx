import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SessionView } from './SessionView'
import { exportSessionMarkdown, getSession, updateSession } from '../../api/sessions'
import { addEntry, deleteEntry, updateEntry } from '../../api/entries'
import { bindCommits, getCommitDetail, getCommitDiff, getCommits, getSessionCommits, unbindCommit } from '../../api/git'
import { MockIntersectionObserver } from '../../test/intersectionObserver'
import { gitSuggestKey } from './gitTimeline'
import type { Entry, GitCommit, Session } from '../../api/types'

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
vi.mock('../../api/git', () => ({
  getCommits: vi.fn(),
  getSessionCommits: vi.fn(),
  bindCommits: vi.fn(),
  unbindCommit: vi.fn(),
  getCommitDetail: vi.fn(),
  getCommitDiff: vi.fn(),
}))

const getMock = vi.mocked(getSession)
const updateSessionMock = vi.mocked(updateSession)
const exportMock = vi.mocked(exportSessionMarkdown)
const addEntryMock = vi.mocked(addEntry)
const updateEntryMock = vi.mocked(updateEntry)
const deleteEntryMock = vi.mocked(deleteEntry)
const getCommitsMock = vi.mocked(getCommits)
const getSessionCommitsMock = vi.mocked(getSessionCommits)
const bindMock = vi.mocked(bindCommits)
const unbindMock = vi.mocked(unbindCommit)
const detailMock = vi.mocked(getCommitDetail)
const diffMock = vi.mocked(getCommitDiff)

const H1 = '1'.repeat(40)
const H2 = '2'.repeat(40)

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

/** 带仓库的会话（触发 Git 轮询与面板）。 */
const gitSession = (): Session => ({
  ...activeSession(),
  repoPath: 'D:/repo',
  startHead: 'a'.repeat(40),
})

const commit = (hash: string, message: string, files = ['a.txt']): GitCommit => ({
  hash,
  author: '验证者',
  time: '2025-06-01T09:30:00',
  message,
  files,
})

describe('SessionView 会话详情页（时间线条目）', () => {
  beforeEach(() => {
    getMock.mockReset()
    updateSessionMock.mockReset()
    addEntryMock.mockReset()
    updateEntryMock.mockReset()
    deleteEntryMock.mockReset()
    getCommitsMock.mockReset()
    getSessionCommitsMock.mockReset()
    bindMock.mockReset()
    unbindMock.mockReset()
    MockIntersectionObserver.reset()
    localStorage.clear()
    getMock.mockResolvedValue(activeSession())
    getCommitsMock.mockResolvedValue([])
    getSessionCommitsMock.mockResolvedValue([])
    detailMock.mockReset()
    diffMock.mockReset()
    diffMock.mockResolvedValue({ hash: H1, files: [], truncated: false }) // 弹层 diff 预览默认空（既有用例不关心）
    exportMock.mockReset()
  })

  afterEach(() => {
    // 假定时器测试失败时防止污染后续用例（07 §6 轮询用例使用）
    vi.useRealTimers()
  })

  it('渲染状态徽标、工具条与时间线条目（页内标题/返回按钮已移除，由 App 工作区头承担）', async () => {
    render(<SessionView sessionId={1} />)

    expect(await screen.findByText('记录中')).toBeInTheDocument()
    // 界面原型 02：SessionView 不再渲染页内大标题与返回按钮
    expect(screen.queryByRole('heading', { name: '测试会话' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /返回/ })).not.toBeInTheDocument()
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
    await screen.findByText('记录中')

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
    await screen.findByText('记录中')
    expect(getMock).toHaveBeenCalledTimes(1)

    rerender(<SessionView sessionId={1} refreshSignal={1} />)

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2))
    expect(getMock).toHaveBeenLastCalledWith(1, 1, 50) // 重载第 1 页（PAGE_SIZE=50）
    expect(await screen.findByText('全局快速记录的新条目')).toBeInTheDocument()
    expect(screen.getByText(/条目 3 条/)).toBeInTheDocument()
  })

  it('onEntryCountChange：会话加载完成与条目数变化时上报（entryTotal 优先）', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    deleteEntryMock.mockResolvedValue(undefined)
    const onCount = vi.fn()
    render(<SessionView sessionId={1} onEntryCountChange={onCount} />)
    await screen.findByText('记录中')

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
    await screen.findByText('记录中')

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
    await screen.findByText('记录中')

    fireEvent.click(screen.getByRole('button', { name: '阶段总结' }))
    fireEvent.change(screen.getByLabelText('阶段总结'), { target: { value: '总结内容' } })
    fireEvent.click(screen.getByRole('button', { name: '保存总结' }))

    await waitFor(() => expect(addEntryMock).toHaveBeenCalledWith(1, { type: 'review', contentMd: '总结内容' }))
    expect(updateSessionMock).not.toHaveBeenCalled()
    expect(await screen.findByText('总结内容')).toBeInTheDocument()
    expect(screen.getByText('记录中')).toBeInTheDocument()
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

    await waitFor(() => expect(getMock).toHaveBeenLastCalledWith(1, 2, 50))
    expect(await screen.findByText('最后1')).toBeInTheDocument()
  })

  it('Ctrl+E 不再由会话页处理（全局快速记录条由 App 统一接管，03 §5）', async () => {
    render(<SessionView sessionId={1} />)
    await screen.findByText('记录中')

    fireEvent.keyDown(document, { key: 'e', ctrlKey: true })

    // 页内已无快速记录输入框，Ctrl+E 不会在会话页聚焦任何元素
    expect(screen.queryByLabelText('记录内容')).not.toBeInTheDocument()
  })

  // ---------- Git 绑定（07 §6 任务三） ----------

  it('无仓库会话：不请求 Git 接口也不渲染面板', async () => {
    render(<SessionView sessionId={1} onBack={() => {}} />)
    await screen.findByText('记录中')

    expect(getCommitsMock).not.toHaveBeenCalled()
    expect(getSessionCommitsMock).not.toHaveBeenCalled()
    expect(screen.queryByText(/Git 时间线/)).not.toBeInTheDocument()
  })

  it('Git 面板：展示提交（短 hash/信息/时间/作者/文件数）与绑定状态', async () => {
    getMock.mockResolvedValue(gitSession())
    getCommitsMock.mockResolvedValueOnce([commit(H1, 'feat: 第一个提交', ['a.txt', 'b.txt']), commit(H2, 'feat: 第二个提交')])
    getSessionCommitsMock.mockResolvedValueOnce([{ entryId: 11, commitHash: H1, repoPath: 'D:/repo' }])
    render(<SessionView sessionId={1} onBack={() => {}} />)
    await screen.findByText('记录中')

    fireEvent.click(screen.getByText(/Git 时间线（2 个提交 · 1 未绑定）/))

    expect(await screen.findByText(H1.slice(0, 7))).toBeInTheDocument()
    expect(screen.getByText('feat: 第一个提交')).toBeInTheDocument()
    expect(screen.getByText(/2 文件/)).toBeInTheDocument()
    expect(screen.getByText('已绑定 #1')).toBeInTheDocument()
    expect(screen.getByText('feat: 第二个提交')).toBeInTheDocument()
  })

  it('Git 面板空态：无提交显示空态引导（PRD C3.6 + 03 §7.2）', async () => {
    getMock.mockResolvedValue(gitSession())
    getCommitsMock.mockResolvedValueOnce([])
    getSessionCommitsMock.mockResolvedValueOnce([])
    render(<SessionView sessionId={1} onBack={() => {}} />)
    await screen.findByText('记录中')

    fireEvent.click(screen.getByText(/Git 时间线（0 个提交）/))

    expect(await screen.findByText(/尚未检测到提交，先关联仓库或完成一次 git commit/)).toBeInTheDocument()
  })

  it('5s 轮询发现新提交 → 建议卡片 → 一键绑定到最近条目并显示徽标', async () => {
    // shouldAdvanceTime 让假定时钟与真实时间 1:1 推进（RTL waitFor 可用），5s 间隔在约 5s 真实时间后触发，
    // 同时验证 07 §6 验收「新提交 ≤10s 内进入未绑定缓冲」的计时路径。
    vi.useFakeTimers({ shouldAdvanceTime: true })
    // 模拟后端绑定生效：初始 H1 已绑定到条目 11，绑定后 H2 进入绑定表 → 后续轮询不再弹建议
    const boundRows = [{ entryId: 11, commitHash: H1, repoPath: 'D:/repo' }]
    getMock.mockResolvedValue(gitSession())
    getCommitsMock
      .mockResolvedValueOnce([commit(H1, 'feat: 已有提交')])
      .mockResolvedValue([commit(H2, 'feat: 新提交'), commit(H1, 'feat: 已有提交')])
    getSessionCommitsMock.mockImplementation(async () => [...boundRows])
    bindMock.mockImplementation(async (_id, hashes) => {
      for (const h of hashes) boundRows.push({ entryId: 12, commitHash: h, repoPath: 'D:/repo' })
      return [...hashes]
    })
    render(<SessionView sessionId={1} onBack={() => {}} />)
    await screen.findByText('记录中')
    expect(screen.queryByText(/检测到新提交/)).not.toBeInTheDocument()

    // 新提交经 5s 轮询进入未绑定缓冲 → 建议卡片出现（PRD C3.2）
    await waitFor(() => expect(screen.queryAllByText(/检测到新提交/).length).toBeGreaterThan(0), { timeout: 7000 })

    fireEvent.click(screen.getByText('绑定到最近条目'))

    await waitFor(() => expect(bindMock).toHaveBeenCalledWith(12, [H2]))
    await waitFor(() => expect(screen.queryAllByText(/检测到新提交/).length).toBe(0))
    expect(screen.getByTitle(`查看提交详情 ${H2}`)).toHaveTextContent(H2.slice(0, 7))

    // 绑定生效后继续轮询：不再重复弹出建议
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })
    expect(screen.queryAllByText(/检测到新提交/).length).toBe(0)
    vi.useRealTimers()
  }, 15000)

  it('忽略建议：标记已见并持久化（同会话最多 3 次提醒配额见纯函数单测）', async () => {
    getMock.mockResolvedValue(gitSession())
    getCommitsMock.mockResolvedValue([commit(H1, 'feat: 提交')])
    getSessionCommitsMock.mockResolvedValue([])
    render(<SessionView sessionId={1} onBack={() => {}} />)
    await screen.findByText('记录中')
    await waitFor(() => expect(screen.queryAllByText(/检测到新提交/).length).toBeGreaterThan(0))

    fireEvent.click(screen.getByText('忽略'))

    await waitFor(() => expect(screen.queryAllByText(/检测到新提交/).length).toBe(0))
    const state = JSON.parse(localStorage.getItem(gitSuggestKey(1)) ?? '{}') as { dismissed: number; seenHashes: string[] }
    expect(state.dismissed).toBe(1)
    expect(state.seenHashes).toContain(H1)
  })

  it('条目 commit 徽标：展示短 hash，点击打开详情弹层（缓存优先）并支持解绑', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const s = gitSession()
    s.entries = [
      ...(s.entries ?? []),
      { id: 13, sessionId: 1, seq: 3, type: 'artifact', contentMd: '构建产物 13', tags: [], commits: [H1], createdAt: '2025-06-01T09:20:00' },
    ]
    getMock.mockResolvedValue(s)
    // 提交在 Git 面板缓存中 → 弹层直接展示，不再调详情接口
    getCommitsMock.mockResolvedValue([
      commit(H1, 'feat: 缓存提交\n\n正文第二行', ['a.txt', 'b.txt']),
    ])
    getSessionCommitsMock.mockResolvedValue([{ entryId: 13, commitHash: H1, repoPath: 'D:/repo' }])
    unbindMock.mockResolvedValue(undefined)
    render(<SessionView sessionId={1} onBack={() => {}} />)
    await screen.findByText('构建产物 13')

    const badge = screen.getByTitle(`查看提交详情 ${H1}`)
    expect(badge).toHaveTextContent(H1.slice(0, 7))
    fireEvent.click(badge)

    const dialog = await screen.findByRole('dialog', { name: '提交详情' })
    expect(within(dialog).getByText(H1)).toBeInTheDocument()
    expect(within(dialog).getByText(/验证者/)).toBeInTheDocument()
    expect(within(dialog).getByText(/feat: 缓存提交/)).toBeInTheDocument()
    expect(within(dialog).getByText('（2）')).toBeInTheDocument() // 变更文件数
    expect(within(dialog).getByText('a.txt')).toBeInTheDocument()
    expect(detailMock).not.toHaveBeenCalled() // 缓存命中

    fireEvent.click(within(dialog).getByText('解绑'))

    await waitFor(() => expect(unbindMock).toHaveBeenCalledWith(13, H1))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByTitle(`查看提交详情 ${H1}`)).not.toBeInTheDocument()
  })

  it('commit 详情弹层：缓存未命中时走详情接口（绑定提交超出面板 50 条窗口）', async () => {
    const s = gitSession()
    s.entries = [
      ...(s.entries ?? []),
      { id: 13, sessionId: 1, seq: 3, type: 'artifact', contentMd: '构建产物 13', tags: [], commits: [H1], createdAt: '2025-06-01T09:20:00' },
    ]
    getMock.mockResolvedValue(s)
    detailMock.mockResolvedValue(commit(H1, 'feat: 历史提交', ['old.txt']))
    render(<SessionView sessionId={1} onBack={() => {}} />)
    await screen.findByText('构建产物 13')

    fireEvent.click(screen.getByTitle(`查看提交详情 ${H1}`))

    const dialog = await screen.findByRole('dialog', { name: '提交详情' })
    await waitFor(() => expect(detailMock).toHaveBeenCalledWith('D:/repo', H1))
    expect(await within(dialog).findByText(/feat: 历史提交/)).toBeInTheDocument()
    expect(within(dialog).getByText('old.txt')).toBeInTheDocument()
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
      await screen.findByText('记录中')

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
