// 工作区总览（主路径入口页）：三张纸面卡片——导图 / 会话 / 标签，沿用原型「暖纸 + 白卡片 + 细边框」语言。
// 空态（无导图且无会话）交由 EmptyGuide 接管（03 §7）。
import type { Mindmap, Session, TagInfo, Workspace } from '../../api/types'
import { formatSessionDate } from '../sidebar/commitTime'
import { EmptyGuide } from './EmptyGuide'
import './workspace-home.css'

export interface WorkspaceOverviewProps {
  ws: Workspace
  mindmaps: Mindmap[]
  sessions: Session[]
  tags: TagInfo[]
  onNewMindmap: () => void
  onNewSession: () => void
  onOpenMindmap: (id: number) => void
  onOpenSession: (id: number) => void
  onOpenTags: () => void
}

export function WorkspaceOverview({
  ws,
  mindmaps,
  sessions,
  tags,
  onNewMindmap,
  onNewSession,
  onOpenMindmap,
  onOpenSession,
  onOpenTags,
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

          <article className="home-card">
            <header className="home-card-head">
              <h2>标签</h2>
              <span className="n">{tags.length}</span>
            </header>
            <div className="home-tags">
              {tags.map((t) => (
                <span key={t.id} className="tag">
                  {t.name} <b>{t.entryCount}</b>
                </span>
              ))}
              {tags.length === 0 && <p className="home-empty">还没有标签</p>}
            </div>
            <footer className="home-card-foot">
              <button type="button" className="text-btn" onClick={onOpenTags}>
                管理标签 →
              </button>
            </footer>
          </article>
        </div>
      )}
    </section>
  )
}
