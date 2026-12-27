/**
 * 新工作区空态引导卡片（03 §7.1，M4 任务五）：
 * 工作区尚无导图与会话时居中展示「新建第一张导图 / 开始第一次会话」两个入口，
 * 附 30 秒快速上手提示（建导图 → 开会话 → 搜索复盘），让新用户 5 分钟内走通闭环（07 §7）。
 * 纯展示组件：入口行为由父组件注入（聚焦对应创建输入框）。
 * 视觉为界面原型 02 工作台语言：白卡片 + 1px 细线 + accent 主按钮（无动画/位移）。
 */
import './empty-guide.css'

export function EmptyGuide({
  workspaceName,
  onNewMindmap,
  onNewSession,
}: {
  workspaceName: string
  onNewMindmap: () => void
  onNewSession: () => void
}) {
  return (
    <div className="empty-guide" data-testid="empty-guide" role="region" aria-label={`${workspaceName} 新工作区引导`}>
      <div className="empty-guide-card">
        <h2 className="empty-guide-title">开始使用「{workspaceName}」</h2>
        <div className="empty-guide-actions">
          <button className="empty-guide-btn primary" onClick={onNewMindmap}>
            新建第一张导图
          </button>
          <button className="empty-guide-btn" onClick={onNewSession}>
            开始第一次会话
          </button>
        </div>
      </div>
    </div>
  )
}
