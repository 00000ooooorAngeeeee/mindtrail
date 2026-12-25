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
        <p className="empty-guide-sub">
          先画一张导图理清思路，再开始一次会话记录过程。这里还没有任何内容，从下面任选一个入口开始：
        </p>
        <div className="empty-guide-actions">
          <button className="empty-guide-btn primary" onClick={onNewMindmap}>
            新建第一张导图
          </button>
          <button className="empty-guide-btn" onClick={onNewSession}>
            开始第一次会话
          </button>
        </div>
        <div className="empty-guide-steps">
          <p className="empty-guide-steps-title">30 秒快速上手</p>
          <ol>
            <li>
              新建导图后，悬停节点右侧点击 <strong>＋</strong> 添加子节点，或<strong>右键</strong>节点、画布与连线快速操作
            </li>
            <li>
              点击右侧检视栏直接修改节点标题、斜体摘句与标签；把底部会话记录卡片<strong>拖拽到节点上</strong>即可挂接
            </li>
            <li>
              用底部快速记录条随时记录过程，点击顶部「搜索」按钮全局查找或导出 Markdown / JSON 复盘
            </li>
          </ol>
        </div>
      </div>
    </div>
  )
}
