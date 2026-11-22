// 60px 工作区头（界面原型 02 §6 / README §6）：面包屑 + 当前视图标题 + 统计 + 视图级操作。
// 导图视图的「树状 / 画布」段控与「＋ 新建节点」通过 App 的 ref 调用 MindMapEditor；
// 其它视图给搜索 / 新建导图 / 返回等入口。
import type { MindmapMode } from '../store/useMindmapStore'
import type { Workspace } from '../api/types'
import './workspace-header.css'

export type ShellView = 'welcome' | 'overview' | 'mindmap' | 'session' | 'tags' | 'settings'

export interface WorkspaceHeaderProps {
  workspace: Workspace | null
  view: ShellView
  title: string
  meta: string | null
  mode?: MindmapMode
  onModeChange?: (mode: MindmapMode) => void
  onNewNode?: () => void
  onNewMindmap?: () => void
  onSearch: () => void
  repoPath?: string | null
  repoBranch?: string | null
  onRepoClick?: () => void
  onBack?: () => void
  /** 会话视图：关闭当前会话标签（页内返回由 App 统一承担）。 */
  onCloseSession?: () => void
}

export function WorkspaceHeader({
  workspace,
  view,
  title,
  meta,
  mode = 'tree',
  onModeChange,
  onNewNode,
  onNewMindmap,
  onSearch,
  repoPath,
  repoBranch,
  onRepoClick,
  onBack,
  onCloseSession,
}: WorkspaceHeaderProps) {
  return (
    <div className="workspace">
      <div className="ws-left">
        <div className="crumbs">
          <span>工作区</span>
          <span>/</span>
          <b>{workspace?.name ?? '未选择工作区'}</b>
        </div>
        <div className="ws-title">
          <h1>{title}</h1>
          {meta && <span className="ws-meta">{meta}</span>}
        </div>
      </div>
      <div className="ws-right">
        {view === 'mindmap' && (
          <div className="seg" role="group" aria-label="画布模式">
            <button type="button" data-mode="tree" aria-pressed={mode === 'tree'} onClick={() => onModeChange?.('tree')}>
              树状
            </button>
            <button
              type="button"
              data-mode="canvas"
              aria-pressed={mode === 'canvas'}
              onClick={() => onModeChange?.('canvas')}
            >
              画布
            </button>
          </div>
        )}
        {repoPath && (
          <button className="chip" id="repoBtn" type="button" title={repoPath} onClick={onRepoClick}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5 3v8a2 2 0 0 0 2 2h4" />
              <circle cx="5" cy="3" r="1.4" />
              <circle cx="12" cy="13" r="1.4" />
            </svg>
            <span>{repoBranch ?? '仓库'}</span>
          </button>
        )}
        {view === 'settings' ? (
          <button className="search-btn" type="button" onClick={onBack}>
            ← 返回工作区
          </button>
        ) : (
          <button className="search-btn" id="searchBtn" type="button" aria-label="搜索或打开命令面板" onClick={onSearch}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="7" cy="7" r="4.2" />
              <path d="m10.4 10.4 3 3" />
            </svg>
            <span>搜索</span>
          </button>
        )}
        {view === 'mindmap' && (
          <button className="primary" id="addNodeBtn" type="button" onClick={onNewNode}>
            <span className="plus">＋</span>
            <span>新建节点</span>
          </button>
        )}
        {view === 'overview' && (
          <button className="primary" type="button" onClick={onNewMindmap}>
            <span className="plus">＋</span>
            <span>新建导图</span>
          </button>
        )}
        {view === 'session' && onCloseSession && (
          <button className="chip" type="button" onClick={onCloseSession} title="关闭当前会话，返回工作区总览">
            关闭会话
          </button>
        )}
      </div>
    </div>
  )
}
