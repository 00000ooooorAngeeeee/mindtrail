import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SettingsPanel } from './SettingsPanel'
import { fetchSettings, updateSettings } from '../../api/settings'
import { exportBackup, importBackup } from '../../api/backup'
import { getAgentSetup } from '../../api/agent'
import type { AppSettings } from '../../api/types'

vi.mock('../../api/settings', () => ({
  fetchSettings: vi.fn(),
  updateSettings: vi.fn(),
}))
vi.mock('../../api/backup', () => ({
  exportBackup: vi.fn(),
  importBackup: vi.fn(),
}))
vi.mock('../../api/agent', () => ({
  getAgentSetup: vi.fn(),
}))

const fetchMock = vi.mocked(fetchSettings)
const updateMock = vi.mocked(updateSettings)
const backupMock = vi.mocked(exportBackup)
const restoreMock = vi.mocked(importBackup)
const agentSetupMock = vi.mocked(getAgentSetup)

const baseSettings: AppSettings = {
  theme: 'system',
  defaultRepoPath: null,
  database: {
    host: '127.0.0.1',
    port: 3306,
    database: 'trailmind',
    username: 'root',
    passwordConfigured: true,
  },
}

describe('SettingsPanel 居中弹窗设置页（Antigravity 风格）', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    updateMock.mockReset()
    backupMock.mockReset()
    restoreMock.mockReset()
    agentSetupMock.mockReset()
    fetchMock.mockResolvedValue(baseSettings)
    updateMock.mockResolvedValue(baseSettings)
    agentSetupMock.mockResolvedValue({
      serverName: 'trailmind',
      nodeCommand: 'node',
      scriptPath: 'E:/DeepseekHarnessWP/mindtrail/mcp/index.mjs',
      apiUrl: 'http://127.0.0.1:17860/api/v1',
      ruleTemplate: '## 思迹自动记录纪律\n1. 先调用 trailmind_get_context。',
    })
  })

  it('不再展示任何数据库连接信息，默认进入常规页并显示版本号', async () => {
    render(<SettingsPanel version="0.1.0" onClose={() => {}} />)

    expect(await screen.findByRole('dialog', { name: '设置' })).toBeInTheDocument()
    expect(screen.getByText('默认仓库路径')).toBeInTheDocument()
    expect(screen.getAllByText('v0.1.0').length).toBeGreaterThan(0)
    expect(screen.queryByText('数据库连接')).not.toBeInTheDocument()
    expect(screen.queryByText('127.0.0.1')).not.toBeInTheDocument()
    expect(screen.queryByText('3306')).not.toBeInTheDocument()
  })

  it('外观分组支持主题三选一大卡片切换并调用更新接口', async () => {
    updateMock.mockResolvedValue({ ...baseSettings, theme: 'dark' })
    render(<SettingsPanel onClose={() => {}} />)

    fireEvent.click(screen.getByRole('button', { name: '外观' }))
    expect(await screen.findByRole('radiogroup', { name: '主题' })).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText(/深色/))
    await waitFor(() => expect(updateMock).toHaveBeenCalledWith({ theme: 'dark' }))
  })

  it('常规页保存与清除默认仓库路径并处理报错', async () => {
    updateMock.mockResolvedValueOnce({ ...baseSettings, defaultRepoPath: 'D:/repo' })
    render(<SettingsPanel onClose={() => {}} />)

    fireEvent.change(screen.getByLabelText('默认仓库路径'), { target: { value: 'D:/repo' } })
    fireEvent.click(screen.getByText('保存'))
    await waitFor(() => expect(updateMock).toHaveBeenCalledWith({ defaultRepoPath: 'D:/repo' }))
    expect(await screen.findByDisplayValue('D:/repo')).toBeInTheDocument()

    updateMock.mockResolvedValueOnce({ ...baseSettings, defaultRepoPath: null })
    fireEvent.click(screen.getByText('清除'))
    await waitFor(() => expect(updateMock).toHaveBeenCalledWith({ defaultRepoPath: '' }))
    expect(await screen.findByLabelText('默认仓库路径')).toHaveValue('')

    updateMock.mockRejectedValueOnce(new Error('仓库路径无效：未找到 .git 目录'))
    fireEvent.change(screen.getByLabelText('默认仓库路径'), { target: { value: 'X:/nope' } })
    fireEvent.click(screen.getByText('保存'))
    expect(await screen.findByRole('alert')).toHaveTextContent('仓库路径无效：未找到 .git 目录')
  })

  it('备份与恢复分组支持导出 zip 与导入恢复（含确认与取消）', async () => {
    const createUrl = vi.fn<(url: string) => string>(() => 'blob:mock')
    const revokeUrl = vi.fn<(url: string) => void>(() => {})
    const click = vi.fn<() => void>(() => {})
    vi.stubGlobal('URL', { ...URL, createObjectURL: createUrl, revokeObjectURL: revokeUrl })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(click)

    try {
      const base64 = btoa('PK\x03\x04fake-zip')
      backupMock.mockResolvedValue({
        filename: 'trailmind-backup-20250816-120000.zip',
        contentType: 'application/zip',
        content: base64,
      })
      render(<SettingsPanel initialTab="backup" onClose={() => {}} />)

      fireEvent.click(screen.getByRole('button', { name: /导出全量备份/ }))
      await waitFor(() => expect(backupMock).toHaveBeenCalledTimes(1))
      await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
      expect((createUrl.mock.calls[0]?.[0] as unknown as Blob).type).toBe('application/zip')
      expect(revokeUrl).toHaveBeenCalledWith('blob:mock')
    } finally {
      vi.unstubAllGlobals()
    }

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'b.zip')] } })
    await waitFor(() => expect(confirmSpy).toHaveBeenCalled())
    expect(restoreMock).not.toHaveBeenCalled()

    confirmSpy.mockReturnValue(true)
    restoreMock.mockResolvedValue({
      workspace: 1,
      mindmap: 1,
      session: 1,
      entry: 1,
      tag: 1,
      entryTag: 1,
      entryCommit: 0,
      nodeEntry: 1,
      setting: 1,
      total: 7,
      exportedAt: '2025-08-16T12:00:00',
    })
    const file = new File(['PK\x03\x04fake-zip'], 'trailmind-backup.zip')
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(restoreMock).toHaveBeenCalledWith(btoa('PK\x03\x04fake-zip')))
    expect(await screen.findByText(/已恢复 7 条记录/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '刷新页面' })).toBeInTheDocument()
    confirmSpy.mockRestore()
  })

  it('备份与恢复失败展示错误信息', async () => {
    backupMock.mockRejectedValue(new Error('无法连接后端服务'))
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    restoreMock.mockRejectedValue(new Error('备份文件损坏或非 zip'))
    render(<SettingsPanel initialTab="backup" onClose={() => {}} />)

    fireEvent.click(screen.getByRole('button', { name: /导出全量备份/ }))
    expect(await screen.findByText('无法连接后端服务')).toHaveAttribute('role', 'alert')

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'b.zip')] } })
    expect(await screen.findByText('备份文件损坏或非 zip')).toHaveAttribute('role', 'alert')
    confirmSpy.mockRestore()
  })

  it('AI 接入分组展示真实 MCP 路径并支持切换 3 类客户端', async () => {
    render(<SettingsPanel initialTab="mcp" onClose={() => {}} />)
    expect(await screen.findByText(/E:\/DeepseekHarnessWP\/mindtrail\/mcp\/index\.mjs/)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Antigravity' })).toHaveAttribute('aria-selected', 'true')

    fireEvent.click(screen.getByRole('tab', { name: 'DeepSeek Harness' }))
    expect(screen.getByRole('tab', { name: 'DeepSeek Harness' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Antigravity' })).toHaveAttribute('aria-selected', 'false')

    fireEvent.click(screen.getByRole('tab', { name: 'Workbuddy' }))
    expect(screen.getByRole('tab', { name: 'Workbuddy' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'DeepSeek Harness' })).toHaveAttribute('aria-selected', 'false')
  })

  it('左侧搜索框实时筛选分类并自动切换命中项，无匹配提示', async () => {
    render(<SettingsPanel onClose={() => {}} />)
    const search = screen.getByLabelText('搜索设置')
    fireEvent.change(search, { target: { value: '备份' } })
    expect(await screen.findByRole('button', { name: '导出全量备份' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '外观' })).not.toBeInTheDocument()

    fireEvent.change(search, { target: { value: '不存在的设置' } })
    expect(screen.getByText('没有匹配的设置项')).toBeInTheDocument()
  })

  it('Esc 与右上角关闭按钮触发 onClose', () => {
    const onClose = vi.fn()
    render(<SettingsPanel onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: '关闭设置' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
