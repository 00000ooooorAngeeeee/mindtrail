// 按需全局轻提示与撤销胶囊（仅在有活跃 toast 时浮现于 .app 底部居中，无 toast 时零占位）。
import { useEffect, useState } from 'react'
import { runToastAction, subscribeToast, type ToastItem } from '../utils/toast'
import './status-pill.css'

export function StatusPill() {
  const [latest, setLatest] = useState<ToastItem | null>(null)

  useEffect(() => {
    return subscribeToast((list) => {
      setLatest(list.length > 0 ? list[list.length - 1] : null)
    })
  }, [])

  if (!latest) return null

  return (
    <div className="status-pill" role="status" aria-live="polite">
      <span className="status-pill-text">{latest.message}</span>
      {latest.actionLabel && (
        <button type="button" className="status-pill-action" onClick={() => runToastAction(latest.id)}>
          {latest.actionLabel}
        </button>
      )}
    </div>
  )
}
