// 全局桌面级右键上下文菜单（方案A：原生桌面直觉派，取代浏览器默认菜单与繁琐快捷键）。
// 支持普通菜单项、分隔线、内联配色圆点行与内联形状切换行；经 Portal 挂到 body，自动钳制视口边界。
// 无动效（遵循原型 02 README 规范）；点击外部 / Esc / 滚动 / 失焦立即关闭。
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './context-menu.css'

export type ContextMenuColorSwatch = {
  id: string
  label: string
  bg: string
  border: string
  active?: boolean
  onSelect: () => void
}

export type ContextMenuItem =
  | {
      type?: 'action'
      label: string
      icon?: ReactNode
      onClick: () => void
      danger?: boolean
      disabled?: boolean
      hint?: string
    }
  | {
      type: 'divider'
    }
  | {
      type: 'colors'
      label?: string
      colors: ContextMenuColorSwatch[]
    }

export interface ContextMenuProps {
  x: number
  y: number
  items: ContextMenuItem[]
  onClose: () => void
  ariaLabel?: string
}

const EDGE_MARGIN = 8

/** 计算钳制后的菜单左上角坐标，防止溢出屏幕右/下边界（纯函数，便于单测）。 */
export function clampMenuPosition(
  x: number,
  y: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = EDGE_MARGIN,
): { left: number; top: number } {
  const maxLeft = Math.max(margin, viewportWidth - menuWidth - margin)
  const maxTop = Math.max(margin, viewportHeight - menuHeight - margin)
  return {
    left: Math.min(Math.max(margin, x), maxLeft),
    top: Math.min(Math.max(margin, y), maxTop),
  }
}

export function ContextMenu({ x, y, items, onClose, ariaLabel = '上下文菜单' }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const w = rect.width || 180
    const h = rect.height || 160
    setPos(clampMenuPosition(x, y, w, h, window.innerWidth, window.innerHeight))
  }, [x, y, items])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    const onDismiss = () => onClose()
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onDismiss)
    window.addEventListener('blur', onDismiss)
    window.addEventListener('scroll', onDismiss, true)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onDismiss)
      window.removeEventListener('blur', onDismiss)
      window.removeEventListener('scroll', onDismiss, true)
    }
  }, [onClose])

  return createPortal(
    <div
      ref={ref}
      className="ctx-menu"
      role="menu"
      aria-label={ariaLabel}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, idx) => {
        if (item.type === 'divider') {
          return <div key={`div-${idx}`} className="ctx-divider" role="separator" />
        }
        if (item.type === 'colors') {
          return (
            <div key={`colors-${idx}`} className="ctx-row-block">
              {item.label && <span className="ctx-row-label">{item.label}</span>}
              <div className="ctx-colors">
                {item.colors.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`ctx-color-dot${c.active ? ' active' : ''}`}
                    title={c.label}
                    aria-label={`颜色：${c.label}`}
                    style={{ background: c.bg, borderColor: c.border }}
                    onClick={() => {
                      c.onSelect()
                      onClose()
                    }}
                  />
                ))}
              </div>
            </div>
          )
        }
        return (
          <button
            key={`act-${idx}-${item.label}`}
            type="button"
            role="menuitem"
            className={`ctx-item${item.danger ? ' danger' : ''}`}
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return
              onClose()
              item.onClick()
            }}
          >
            <span className="ctx-item-main">
              {item.icon && <span className="ctx-item-icon" aria-hidden="true">{item.icon}</span>}
              <span className="ctx-item-label">{item.label}</span>
            </span>
            {item.hint && <span className="ctx-item-hint">{item.hint}</span>}
          </button>
        )
      })}
    </div>,
    document.body,
  )
}
