// 应用壳层测试（路线A精修版：防串台、Git 浮层、Logo 回画布、去标签、极简扁平侧栏、浏览器去冗余顶栏）。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from './App'
import type { AppSettings, Mindmap } from './api/types'
import { fetchHealth } from './api/health'
import { createWorkspace, fetchWorkspaces, fetchWorkspace, updateWorkspace } from './api/workspaces'
import { createMindmap, getMindmap, listMindmaps, renameMindmap } from './api/mindmaps'
import { createSession, getSession, listSessions } from './api/sessions'
import { getCommits, getRepoStatus } from './api/git'
import { getMindmapLinks, getMindmapLinkSummary, getSessionLinks } from './api/linkage'
import { fetchSettings, updateSettings } from './api/settings'
import { searchGlobal } from './api/search'
import { addEntry } from './api/entries'
import { useAppStore } from './store/useAppStore'

// ---- 重型视图桩 ----
vi.mock('./features/mindmap/MindMapEditor', async () => {
  const React = await import('react')
  const MindMapEditor = React.forwardRef(
    (
      props: {
        mindmapId: number
        onViewState?: (s: unknown) => void
        onQuickRecord?: (input: { type: string; contentMd: string }) => Promise<{ ok: boolean; message: string }>
      },
      ref: unknown,
    ) => {
      React.useImperativeHandle(ref as never, () => ({
        addNode: vi.fn(),
        linkEntryToSelected: vi.fn(async () => '过程记录'),
      }))
      const [hasSelectedNode, setHasSelectedNode] = React.useState(false)
      React.useEffect(() => {
        setHasSelectedNode(false)
      }, [props.mindmapId])
      React.useEffect(() => {
        props.onViewState?.({
          nodeCount: 6,
          dirty: false,
          saving: false,
          entryCount: 5,
          sessionId: 5,
          hasSelectedNode,
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [props.mindmapId, hasSelectedNode])
      return React.createElement(
        'div',
        { 'data-testid': 'mm-editor' },
        `导图编辑器 #${props.mindmapId}`,
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () => setHasSelectedNode(true),
          },
          '模拟选中节点',
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () => setHasSelectedNode(false),
          },
          '模拟点击空白',
        ),
        props.onQuickRecord
          ? React.createElement(
              'button',
              {
                type: 'button',
                onClick: () => void props.onQuickRecord?.({ type: 'action', contentMd: '先净化，再修复' }),
              },
              '模拟检视栏记录',
            )
          : null,
      )
    },
  )
  MindMapEditor.displayName = 'MindMapEditorStub'
  return { MindMapEditor }
})
vi.mock('./features/session/SessionView', async () => {
  const React = await import('react')
  const SessionView = (props: { sessionId: number; onEntryCountChange?: (n: number) => void }) => {
    React.useEffect(() => {
      props.onEntryCountChange?.(7)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    return React.createElement('div', { 'data-testid': 'session-view' }, `会话视图 #${props.sessionId}`)
  }
  return { PAGE_SIZE: 50, SessionView }
})
vi.mock('./features/settings/SettingsPanel', () => ({
  SettingsPanel: ({ onClose, initialTab }: { onClose?: () => void; initialTab?: string }) => (
    <div data-testid="settings-panel" data-tab={initialTab ?? 'general'}>
      设置弹窗{initialTab === 'mcp' ? '·MCP' : ''}
      <button onClick={onClose}>关闭</button>
    </div>
  ),
}))

// ---- API ----
vi.mock('./api/health', () => ({ fetchHealth: vi.fn() }))
vi.mock('./api/workspaces', () => ({
  fetchWorkspaces: vi.fn(),
  fetchWorkspace: vi.fn(),
  createWorkspace: vi.fn(),
  updateWorkspace: vi.fn(),
  deleteWorkspace: vi.fn(),
}))
vi.mock('./api/mindmaps', () => ({
  listMindmaps: vi.fn(),
  createMindmap: vi.fn(),
  getMindmap: vi.fn(),
  saveMindmap: vi.fn(),
  deleteMindmap: vi.fn(),
  renameMindmap: vi.fn(),
  exportMindmap: vi.fn(),
}))
vi.mock('./api/sessions', () => ({
  listSessions: vi.fn(),
  createSession: vi.fn(),
  deleteSession: vi.fn(),
  getSession: vi.fn(),
  updateSession: vi.fn(),
  exportSessionMarkdown: vi.fn(),
}))
vi.mock('./api/git', () => ({
  getRepoStatus: vi.fn(),
  getCommits: vi.fn(),
  getSessionCommits: vi.fn(),
  getCommitDetail: vi.fn(),
  getCommitDiff: vi.fn(),
  bindCommits: vi.fn(),
  unbindCommit: vi.fn(),
}))
vi.mock('./api/linkage', () => ({
  getMindmapLinks: vi.fn(),
  getMindmapLinkSummary: vi.fn(),
  getNodeLinks: vi.fn(),
  replaceNodeLinks: vi.fn(),
  searchMindmapNodes: vi.fn(),
  getEntryNodes: vi.fn(),
  getSessionLinks: vi.fn(),
  getRecentEntries: vi.fn(),
}))
vi.mock('./api/settings', () => ({ fetchSettings: vi.fn(), updateSettings: vi.fn() }))
vi.mock('./api/search', () => ({ searchGlobal: vi.fn() }))
vi.mock('./api/entries', () => ({ addEntry: vi.fn(), updateEntry: vi.fn(), deleteEntry: vi.fn() }))
vi.mock('./api/backup', () => ({ exportBackup: vi.fn(), importBackup: vi.fn() }))

const healthMock = vi.mocked(fetchHealth)
const workspacesMock = vi.mocked(fetchWorkspaces)
const fetchWorkspaceMock = vi.mocked(fetchWorkspace)
const createWorkspaceMock = vi.mocked(createWorkspace)
const updateWorkspaceMock = vi.mocked(updateWorkspace)
const listMindmapsMock = vi.mocked(listMindmaps)
const createMindmapMock = vi.mocked(createMindmap)
const renameMindmapMock = vi.mocked(renameMindmap)
const getMindmapMock = vi.mocked(getMindmap)
const listSessionsMock = vi.mocked(listSessions)
const createSessionMock = vi.mocked(createSession)
const getSessionMock = vi.mocked(getSession)
const repoStatusMock = vi.mocked(getRepoStatus)
const commitsMock = vi.mocked(getCommits)
const getMindmapLinksMock = vi.mocked(getMindmapLinks)
const getMindmapLinkSummaryMock = vi.mocked(getMindmapLinkSummary)
const getSessionLinksMock = vi.mocked(getSessionLinks)
const settingsMock = vi.mocked(fetchSettings)
const updateSettingsMock = vi.mocked(updateSettings)
const searchMock = vi.mocked(searchGlobal)
const addEntryMock = vi.mocked(addEntry)

const ws = {
  id: 1,
  name: '项目A',
  repoPath: null,
  mindmapCount: 2,
  sessionCount: 1,
  description: null,
  updatedAt: '2026-12-25T19:30:00',
}
const ws2 = {
  id: 2,
  name: '项目B',
  repoPath: null,
  mindmapCount: 1,
  sessionCount: 0,
  description: null,
  updatedAt: '2026-12-24T19:30:00',
}
const mindmap = { id: 10, workspaceId: 1, name: '导图A', nodeCount: 2, updatedAt: '2026-11-22T09:00:00' }
const mindmap2 = { id: 11, workspaceId: 1, name: '导图B', nodeCount: 4, updatedAt: '2026-11-23T09:00:00' }
const mindmapWs2 = { id: 20, workspaceId: 2, name: '项目B主图', nodeCount: 3, updatedAt: '2026-12-24T09:00:00' }
const session = {
  id: 5,
  workspaceId: 1,
  title: '会话A',
  status: 'active' as const,
  startedAt: '2026-11-22T09:00:00',
  entryCount: 2,
}

const baseSettings: AppSettings = {
  theme: 'light',
  defaultRepoPath: null,
  database: { host: '127.0.0.1', port: 3306, database: 'trailmind', username: 'root', passwordConfigured: true },
}

describe('App 壳层（路线A精修版）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAppStore.setState({ health: null, workspaces: [], loading: false, creating: false, error: null })
    window.localStorage.clear()
    delete (window as { runtime?: unknown }).runtime
    document.documentElement.dataset.theme = 'light'
    document.documentElement.style.colorScheme = 'light'
    healthMock.mockResolvedValue({ status: 'ok', app: 'trailmind', version: '0.0.1' })
    workspacesMock.mockResolvedValue([ws])
    fetchWorkspaceMock.mockResolvedValue(ws)
    createWorkspaceMock.mockResolvedValue({ id: 3, name: '新项目', updatedAt: '2026-12-25T20:00:00' })
    updateWorkspaceMock.mockResolvedValue({ ...ws, name: '项目A-改' })
    listMindmapsMock.mockResolvedValue([mindmap])
    createMindmapMock.mockResolvedValue({ id: 12, name: '新导图', nodeCount: 1 })
    renameMindmapMock.mockResolvedValue({ ...mindmap, name: '导图A-改' })
    getMindmapMock.mockResolvedValue({ ...mindmap, contentJson: '' })
    listSessionsMock.mockResolvedValue([session])
    createSessionMock.mockResolvedValue({ ...session, id: 6, title: '新会话' })
    getSessionMock.mockResolvedValue({ ...session, entries: [], entryTotal: 2 })
    repoStatusMock.mockResolvedValue({ path: '/repo', head: null, branch: 'master' })
    commitsMock.mockResolvedValue([])
    getMindmapLinksMock.mockResolvedValue({})
    getMindmapLinkSummaryMock.mockResolvedValue({})
    getSessionLinksMock.mockResolvedValue({})
    settingsMock.mockResolvedValue(baseSettings)
    updateSettingsMock.mockResolvedValue(baseSettings)
    searchMock.mockResolvedValue({ query: '', mindmaps: [], entries: [], sessions: [] })
    addEntryMock.mockResolvedValue({ id: 99, sessionId: 5, seq: 3, type: 'action', contentMd: '记录', tags: [] })
  })

  it('无工作区时渲染欢迎空态，且浏览器模式下隐藏全局顶栏与窗口按钮', async () => {
    workspacesMock.mockResolvedValue([])
    const { container } = render(<App />)
    expect(container.querySelector('.titlebar')).toBeFalsy()
    expect(container.querySelector('.win-controls')).toBeFalsy()
    expect(container.querySelector('.desktop.is-browser')).toBeTruthy()
    expect(container.querySelector('.capture')).toBeFalsy()
    expect(container.querySelector('.workspace')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('在左侧新建一个项目开始，或从已有项目进入。')).toBeInTheDocument())
  })

  it('Wails 桌面壳环境（存在 window.runtime.WindowMinimise）才渲染顶栏与窗口按钮，且精简重复 Logo/英文名/主题按钮', async () => {
    ;(window as unknown as { runtime: Record<string, unknown> }).runtime = {
      WindowMinimise: vi.fn(),
      WindowToggleMaximise: vi.fn(),
      WindowIsMaximised: vi.fn().mockResolvedValue(false),
      Quit: vi.fn(),
    }
    const { container } = render(<App />)
    await waitFor(() => expect(container.querySelector('.titlebar')).toBeTruthy())
    expect(container.querySelector('.win-controls')).toBeTruthy()
    expect(screen.getByText('思迹')).toBeInTheDocument()
    expect(container.querySelector('.brand-en')).toBeFalsy()
    expect(container.querySelector('.theme-btn')).toBeFalsy()
    expect(container.querySelector('.side-logo-btn')).toBeFalsy()
  })

  it('有工作区和导图时默认隐藏右侧检视栏，选中节点展开、点空白隐藏', async () => {
    const { container } = render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())
    expect(container.querySelector('.inspector')).toBeFalsy()
    expect(container.querySelector('.body.flat')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('6 个节点 · 5 条记录')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '模拟选中节点' }))
    await waitFor(() => expect(container.querySelector('.inspector')).toBeTruthy())
    expect(container.querySelector('.body.flat')).toBeFalsy()

    fireEvent.click(screen.getByRole('button', { name: '模拟点击空白' }))
    await waitFor(() => expect(container.querySelector('.inspector')).toBeFalsy())
    expect(container.querySelector('.body.flat')).toBeTruthy()
  })

  it('切换项目绝不串开上一个项目的导图（loadedWsId 守卫）', async () => {
    workspacesMock.mockResolvedValue([ws, ws2])
    let resolveWs2!: (value: Mindmap[]) => void
    listMindmapsMock.mockImplementation((wsId) => {
      if (wsId === 1) return Promise.resolve([mindmap])
      return new Promise<Mindmap[]>((resolve) => {
        resolveWs2 = resolve
      })
    })
    listSessionsMock.mockImplementation((wsId) => Promise.resolve(wsId === 1 ? [session] : []))

    render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #10'))

    // 切换至项目B，在其导图请求尚未返回期间绝不能打开项目A的 #10
    fireEvent.click(screen.getByRole('button', { name: '项目B' }))
    await waitFor(() => expect(screen.queryByTestId('mm-editor')).not.toBeInTheDocument())

    // 项目B请求返回后准确打开 #20，再切回项目A准确打开 #10
    resolveWs2([mindmapWs2])
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #20'))

    fireEvent.click(screen.getByRole('button', { name: '项目A' }))
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #10'))
  })

  it('点击顶部 master 分支按钮弹出 Git 提交浮层而非跳转设置', async () => {
    workspacesMock.mockResolvedValue([{ ...ws, repoPath: 'E:/repo' }])
    commitsMock.mockResolvedValue([
      {
        hash: 'abcdef1234567890abcdef1234567890abcdef12',
        author: '开发者',
        time: '2026-12-25T19:00:00',
        message: 'feat: 完成路线A极简侧栏',
        files: ['App.tsx'],
      },
    ])

    render(<App />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'master' })).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'master' }))
    const dialog = await screen.findByRole('dialog', { name: '仓库与最近提交' })
    expect(within(dialog).getByText('E:/repo')).toBeInTheDocument()
    expect(within(dialog).getByText('abcdef1')).toBeInTheDocument()
    expect(within(dialog).getByText('feat: 完成路线A极简侧栏')).toBeInTheDocument()
    expect(screen.queryByTestId('settings-panel')).not.toBeInTheDocument()

    // 从浮层可一键跳转到时间线
    fireEvent.click(within(dialog).getByRole('button', { name: /在时间线中查看完整提交/ }))
    await waitFor(() => expect(screen.getByTestId('session-view')).toBeInTheDocument())
  })

  it('点击左上角 Logo 从时间线返回当前项目主画布；在当前导图重复点击不卡加载中；设置弹窗不卸载画布', async () => {
    ;(window as unknown as { runtime: Record<string, unknown> }).runtime = {
      WindowMinimise: vi.fn(),
      WindowToggleMaximise: vi.fn(),
      WindowIsMaximised: vi.fn().mockResolvedValue(false),
      Quit: vi.fn(),
    }
    const { container } = render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #10'))
    await waitFor(() => expect(screen.getByText('6 个节点 · 5 条记录')).toBeInTheDocument())
    expect(container.querySelector('.side-logo-btn')).toBeFalsy()

    // 已在当前导图时重复点击 Logo：统计信息不得变成「加载中…」
    fireEvent.click(screen.getByRole('button', { name: '思迹返回画布' }))
    expect(screen.getByText('6 个节点 · 5 条记录')).toBeInTheDocument()
    expect(screen.queryByText('加载中…')).not.toBeInTheDocument()

    // 打开 AI 接入弹窗，底层导图保持挂载
    fireEvent.click(screen.getByRole('button', { name: 'AI 接入' }))
    await waitFor(() => expect(screen.getByTestId('settings-panel')).toHaveTextContent('设置弹窗·MCP'))
    expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #10')

    // 关闭弹窗无缝回到画布
    fireEvent.click(within(screen.getByTestId('settings-panel')).getByRole('button', { name: '关闭' }))
    await waitFor(() => expect(screen.queryByTestId('settings-panel')).not.toBeInTheDocument())
    expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #10')

    // 进入时间线再点 Logo 返回主画布
    const sideNav = screen.getByRole('navigation', { name: '快捷入口' })
    fireEvent.click(within(sideNav).getByRole('button', { name: '时间线' }))
    await waitFor(() => expect(screen.getByTestId('session-view')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '思迹返回画布' }))
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #10'))
  })

  it('后端不可用时显示错误横幅而非白屏', async () => {
    healthMock.mockRejectedValue(new Error('无法连接后端服务'))
    workspacesMock.mockRejectedValue(new Error('无法连接后端服务'))
    render(<App />)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('无法连接后端服务'))
  })

  it('侧栏极简扁平列表支持固定到顶部/取消固定与新建项目，且移除标签入口', async () => {
    workspacesMock.mockResolvedValue([ws, ws2])
    const { container } = render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())

    expect(container.querySelector('.tag-cloud')).toBeFalsy()
    expect(container.querySelector('.commits')).toBeFalsy()
    expect(screen.queryByTestId('tag-section')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '更多操作：项目B' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '固定到顶部' }))
    expect(screen.getByLabelText('已固定项目')).toBeInTheDocument()
    expect(within(screen.getByLabelText('已固定项目')).getByText('项目B')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '更多操作：项目B' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '取消固定' }))
    expect(screen.queryByLabelText('已固定项目')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '新建项目' }))
    const input = await screen.findByPlaceholderText('输入项目名称')
    fireEvent.change(input, { target: { value: '新项目' } })
    fireEvent.submit(input.closest('form')!)
    await waitFor(() => expect(createWorkspaceMock).toHaveBeenCalledWith('新项目'))
    // 新建项目后自动创建第一张「主导图」并直达画布
    await waitFor(() => expect(createMindmapMock).toHaveBeenCalledWith(3, '主导图'))
  })

  it('顶部面包屑导图切换器支持切换导图与内联新建导图', async () => {
    listMindmapsMock.mockResolvedValue([mindmap, mindmap2])
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #10'))

    fireEvent.click(screen.getByRole('button', { name: /^导图A/ }))
    const dialog = await screen.findByRole('dialog', { name: '切换或新建导图' })
    fireEvent.click(within(dialog).getByRole('button', { name: /^导图B/ }))
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #11'))

    fireEvent.click(screen.getByRole('button', { name: /^导图B/ }))
    const dialog2 = await screen.findByRole('dialog', { name: '切换或新建导图' })
    const input = within(dialog2).getByPlaceholderText('输入导图名称')
    fireEvent.change(input, { target: { value: '新导图' } })
    fireEvent.submit(input.closest('form')!)
    await waitFor(() => expect(createMindmapMock).toHaveBeenCalledWith(1, '新导图'))
  })

  it('侧栏导航「时间线」、顶部 [画布|时间线] 切换器、面包屑返回画布与 ←/→ 历史栈联动', async () => {
    const { container } = render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())

    const headerSwitch = screen.getByRole('navigation', { name: '切换画布与时间线' })
    const wsRight = headerSwitch.closest('.ws-right') as HTMLElement
    const addNodeBtn = within(wsRight).getByRole('button', { name: '新建节点' })
    expect(addNodeBtn.compareDocumentPosition(headerSwitch) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(wsRight.lastElementChild).toBe(headerSwitch)
    expect(within(headerSwitch).getByRole('button', { name: '画布' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: '时间线', pressed: false }))
    await waitFor(() => expect(screen.getByTestId('session-view')).toBeInTheDocument())
    expect(within(headerSwitch).getByRole('button', { name: '时间线' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(wsRight).queryByRole('button', { name: '新建节点' })).not.toBeInTheDocument()
    expect(wsRight.lastElementChild).toBe(headerSwitch)
    expect(container.querySelector('.session-tabs')).toBeFalsy()
    expect(container.querySelector('.session-view-wrap')).toBeTruthy()
    expect(container.querySelector('.session-composer-wrap')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('7 条记录')).toBeInTheDocument())

    // 点击顶部切换器「画布」立即回到导图画布
    fireEvent.click(within(headerSwitch).getByRole('button', { name: '画布' }))
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())

    // 再次进入时间线，验证面包屑项目名也可一键回画布
    fireEvent.click(within(headerSwitch).getByRole('button', { name: '时间线' }))
    await waitFor(() => expect(screen.getByTestId('session-view')).toBeInTheDocument())
    fireEvent.click(screen.getByTitle('返回「项目A」画布'))
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'AI 接入' }))
    await waitFor(() => expect(screen.getByTestId('settings-panel')).toHaveTextContent('设置弹窗·MCP'))
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    await waitFor(() => expect(screen.queryByTestId('settings-panel')).not.toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '后退' }))
    await waitFor(() => expect(screen.getByTestId('session-view')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '前进' }))
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())
  })

  it('侧栏折叠为 56px 图标轨且条件渲染无重复节点', async () => {
    const { container } = render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())
    fireEvent.click(screen.getByLabelText('收起侧边栏'))
    await waitFor(() => expect(container.querySelector('.app')?.getAttribute('data-sidebar')).toBe('collapsed'))
    expect(container.querySelector('.side-rail')).toBeTruthy()
    expect(container.querySelector('.side-full')).toBeFalsy()
    fireEvent.click(screen.getByLabelText('展开侧边栏'))
    await waitFor(() => expect(container.querySelector('.app')?.getAttribute('data-sidebar')).toBe('expanded'))
    expect(container.querySelector('.side-full')).toBeTruthy()
    expect(container.querySelector('.side-rail')).toBeFalsy()
  })

  it('不再绑定 Ctrl+K/Ctrl+, 全局快捷键，改由侧栏按钮进入搜索与设置', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.queryByRole('dialog', { name: '全局搜索' })).not.toBeInTheDocument()
    fireEvent.keyDown(window, { key: ',', ctrlKey: true })
    expect(screen.queryByTestId('settings-panel')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '搜索或打开命令面板' }))
    expect(await screen.findByRole('dialog', { name: '全局搜索' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })

    const sideFooter = document.querySelector('.side-footer') as HTMLElement
    fireEvent.click(within(sideFooter).getByRole('button', { name: /设置/ }))
    await waitFor(() => expect(screen.getByTestId('settings-panel')).toBeInTheDocument())
  })

  it('侧栏底栏不再渲染主题切换按钮（已收口至设置弹窗的外观分组）', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())
    const sideFooter = document.querySelector('.side-footer') as HTMLElement
    expect(within(sideFooter).queryByRole('button', { name: /浅色|深色/ })).not.toBeInTheDocument()
    expect(within(sideFooter).getByRole('button', { name: /设置/ })).toBeInTheDocument()
  })

  it('导图检视栏回调 onQuickRecord 写入当前会话并挂接到选中节点', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '模拟检视栏记录' }))
    await waitFor(() => expect(addEntryMock).toHaveBeenCalledWith(5, { type: 'action', contentMd: '先净化，再修复' }))
  })

  it('工作区无会话时直接快速记录，后台静默创建记录流并写入条目', async () => {
    listSessionsMock.mockResolvedValue([])
    createSessionMock.mockResolvedValue({ ...session, id: 66, title: '项目A · 记录流' })
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '模拟检视栏记录' }))
    await waitFor(() => expect(createSessionMock).toHaveBeenCalledWith(1, { title: '项目A · 记录流' }))
    await waitFor(() => expect(addEntryMock).toHaveBeenCalledWith(66, { type: 'action', contentMd: '先净化，再修复' }))
  })

  it('有多张导图时在 A 导图内删除 A 立即跳到 B，点击撤销切回 A', async () => {
    listMindmapsMock.mockResolvedValue([mindmap, mindmap2])
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #10'))

    fireEvent.click(screen.getByRole('button', { name: /^导图A/ }))
    const dialog = await screen.findByRole('dialog', { name: '切换或新建导图' })
    fireEvent.click(within(dialog).getByRole('button', { name: '删除 导图A' }))

    await waitFor(() => expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #11'))
    fireEvent.click(await screen.findByRole('button', { name: '撤销' }))
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toHaveTextContent('导图编辑器 #10'))
  })

  it('点击阻止 mousedown 冒泡的画布区域（模拟 d3-zoom）也能立即关闭顶部切换浮层', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /^导图A/ }))
    expect(await screen.findByRole('dialog', { name: '切换或新建导图' })).toBeInTheDocument()

    const canvasEl = screen.getByTestId('mm-editor')
    const stopPropagation = (e: MouseEvent) => e.stopPropagation()
    canvasEl.addEventListener('mousedown', stopPropagation)
    fireEvent.mouseDown(canvasEl)
    canvasEl.removeEventListener('mousedown', stopPropagation)

    await waitFor(() => expect(screen.queryByRole('dialog', { name: '切换或新建导图' })).not.toBeInTheDocument())
  })
})
