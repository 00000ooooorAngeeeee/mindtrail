// 72px 底部快速记录条（界面原型 02 §6 / README §7）：类型选择 + 输入 + 状态 + 记录。
// 写入当前会话（App 决定 sessionId）；导图视图下 App 会把新条目挂到当前选中节点。
// 无会话时给出禁用原因（3 秒后清空状态，无动画，原型要求）。
import { useCallback, useEffect, useRef, useState } from 'react'
import { ENTRY_TYPES, ENTRY_TYPE_LABELS, type EntryType } from '../api/types'
import { loadEntryType, saveEntryType } from '../features/session/typeMemory'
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
  /** Ctrl+E 聚焦入口（App 持有）。 */
  inputRef?: React.RefObject<HTMLInputElement>
  /** 无可用会话时的说明；null = 可记录。 */
  disabledReason?: string | null
  onSubmit: (input: QuickRecordInput) => Promise<QuickRecordResult>
}

export function QuickRecordBar({ inputRef, disabledReason = null, onSubmit }: QuickRecordBarProps) {
  const [type, setType] = useState<EntryType>(() => loadEntryType())
  const [text, setText] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const localRef = useRef<HTMLInputElement>(null)
  const statusTimer = useRef<number | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)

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

  // 点击外部关闭类型菜单（原型无动画，纯显隐）
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menuOpen])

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
    <div className="capture" ref={rootRef}>
      <button
        className="type-btn"
        id="typeBtn"
        type="button"
        title="切换记录类型"
        aria-haspopup="listbox"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((v) => !v)}
      >
        <i style={{ background: `var(--type-${type})` }} />
        <span>{ENTRY_TYPE_LABELS[type]}</span>
        <span className="caret">▾</span>
      </button>
      {menuOpen && (
        <ul className="type-menu" role="listbox" aria-label="记录类型">
          {ENTRY_TYPES.map((t) => (
            <li key={t}>
              <button
                type="button"
                role="option"
                aria-selected={t === type}
                className={t === type ? 'active' : ''}
                onClick={() => {
                  setType(t)
                  saveEntryType(t)
                  setMenuOpen(false)
                  ref.current?.focus()
                }}
              >
                <i style={{ background: `var(--type-${t})` }} />
                {ENTRY_TYPE_LABELS[t]}
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={ref}
        className="cap-input"
        id="capInput"
        type="text"
        value={text}
        placeholder="记录此刻的判断、错误或下一步…"
        aria-label="快速记录"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void submit()
          }
        }}
      />
      <span className="cap-status" id="capStatus" role="status">
        {status}
      </span>
      <button className="cap-btn" id="capBtn" type="button" disabled={busy} onClick={() => void submit()}>
        {busy ? '记录中…' : '记录'}
      </button>
    </div>
  )
}
