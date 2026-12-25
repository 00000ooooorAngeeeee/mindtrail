// 40px 应用顶栏（界面原型 02 §6）：品牌 + 居中标题 + 主题切换 + 窗口控制。
// Wails frameless 壳内可拖拽（--wails-draggable）；浏览器 / 验收环境无 window.runtime 时窗口按钮渲染但 no-op。
import { useEffect, useState } from 'react'
import './topbar.css'

export interface TopBarProps {
  /** 居中标题左侧（当前视图名，如「产品全景」「接手清理」「设置」）。 */
  viewTitle: string
  /** 当前工作区名（标题右侧；无工作区为 null）。 */
  workspaceName: string | null
  theme: 'light' | 'dark'
  onToggleTheme: () => void
}

export function TopBar({ viewTitle, workspaceName, theme, onToggleTheme }: TopBarProps) {
  const [maximised, setMaximised] = useState(false)
  const hasWindowRuntime = typeof window !== 'undefined' && Boolean(window.runtime?.WindowMinimise)

  useEffect(() => {
    const rt = window.runtime
    if (!rt?.WindowIsMaximised) return
    let alive = true
    rt.WindowIsMaximised()
      .then((v) => {
        if (alive) setMaximised(v)
      })
      .catch(() => {
        /* 非壳环境 */
      })
    return () => {
      alive = false
    }
  }, [])

  if (!hasWindowRuntime) return null

  const toggleMax = () => {
    const rt = window.runtime
    if (!rt) return
    rt.WindowToggleMaximise()
    setMaximised((v) => !v)
  }

  const title = workspaceName ? `${viewTitle} · ${workspaceName}` : viewTitle

  return (
    <header className="titlebar">
      <div className="brand">
        <span className="logo" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="brand-name">思迹</span>
        <span className="brand-en">TrailMind</span>
      </div>
      <div className="title-center" title={title}>
        {title}
      </div>
      <div className="tb-right">
        <button className="theme-btn" type="button" onClick={onToggleTheme}>
          {theme === 'dark' ? '浅色' : '深色'}
        </button>
        {hasWindowRuntime && (
          <div className="win-controls" aria-label="窗口控制">
            <button
              className="win min"
              type="button"
              aria-label="最小化"
              title="最小化"
              onClick={() => window.runtime?.WindowMinimise()}
            />
            <button
              className="win max"
              type="button"
              aria-label={maximised ? '还原' : '最大化'}
              title={maximised ? '还原' : '最大化'}
              onClick={toggleMax}
            />
            <button
              className="win close"
              type="button"
              aria-label="关闭"
              title="关闭"
              onClick={() => window.runtime?.Quit()}
            />
          </div>
        )}
      </div>
    </header>
  )
}
