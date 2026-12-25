// 精简快速记录组件（迁入右侧检视栏底部 & 会话页正文底部）：
// - 收口为 4 大直觉核心类型胶囊：拍板(decision) / 踩坑(error) / 进展(artifact) / 待办(next)
// - 全局删除撤销提示由 StatusPill 接管，本组件仅展示自身提交后的 3s 轻反馈
import { useCallback, useEffect, useRef, useState } from 'react'
import type { EntryType } from '../api/types'
import { loadEntryType, saveEntryType } from '../features/session/typeMemory'
import { PRIMARY_ENTRY_TYPES, SHORT_TYPE_LABELS } from '../features/mindmap/nodeMarkers'
import './quick-record.css'

export interface QuickRecordInput {
  type: EntryType
  contentMd: string
}

export interface QuickRecordResult {
  ok: boolean
  message: string
}

export interface QuickRecordBarProps {
  variant?: 'inspector' | 'session'
  /** 写入目标说明（如「过程记录」或「本次会话」）。 */
  targetLabel?: string | null
  inputRef?: React.RefObject<HTMLInputElement>
  disabledReason?: string | null
  onSubmit: (input: QuickRecordInput) => Promise<QuickRecordResult>
}

export function QuickRecordBar({
  variant = 'inspector',
  targetLabel = null,
  inputRef,
  disabledReason = null,
  onSubmit,
}: QuickRecordBarProps) {
  const [type, setType] = useState<EntryType>(() => loadEntryType())
  const [text, setText] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const localRef = useRef<HTMLInputElement>(null)
  const statusTimer = useRef<number | null>(null)

  const ref = inputRef ?? localRef

  const showStatus = useCallback((message: string) => {
    setStatus(message)
    if (statusTimer.current != null) window.clearTimeout(statusTimer.current)
    statusTimer.current = window.setTimeout(() => setStatus(''), 3000)
  }, [])

  useEffect(
    () => () => {
      if (statusTimer.current != null) window.clearTimeout(statusTimer.current)
    },
    [],
  )

  const pickType = (next: EntryType) => {
    setType(next)
    saveEntryType(next)
    ref.current?.focus()
  }

  const submit = async () => {
    const contentMd = text.trim()
    if (!contentMd || busy) {
      ref.current?.focus()
      return
    }
    if (disabledReason) {
      showStatus(disabledReason)
      return
    }
    setBusy(true)
    try {
      const r = await onSubmit({ type, contentMd })
      showStatus(r.message)
      if (r.ok) setText('')
    } catch (e) {
      showStatus(e instanceof Error ? e.message : '记录失败')
    } finally {
      setBusy(false)
      ref.current?.focus()
    }
  }

  return (
    <div className={`qr qr-${variant}`}>
      {variant === 'inspector' && (
        <div className="qr-meta">
          <span className="qr-target" title={targetLabel ?? undefined}>
            {targetLabel ? `记到「${targetLabel}」` : '记到本次会话'}
          </span>
          {status && (
            <span className="qr-status" role="status" aria-live="polite">
              {status}
            </span>
          )}
        </div>
      )}

      <div className="qr-types" role="radiogroup" aria-label="记录类型">
        {PRIMARY_ENTRY_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={type === t}
            className={`qr-pill${type === t ? ' active' : ''}`}
            style={{ '--pill-color': `var(--type-${t})` } as React.CSSProperties}
            onClick={() => pickType(t)}
          >
            <i className="qr-dot" aria-hidden="true" />
            <span>{SHORT_TYPE_LABELS[t]}</span>
          </button>
        ))}
      </div>

      <div className="qr-input-row">
        <input
          ref={ref}
          className="qr-input"
          type="text"
          value={text}
          placeholder={disabledReason || '随手记一句，回车保存…'}
          aria-label="快速记录"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void submit()
            }
          }}
        />
        {variant === 'session' && status && (
          <span className="qr-status" role="status" aria-live="polite">
            {status}
          </span>
        )}
        <button className="qr-submit" type="button" disabled={busy || !text.trim()} onClick={() => void submit()}>
          {busy ? '…' : '记录'}
        </button>
      </div>
    </div>
  )
}
