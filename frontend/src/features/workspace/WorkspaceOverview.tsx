// 工作区总览（无导图/会话时的引导入口，或空导图时的简洁双卡片）。
import type { Mindmap, Session, Workspace } from '../../api/types'
import { formatSessionDate } from '../sidebar/commitTime'
import { EmptyGuide } from './EmptyGuide'
import './workspace-home.css'

export interface WorkspaceOverviewProps {
  ws: Workspace
  mindmaps: Mindmap[]
  sessions: Session[]
  onNewMindmap: () => void
  onNewSession: () => void
  onOpenMindmap: (id: number) => void
  onOpenSession: (id: number) => void
}

export function WorkspaceOverview({
  ws,
  mindmaps,
  sessions,
  onNewMindmap,
  onNewSession,
  onOpenMindmap,
  onOpenSession,
}: WorkspaceOverviewProps) {
  const empty = mindmaps.length === 0 && sessions.length === 0
  return (
    <section className="workspace-home" aria-label="工作区总览">
      {empty ? (
        <EmptyGuide workspaceName={ws.name} onNewMindmap={onNewMindmap} onNewSession={onNewSession} />
      ) : (
        <div className="home-grid">
          <article className="home-card">
            <header className="home-card-head">
              <h2>导图</h2>
              <span className="n">{mindmaps.length}</span>
            </header>
            <ul className="home-list">
              {mindmaps.slice(0, 8).map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => onOpenMindmap(m.id)} title={m.name}>
                    <span className="nm">{m.name}</span>
                    <span className="ct">{m.nodeCount ?? 0} 节点</span>
                  </button>
                </li>
              ))}
              {mindmaps.length === 0 && <li className="home-empty">还没有导图</li>}
            </ul>
            <footer className="home-card-foot">
              <button type="button" className="text-btn" onClick={onNewMindmap}>
                ＋ 新建导图
              </button>
            </footer>
          </article>

          <article className="home-card">
            <header className="home-card-head">
              <h2>会话</h2>
              <span className="n">{sessions.length}</span>
            </header>
            <ul className="home-list">
              {sessions.slice(0, 8).map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => onOpenSession(s.id)} title={s.title}>
                    <span className="nm">{s.title}</span>
                    <span className="ct">
                      {s.entryCount ?? 0} 条 · {formatSessionDate(s.startedAt)}
                    </span>
                  </button>
                </li>
              ))}
              {sessions.length === 0 && <li className="home-empty">还没有会话</li>}
            </ul>
            <footer className="home-card-foot">
              <button type="button" className="text-btn" onClick={onNewSession}>
                ＋ 开始会话
              </button>
            </footer>
          </article>
        </div>
      )}
    </section>
  )
}
