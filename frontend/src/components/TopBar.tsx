// 应用顶栏（仅 Wails 桌面壳态渲染）：品牌（思迹）+ 居中标题 + 窗口控制。
// Wails frameless 壳内可拖拽（--wails-draggable）；品牌按钮点击返回当前项目画布。
import { useEffect, useState } from 'react'
import './topbar.css'

export interface TopBarProps {
  /** 居中标题左侧（当前视图名，如「产品全景」「接手清理」「设置」）。 */
  viewTitle: string
  /** 当前工作区名（标题右侧；无工作区为 null）。 */
  workspaceName: string | null
  /** 点击左上角「思迹」返回当前项目主画布。 */
  onGoHome: () => void
}

export function TopBar({ viewTitle, workspaceName, onGoHome }: TopBarProps) {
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
      <button
        type="button"
        className="brand"
        title="思迹 · 返回当前项目画布"
        aria-label="思迹返回画布"
        onClick={onGoHome}
      >
        <span className="logo" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="brand-name">思迹</span>
      </button>
      <div className="title-center" title={title}>
        {title}
      </div>
      <div className="tb-right">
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
