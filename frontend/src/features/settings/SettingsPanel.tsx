// 居中两栏弹窗式设置页（对齐 Antigravity 设置交互）：
// - 左侧：圆角搜索框 + 分组导航（偏好设置：常规/外观；智能体：AI 接入；数据：备份与恢复）+ 底部品牌版本尾行；
// - 右侧：当前分区标题/说明 + 右上角 × 关闭按钮 + 柔和圆角卡片表单；
// - 彻底移除「数据库连接」展示（未来摆脱外部 MySQL）；主题切换收口至「外观」三选一卡片。
import { useEffect, useMemo, useRef, useState } from 'react'
import { THEME_LABELS, THEME_MODES, type ThemeMode } from '../../api/types'
import { useSettingsStore } from '../../store/useSettingsStore'
import { exportBackup, importBackup } from '../../api/backup'
import { getAgentSetup, type AgentSetupInfo } from '../../api/agent'
import { downloadBase64File } from '../../utils/download'
import { arrayBufferToBase64, BACKUP_ACCEPT, formatRestoreSummary, readFileAsArrayBuffer } from '../../utils/backupImport'
import {
  IconArchive,
  IconCheck,
  IconClose,
  IconCopy,
  IconDownload,
  IconMcp,
  IconMonitor,
  IconMoon,
  IconPalette,
  IconSearch,
  IconSettings,
  IconSun,
  IconTrash,
  IconUpload,
} from '../../components/Icons'
import './settings.css'

export type SettingsTab = 'general' | 'appearance' | 'mcp' | 'backup'

type McpClientKind = 'antigravity' | 'dsh' | 'workbuddy'

const MCP_CLIENT_LABELS: Record<McpClientKind, string> = {
  antigravity: 'Antigravity',
  dsh: 'DeepSeek Harness',
  workbuddy: 'Workbuddy',
}

const FALLBACK_SETUP: AgentSetupInfo = {
  serverName: 'trailmind',
  nodeCommand: 'node',
  scriptPath: '<你的思迹目录>/mcp/index.mjs',
  apiUrl: 'http://127.0.0.1:17860/api/v1',
  ruleTemplate: [
    '## 思迹（TrailMind）自动记录纪律',
    '1. 新会话开始且已接入 `trailmind` MCP 时，先调用 `trailmind_get_context`（传当前仓库绝对路径）了解导图骨架与历史坑点。',
    '2. 仅在 4 类转折点调用 `trailmind_log_milestone`：拍板取舍（decision）、真踩坑（pitfall）、阶段完成（progress）、遗留待办（todo）。',
    '3. 按子任务自然长出子节点（1 个子节点 = 1 件独立的事，单节点尽量只放 1–2 条同主题记录）；切到新子任务时优先调用 `trailmind_sprout_node`（可一步带入 initialSummary 与 commitHash="HEAD" 标记节点「已提交」），深度 ≤5 层、单父 ≤12 子。',
    '4. 仅补充同主题进展时调用 `trailmind_log_milestone` 挂到现有节点（传 nodeId，可选刷新 updateNodeNote 或 commitHash/commitMessage），禁止把单文件或零碎小修单独建节点。',
  ].join('\n'),
}

function buildMcpConfigJson(setup: AgentSetupInfo): string {
  return JSON.stringify(
    {
      mcpServers: {
        [setup.serverName]: {
          command: setup.nodeCommand,
          args: [setup.scriptPath],
          env: {
            TRAILMIND_API_URL: setup.apiUrl,
          },
        },
      },
    },
    null,
    2,
  )
}

const MCP_CLIENT_HINTS: Record<McpClientKind, string> = {
  antigravity: '添加到 Antigravity 的 MCP 配置文件（mcpServers 字段），重启会话即可识别 6 个思迹工具。',
  dsh: '粘贴到 DeepSeek Harness 的 MCP Server 配置中，并把下方协作规则放入项目指令。',
  workbuddy: '在 Workbuddy 的 MCP 工具设置中添加 Stdio 服务并粘贴下方 JSON，再附上协作规则。',
}

const THEME_DESCRIPTIONS: Record<ThemeMode, string> = {
  light: '温润暖纸浅底，适合白天长时梳理与阅读。',
  dark: '中性石墨暗底，降低夜间隔屏眩光。',
  system: '自动跟随操作系统深浅外观切换。',
}

interface NavItemDef {
  id: SettingsTab
  label: string
  subtitle: string
  keywords: string[]
}

interface NavGroupDef {
  title: string
  items: NavItemDef[]
}

const NAV_GROUPS: NavGroupDef[] = [
  {
    title: '偏好设置',
    items: [
      {
        id: 'general',
        label: '常规',
        subtitle: '管理工作区默认行为与应用版本信息。',
        keywords: ['常规', '仓库', 'git', '默认', '路径', '版本', 'general', 'repo'],
      },
      {
        id: 'appearance',
        label: '外观',
        subtitle: '切换思迹界面的配色主题。',
        keywords: ['外观', '主题', '浅色', '深色', '跟随系统', '颜色', 'appearance', 'theme', 'dark', 'light'],
      },
    ],
  },
  {
    title: '智能体',
    items: [
      {
        id: 'mcp',
        label: 'AI 接入',
        subtitle: '将思迹作为本地 Stdio MCP 服务接入你的 AI 编程工具。',
        keywords: ['ai', 'mcp', '智能体', '接入', 'antigravity', 'deepseek', 'workbuddy', '规则', '自动记录'],
      },
    ],
  },
  {
    title: '数据',
    items: [
      {
        id: 'backup',
        label: '备份与恢复',
        subtitle: '导出全部工作区数据留存，或从备份包完整恢复。',
        keywords: ['数据', '备份', '恢复', '导出', '导入', 'zip', 'backup', 'restore'],
      },
    ],
  },
]

const ALL_ITEMS: NavItemDef[] = NAV_GROUPS.flatMap((g) => g.items)

function renderNavIcon(id: SettingsTab) {
  if (id === 'general') return <IconSettings size={15} />
  if (id === 'appearance') return <IconPalette size={15} />
  if (id === 'mcp') return <IconMcp size={15} />
  return <IconArchive size={15} />
}

function renderThemeIcon(mode: ThemeMode) {
  if (mode === 'light') return <IconSun size={18} />
  if (mode === 'dark') return <IconMoon size={18} />
  return <IconMonitor size={18} />
}

export interface SettingsPanelProps {
  initialTab?: SettingsTab
  version?: string | null
  onClose?: () => void
  /** 兼容旧调用签名 */
  onBack?: () => void
}

export function SettingsPanel({ initialTab = 'general', version = null, onClose, onBack }: SettingsPanelProps) {
  const close = onClose ?? onBack ?? (() => {})
  const { settings, saving, error, load, setTheme, setDefaultRepoPath } = useSettingsStore()

  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)
  const [query, setQuery] = useState('')
  const [repoDraft, setRepoDraft] = useState('')
  const [backingUp, setBackingUp] = useState(false)
  const [backupError, setBackupError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [restoring, setRestoring] = useState(false)
  const [restoreResult, setRestoreResult] = useState<string | null>(null)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [agentSetup, setAgentSetup] = useState<AgentSetupInfo>(FALLBACK_SETUP)
  const [mcpClient, setMcpClient] = useState<McpClientKind>('antigravity')
  const [copiedTarget, setCopiedTarget] = useState<'config' | 'rule' | null>(null)

  useEffect(() => {
    setActiveTab(initialTab)
  }, [initialTab])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true
    void getAgentSetup()
      .then((info) => {
        if (active && info?.scriptPath) setAgentSetup(info)
      })
      .catch(() => {
        /* 接口暂不可用或单测未 mock 时静默保留占位路径 */
      })
    return () => {
      active = false
    }
  }, [])

  // Esc 关闭弹窗
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [close])

  // 同步默认仓库路径草稿
  useEffect(() => {
    setRepoDraft(settings?.defaultRepoPath ?? '')
  }, [settings?.defaultRepoPath])

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return NAV_GROUPS
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.keywords.some((kw) => kw.includes(q)),
      ),
    })).filter((g) => g.items.length > 0)
  }, [query])

  // 若当前激活项被搜索滤掉，自动切换到首个匹配项
  useEffect(() => {
    const visibleIds = filteredGroups.flatMap((g) => g.items.map((i) => i.id))
    if (visibleIds.length > 0 && !visibleIds.includes(activeTab)) {
      setActiveTab(visibleIds[0])
    }
  }, [filteredGroups, activeTab])

  const currentMeta = ALL_ITEMS.find((i) => i.id === activeTab) ?? ALL_ITEMS[0]

  const copyText = async (text: string, target: 'config' | 'rule') => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedTarget(target)
      window.setTimeout(() => setCopiedTarget((cur) => (cur === target ? null : cur)), 2000)
    } catch {
      /* 剪贴板不可用时静默忽略 */
    }
  }

  const saveRepo = async () => {
    await setDefaultRepoPath(repoDraft.trim())
  }

  const clearRepo = async () => {
    setRepoDraft('')
    await setDefaultRepoPath('')
  }

  const handleBackup = async () => {
    if (backingUp) return
    setBackingUp(true)
    setBackupError(null)
    try {
      const file = await exportBackup()
      downloadBase64File(file.filename, file.content, file.contentType)
    } catch (e) {
      setBackupError(e instanceof Error ? e.message : '导出备份失败')
    } finally {
      setBackingUp(false)
    }
  }

  const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!window.confirm('导入将清除并替换当前全部数据，且不可撤销。建议先导出当前备份。确定继续？')) {
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setRestoring(true)
    setRestoreResult(null)
    setRestoreError(null)
    try {
      const buf = await readFileAsArrayBuffer(file)
      const summary = await importBackup(arrayBufferToBase64(buf))
      setRestoreResult(formatRestoreSummary(summary))
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : '导入恢复失败')
    } finally {
      setRestoring(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <div className="settings-modal-backdrop" onMouseDown={close}>
      <div
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <aside className="settings-nav" aria-label="设置分类">
          <div className="settings-search-wrap">
            <IconSearch size={14} className="settings-search-icon" />
            <input
              className="settings-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索设置"
              aria-label="搜索设置"
            />
          </div>

          <div className="settings-nav-scroll">
            {filteredGroups.map((group) => (
              <div key={group.title} className="settings-nav-group">
                <div className="settings-nav-title">{group.title}</div>
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`settings-nav-item${activeTab === item.id ? ' is-active' : ''}`}
                    aria-current={activeTab === item.id ? 'page' : undefined}
                    onClick={() => setActiveTab(item.id)}
                  >
                    {renderNavIcon(item.id)}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            ))}
            {filteredGroups.length === 0 && <p className="settings-nav-empty">没有匹配的设置项</p>}
          </div>

          <div className="settings-brand-foot">
            <span className="logo side-logo" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <div className="settings-brand-meta">
              <b>思迹 TrailMind</b>
              <span>{version ? `v${version}` : '本地工作台'}</span>
            </div>
          </div>
        </aside>

        <section className="settings-content">
          <header className="settings-content-head">
            <div>
              <h2>{currentMeta.label}</h2>
              <p>{currentMeta.subtitle}</p>
            </div>
            <button type="button" className="settings-close-btn" aria-label="关闭设置" title="关闭（Esc）" onClick={close}>
              <IconClose size={16} />
            </button>
          </header>

          <div className="settings-content-body">
            {error && (
              <p className="settings-alert error" role="alert">
                {error}
              </p>
            )}

            {activeTab === 'general' && (
              <>
                <div className="settings-section-label">工作区默认</div>
                <div className="settings-card-group">
                  <div className="settings-row-stack">
                    <div className="settings-row-info">
                      <b>默认仓库路径</b>
                      <span>新建会话未指定仓库时，按「会话 → 工作区 → 全局默认」回退继承。</span>
                    </div>
                    <div className="settings-repo">
                      <input
                        value={repoDraft}
                        onChange={(e) => setRepoDraft(e.target.value)}
                        placeholder="如 D:/projects/my-repo（须为含 .git 的仓库目录）"
                        aria-label="默认仓库路径"
                      />
                      <button
                        type="button"
                        className="settings-btn-primary"
                        onClick={() => void saveRepo()}
                        disabled={saving || repoDraft.trim() === (settings?.defaultRepoPath ?? '')}
                      >
                        保存
                      </button>
                      <button
                        type="button"
                        className="settings-btn"
                        onClick={() => void clearRepo()}
                        disabled={saving || !settings?.defaultRepoPath}
                      >
                        <IconTrash size={13} />
                        <span>清除</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="settings-section-label">版本</div>
                <div className="settings-card-group">
                  <div className="settings-row">
                    <div className="settings-row-info">
                      <b>应用版本</b>
                    </div>
                    <span className="settings-version-val">{version ? `v${version}` : '—'}</span>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'appearance' && (
              <>
                <div className="settings-section-label">主题模式</div>
                <div className="settings-theme-grid" role="radiogroup" aria-label="主题">
                  {THEME_MODES.map((m) => {
                    const checked = settings?.theme === m
                    return (
                      <label key={m} className={`settings-theme-card${checked ? ' is-selected' : ''}`}>
                        <input
                          type="radio"
                          name="theme"
                          value={m}
                          checked={checked}
                          onChange={() => void setTheme(m)}
                          disabled={saving}
                        />
                        <span className="settings-theme-icon">{renderThemeIcon(m)}</span>
                        <b>{THEME_LABELS[m]}</b>
                        <span className="settings-theme-desc">{THEME_DESCRIPTIONS[m]}</span>
                      </label>
                    )
                  })}
                </div>
              </>
            )}

            {activeTab === 'mcp' && (
              <div className="settings-card-group settings-mcp-card">
                <div className="settings-mcp-tabs" role="tablist" aria-label="MCP 客户端">
                  {(['antigravity', 'dsh', 'workbuddy'] as McpClientKind[]).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      role="tab"
                      aria-selected={mcpClient === kind}
                      className={`settings-seg-btn${mcpClient === kind ? ' active' : ''}`}
                      onClick={() => setMcpClient(kind)}
                    >
                      {MCP_CLIENT_LABELS[kind]}
                    </button>
                  ))}
                </div>
                <p className="settings-muted">{MCP_CLIENT_HINTS[mcpClient]}</p>

                <div className="settings-mcp-block">
                  <div className="settings-mcp-head">
                    <span>MCP 配置 JSON</span>
                    <button type="button" className="settings-copy-btn" onClick={() => void copyText(buildMcpConfigJson(agentSetup), 'config')}>
                      {copiedTarget === 'config' ? (
                        <>
                          <IconCheck size={13} />
                          <span>已复制</span>
                        </>
                      ) : (
                        <>
                          <IconCopy size={13} />
                          <span>一键复制配置</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="settings-code">
                    <code>{buildMcpConfigJson(agentSetup)}</code>
                  </pre>
                </div>

                <div className="settings-mcp-block">
                  <div className="settings-mcp-head">
                    <span>精简 Agent 协作规则</span>
                    <button type="button" className="settings-copy-btn" onClick={() => void copyText(agentSetup.ruleTemplate, 'rule')}>
                      {copiedTarget === 'rule' ? (
                        <>
                          <IconCheck size={13} />
                          <span>已复制</span>
                        </>
                      ) : (
                        <>
                          <IconCopy size={13} />
                          <span>一键复制协作规则</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="settings-code settings-code-prose">
                    <code>{agentSetup.ruleTemplate}</code>
                  </pre>
                </div>
              </div>
            )}

            {activeTab === 'backup' && (
              <>
                <div className="settings-section-label">数据管理</div>
                <div className="settings-card-group">
                  <div className="settings-row">
                    <div className="settings-row-info">
                      <b>导出全量备份</b>
                      <span>将全部项目、导图、会话与记录打包为本地 zip 文件。</span>
                    </div>
                    <button type="button" className="settings-btn-primary" onClick={() => void handleBackup()} disabled={backingUp}>
                      <IconDownload size={14} />
                      <span>{backingUp ? '导出中…' : '导出全量备份'}</span>
                    </button>
                  </div>
                  {backupError && (
                    <p className="settings-inline-msg error" role="alert">
                      {backupError}
                    </p>
                  )}

                  <div className="settings-row">
                    <div className="settings-row-info">
                      <b>导入备份恢复</b>
                      <span>从备份 zip 替换当前全部数据，不可撤销，操作前请先备份。</span>
                    </div>
                    <div className="settings-row-actions">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept={BACKUP_ACCEPT}
                        onChange={(e) => void handleRestore(e)}
                        hidden
                      />
                      <button type="button" className="settings-btn" onClick={() => fileInputRef.current?.click()} disabled={restoring}>
                        <IconUpload size={14} />
                        <span>{restoring ? '恢复中…' : '导入备份恢复'}</span>
                      </button>
                      {restoreResult && (
                        <button type="button" className="settings-btn" onClick={() => window.location.reload()}>
                          刷新页面
                        </button>
                      )}
                    </div>
                  </div>
                  {restoreResult && <p className="settings-inline-msg ok">{restoreResult}</p>}
                  {restoreError && (
                    <p className="settings-inline-msg error" role="alert">
                      {restoreError}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
