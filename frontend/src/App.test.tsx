// 应用壳层测试（界面原型 02 严格实装）：40px 顶栏 / 60px 工作区头 / 248px 侧栏（折叠 56px 轨道）/
// 三栏 body / 72px 快速记录条；导图 / 会话 / 设置 / 标签视图用桩组件隔离重型实现（各自有单测）。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from './App'
import type { AppSettings } from './api/types'
import { fetchHealth } from './api/health'
import { createWorkspace, fetchWorkspaces, updateWorkspace } from './api/workspaces'
import { createMindmap, getMindmap, listMindmaps, renameMindmap } from './api/mindmaps'
import { createSession, getSession, listSessions } from './api/sessions'
import { listTags } from './api/tags'
import { getCommits, getRepoStatus } from './api/git'
import { getMindmapLinks, getSessionLinks } from './api/linkage'
import { fetchSettings, updateSettings } from './api/settings'
import { searchGlobal } from './api/search'
import { addEntry } from './api/entries'
import { fetchWorkspace } from './api/workspaces'

// ---- 重型视图桩 ----
vi.mock('./features/mindmap/MindMapEditor', async () => {
  const React = await import('react')
  const MindMapEditor = React.forwardRef((props: { onViewState?: (s: unknown) => void }, ref: unknown) => {
    React.useImperativeHandle(ref as never, () => ({
      requestMode: vi.fn(),
      addNode: vi.fn(),
      linkEntryToSelected: vi.fn(async () => '过程记录'),
    }))
    React.useEffect(() => {
      props.onViewState?.({
        mode: 'tree',
        nodeCount: 6,
        dirty: false,
        saving: false,
        entryCount: 5,
        sessionId: 5,
      })
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    return React.createElement('div', { 'data-testid': 'mm-editor' })
  })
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
  SettingsPanel: ({ onBack }: { onBack: () => void }) => (
    <div data-testid="settings-panel">
      设置面板
      <button onClick={onBack}>返回</button>
    </div>
  ),
}))
vi.mock('./features/tag/TagSection', () => ({
  TagSection: ({ initialTagId }: { initialTagId?: number }) => (
    <div data-testid="tag-section">标签面板 {initialTagId ?? ''}</div>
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
  batchDeleteWorkspaces: vi.fn(),
}))
vi.mock('./api/mindmaps', () => ({
  listMindmaps: vi.fn(),
  createMindmap: vi.fn(),
  getMindmap: vi.fn(),
  saveMindmap: vi.fn(),
  deleteMindmap: vi.fn(),
  renameMindmap: vi.fn(),
  batchDeleteMindmaps: vi.fn(),
  exportMindmap: vi.fn(),
}))
vi.mock('./api/sessions', () => ({
  listSessions: vi.fn(),
  createSession: vi.fn(),
  deleteSession: vi.fn(),
  getSession: vi.fn(),
  updateSession: vi.fn(),
  batchDeleteSessions: vi.fn(),
  exportSessionMarkdown: vi.fn(),
  exportSessionJson: vi.fn(),
}))
vi.mock('./api/tags', () => ({
  listTags: vi.fn(),
  createTag: vi.fn(),
  renameTag: vi.fn(),
  mergeTag: vi.fn(),
  deleteTag: vi.fn(),
  batchDeleteTags: vi.fn(),
  batchMergeTags: vi.fn(),
  filterEntriesByTag: vi.fn(),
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
const listTagsMock = vi.mocked(listTags)
const repoStatusMock = vi.mocked(getRepoStatus)
const commitsMock = vi.mocked(getCommits)
const getMindmapLinksMock = vi.mocked(getMindmapLinks)
const getSessionLinksMock = vi.mocked(getSessionLinks)
const settingsMock = vi.mocked(fetchSettings)
const updateSettingsMock = vi.mocked(updateSettings)
const searchMock = vi.mocked(searchGlobal)
const addEntryMock = vi.mocked(addEntry)

const ws = { id: 1, name: '项目A', repoPath: null, mindmapCount: 1, sessionCount: 1, description: null }
const mindmap = { id: 10, workspaceId: 1, name: '导图A', nodeCount: 2, updatedAt: '2026-11-22T09:00:00' }
const session = {
  id: 5,
  workspaceId: 1,
  title: '会话A',
  status: 'active' as const,
  startedAt: '2026-11-22T09:00:00',
  entryCount: 2,
}
const tag = { id: 3, workspaceId: 1, name: 'P0', entryCount: 1 }

const baseSettings: AppSettings = {
  theme: 'light',
  defaultRepoPath: null,
  keymap: null,
  database: { host: '127.0.0.1', port: 3306, database: 'trailmind', username: 'root', passwordConfigured: true },
}

/** 选择工作区：打开侧栏工作区 switcher → 点工作区行。 */
async function selectWorkspace(name = '项目A') {
  fireEvent.click(await screen.findByRole('button', { name: '工作区' }))
  fireEvent.click(await screen.findByText(name))
  await waitFor(() => expect(screen.getByRole('heading', { name })).toBeInTheDocument())
}

describe('App 壳层（原型 02）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    document.documentElement.dataset.theme = 'light'
    document.documentElement.style.colorScheme = 'light'
    healthMock.mockResolvedValue({ status: 'ok', app: 'trailmind', version: '0.0.1' })
    workspacesMock.mockResolvedValue([ws])
    fetchWorkspaceMock.mockResolvedValue(ws)
    createWorkspaceMock.mockResolvedValue({ id: 2, name: '新工作区' })
    updateWorkspaceMock.mockResolvedValue({ ...ws, name: '项目B' })
    listMindmapsMock.mockResolvedValue([mindmap])
    createMindmapMock.mockResolvedValue({ id: 11, name: '新导图', nodeCount: 1 })
    renameMindmapMock.mockResolvedValue({ ...mindmap, name: '导图B' })
    getMindmapMock.mockResolvedValue({ ...mindmap, contentJson: '' })
    listSessionsMock.mockResolvedValue([session])
    createSessionMock.mockResolvedValue({ ...session, id: 6, title: '新会话' })
    getSessionMock.mockResolvedValue({ ...session, entries: [], entryTotal: 2 })
    listTagsMock.mockResolvedValue([tag])
    repoStatusMock.mockResolvedValue({ path: '/repo', head: null, branch: null })
    commitsMock.mockResolvedValue([])
    getMindmapLinksMock.mockResolvedValue({})
    getSessionLinksMock.mockResolvedValue({})
    settingsMock.mockResolvedValue(baseSettings)
    updateSettingsMock.mockResolvedValue(baseSettings)
    searchMock.mockResolvedValue({ query: '', mindmaps: [], entries: [], sessions: [] })
    addEntryMock.mockResolvedValue({ id: 99, sessionId: 5, seq: 3, type: 'action', contentMd: '记录', tags: [] })
  })

  it('渲染 40px 顶栏、72px 快速记录条与欢迎空态', async () => {
    const { container } = render(<App />)
    expect(screen.getByText('思迹')).toBeInTheDocument()
    expect(screen.getByText('TrailMind')).toBeInTheDocument()
    expect(container.querySelector('.titlebar')).toBeTruthy()
    expect(container.querySelector('.capture')).toBeTruthy()
    expect(container.querySelector('.workspace')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('从左侧选择一个工作区进入。')).toBeInTheDocument())
  })

  it('后端不可用时显示错误横幅而非白屏', async () => {
    healthMock.mockRejectedValue(new Error('无法连接后端服务'))
    workspacesMock.mockRejectedValue(new Error('无法连接后端服务'))
    render(<App />)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('无法连接后端服务'))
  })

  it('选择工作区后显示工作区头与总览卡片', async () => {
    const { container } = render(<App />)
    await selectWorkspace()
    expect(container.querySelector('.body.flat')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('1 张导图 · 1 个会话')).toBeInTheDocument())
    const home = container.querySelector('.workspace-home') as HTMLElement
    expect(within(home).getByText('导图A')).toBeInTheDocument()
  })

  it('侧栏折叠为 56px 图标轨（data-sidebar 切换）', async () => {
    const { container } = render(<App />)
    await selectWorkspace()
    fireEvent.click(screen.getByLabelText('收起侧边栏'))
    await waitFor(() => expect(container.querySelector('.app')?.getAttribute('data-sidebar')).toBe('collapsed'))
    expect(container.querySelector('.side-rail')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('展开侧边栏'))
    await waitFor(() => expect(container.querySelector('.app')?.getAttribute('data-sidebar')).toBe('expanded'))
  })

  it('打开导图 → 画布列挂载编辑器，工作区头上报节点/记录数', async () => {
    const { container } = render(<App />)
    await selectWorkspace()
    const rows = await screen.findAllByRole('button', { name: /导图A/ })
    fireEvent.click(rows[0])
    await waitFor(() => expect(screen.getByTestId('mm-editor')).toBeInTheDocument())
    expect(screen.getByRole('group', { name: '画布模式' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('6 个节点 · 5 条记录')).toBeInTheDocument())
    expect(container.querySelector('.inspector')).toBeTruthy()
    expect(container.querySelector('.body.flat')).toBeFalsy()
  })

  it('打开会话 → 会话标签栏 + 会话视图，并上报条目数', async () => {
    const { container } = render(<App />)
    await selectWorkspace()
    const rows = await screen.findAllByRole('button', { name: /会话A/ })
    fireEvent.click(rows[0])
    await waitFor(() => expect(screen.getByTestId('session-view')).toBeInTheDocument())
    expect(container.querySelector('.session-tabs')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('7 条记录')).toBeInTheDocument())
  })

  it('Ctrl+K 打开全局搜索面板，Ctrl+, 打开设置视图', async () => {
    render(<App />)
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(await screen.findByRole('dialog', { name: '全局搜索' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.keyDown(window, { key: ',', ctrlKey: true })
    await waitFor(() => expect(screen.getByTestId('settings-panel')).toBeInTheDocument())
  })

  it('顶栏主题按钮切换并落库（浅色 → 深色）', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '深色' }))
    await waitFor(() => expect(updateSettingsMock).toHaveBeenCalledWith({ theme: 'dark' }))
  })

  it('快速记录写入当前会话并显示状态文字', async () => {
    const { container } = render(<App />)
    await selectWorkspace()
    fireEvent.change(screen.getByLabelText('快速记录'), { target: { value: '先净化，再修复' } })
    fireEvent.click(screen.getByRole('button', { name: '记录' }))
    await waitFor(() => expect(addEntryMock).toHaveBeenCalledWith(5, { type: 'action', contentMd: '先净化，再修复' }))
    await waitFor(() => expect(container.querySelector('.cap-status')).toHaveTextContent('已记录'))
  })

  it('总览「新建导图」打开侧栏内联表单并创建导图', async () => {
    render(<App />)
    await selectWorkspace()
    const buttons = await screen.findAllByRole('button', { name: /新建导图/ })
    fireEvent.click(buttons[0])
    const input = await screen.findByPlaceholderText('输入导图名称')
    fireEvent.change(input, { target: { value: '新导图' } })
    fireEvent.submit(input.closest('form')!)
    await waitFor(() => expect(createMindmapMock).toHaveBeenCalledWith(1, '新导图'))
  })
})
