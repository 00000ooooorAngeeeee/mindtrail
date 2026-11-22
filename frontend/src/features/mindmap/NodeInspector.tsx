// 节点详情检视栏（300px 右侧列内容，界面原型 02 §「检视栏」严格实装）：
// .insp-head / .insp-body / .insp-title / .meta-grid / .note / .commit / .sec-row / .entry-row / .tags / .insp-foot。
// 数据：挂接条目详情走 getNodeLinks（与 NodeLinksPopover 同源）；关联提交尽力而为——
// getSessionCommits 找到该节点首个挂接条目绑定的 commit，再按 repoPath（props 或绑定记录自带）取详情，
// 任一环节失败静默省略（不阻塞详情展示）。
// 能力：外观（形状/颜色/加粗，批量应用到全部选中）、在地图中定位、解除挂接（replaceNodeLinks([]) 由编辑器执行）。
// 由 MindMapEditor 经 createPortal 渲染进 App 的 300px <aside class="inspector">。
import { useEffect, useRef, useState } from 'react'
import { getCommitDetail, getSessionCommits } from '../../api/git'
import { getNodeLinks } from '../../api/linkage'
import { ENTRY_TYPE_LABELS, type LinkedEntry } from '../../api/types'
import type { MindmapNode, MindmapNodeStyle } from './content'
import { NODE_COLORS, NODE_SHAPES } from './nodeStyle'
import { formatUpdatedAt, nodeDisplayText } from './nodeCard'
import { previewLine } from '../linkage/linkage'
import { firstLine, shortHash } from '../session/gitTimeline'
import { formatTime } from '../session/time'
import './inspector.css'

export interface NodeInspectorProps {
  mindmapId: number
  mindmapName: string
  mindmapUpdatedAt?: string | null
  /** 当前选中节点（多选时为第一个）；null = 无选中 → 空态。 */
  node: MindmapNode | null
  /** 选中节点数（>1 时外观区标注「应用于 N 个节点」，与既有批量设色一致）。 */
  selectedCount: number
  /** 该节点挂接条目数（meta「引用记录」与「关联记录」计数）。 */
  linkCount: number
  /** 挂接关系版本号：编辑器解除/重挂后自增，触发本组件重新拉取条目详情。 */
  linkVersion?: number
  /** 关联提交详情所需仓库路径（可选；缺省回退绑定记录自带的 repoPath）。 */
  repoPath?: string | null
  /** 「在地图中定位」：编辑器选中并居中该节点。 */
  onLocate: () => void
  /** 「解除挂接」：编辑器调用 replaceNodeLinks(mindmapId, nodeId, []) 并刷新挂接图。 */
  onUnlink: () => void | Promise<void>
  /** 外观（形状/颜色/加粗）应用到当前选中集。 */
  onUpdateStyles: (patch: Partial<MindmapNodeStyle>) => void
  /** 关联记录行点击：编辑器在纸张带高亮并按会话跳转。 */
  onOpenEntry: (entry: LinkedEntry) => void
}

interface LinkedCommitMeta {
  hash: string
  message: string
}

export function NodeInspector({
  mindmapId,
  mindmapName,
  mindmapUpdatedAt = null,
  node,
  selectedCount,
  linkCount,
  linkVersion = 0,
  repoPath = null,
  onLocate,
  onUnlink,
  onUpdateStyles,
  onOpenEntry,
}: NodeInspectorProps) {
  const nodeId = node?.id ?? null
  const [entries, setEntries] = useState<LinkedEntry[] | null>(null)
  const [commit, setCommit] = useState<LinkedCommitMeta | null>(null)
  // 外观（形状/颜色/加粗）收进「样式」小浮层（原型检视栏无常驻外观区）。
  const [styleOpen, setStyleOpen] = useState(false)
  const styleWrapRef = useRef<HTMLDivElement | null>(null)

  // 切换节点时收起样式浮层（避免浮层跨节点残留）。
  useEffect(() => {
    setStyleOpen(false)
  }, [nodeId])

  // 样式浮层：点击外部 / Esc 关闭（无动效，纯显隐）。
  useEffect(() => {
    if (!styleOpen) return
    const onDown = (e: MouseEvent) => {
      if (!styleWrapRef.current?.contains(e.target as Node)) setStyleOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStyleOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [styleOpen])

  // 挂接条目详情（切换节点 / 解除挂接后刷新）。
  useEffect(() => {
    if (nodeId == null) {
      setEntries(null)
      return
    }
    let cancelled = false
    setEntries(null)
    getNodeLinks(mindmapId, nodeId)
      .then((list) => {
        if (!cancelled) setEntries(list)
      })
      .catch(() => {
        if (!cancelled) setEntries([]) // 加载失败不阻塞详情，按无关联记录展示
      })
    return () => {
      cancelled = true
    }
  }, [mindmapId, nodeId, linkVersion])

  // 关联提交（PRD C3.5 证据展示）：首个有绑定提交的挂接条目 → 提交详情 message；失败静默省略。
  useEffect(() => {
    setCommit(null)
    if (!entries || entries.length === 0) return
    let cancelled = false
    const run = async () => {
      const bySession = new Map<number, number[]>()
      for (const e of entries) {
        const ids = bySession.get(e.sessionId) ?? []
        ids.push(e.entryId)
        bySession.set(e.sessionId, ids)
      }
      for (const [sessionId, entryIds] of bySession) {
        try {
          const bound = await getSessionCommits(sessionId)
          const hit = bound.find((b) => entryIds.includes(b.entryId))
          if (!hit) continue
          const path = repoPath ?? hit.repoPath
          if (!path) continue
          const detail = await getCommitDetail(path, hit.commitHash)
          if (!cancelled) setCommit({ hash: hit.commitHash, message: firstLine(detail.message) })
          return
        } catch {
          // 单个会话/仓库读失败：继续尝试其它会话，全部失败则省略关联提交块
        }
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [entries, repoPath])

  if (!node) {
    return (
      <>
        <div className="insp-head">
          <span>节点详情</span>
        </div>
        <div className="insp-body">
          <div className="insp-empty">选择一个节点查看详情</div>
        </div>
      </>
    )
  }

  const note = (node.note ?? '').trim()
  const tags = node.tags ?? []

  return (
    <>
      <div className="insp-head">
        <span>节点详情</span>
      </div>
      <div className="insp-body">
        <h2 className="insp-title">{nodeDisplayText(node.text, '未命名节点')}</h2>

        <dl className="meta-grid">
          <div>
            <dt>所属导图</dt>
            <dd title={mindmapName}>{mindmapName || '—'}</dd>
          </div>
          <div>
            <dt>更新时间</dt>
            <dd>{formatUpdatedAt(mindmapUpdatedAt) || '—'}</dd>
          </div>
          <div>
            <dt>引用记录</dt>
            <dd>{linkCount} 条</dd>
          </div>
        </dl>

        {note !== '' && <p className="note">{note}</p>}

        {commit && (
          <div className="commit">
            <span className="commit-label">关联提交</span>
            <div>
              <b title={commit.hash}>{shortHash(commit.hash)}</b>
              <span>{commit.message}</span>
            </div>
          </div>
        )}

        <div className="sec-row">
          <span>关联记录</span>
          <span className="count">{linkCount}</span>
        </div>
        {entries === null ? (
          <div className="insp-muted">加载中…</div>
        ) : entries.length === 0 ? (
          <div className="insp-muted">暂无关联记录</div>
        ) : (
          entries.map((entry) => (
            <button
              key={entry.entryId}
              type="button"
              className="entry-row"
              title={`${entry.sessionTitle} #${entry.seq}`}
              onClick={() => onOpenEntry(entry)}
            >
              <span className="entry-time">{formatTime(entry.createdAt)}</span>
              <span>
                <span className="entry-text">{previewLine(entry.contentPreview, 80) || `#${entry.seq}`}</span>
                <span className="entry-type">{ENTRY_TYPE_LABELS[entry.type]}</span>
              </span>
            </button>
          ))
        )}

        <div className="sec-row insp-sec-gap">
          <span>标签</span>
          <span className="count">{tags.length}</span>
        </div>
        <div className="tags">
          {tags.length === 0 ? (
            <span className="insp-muted">暂无标签</span>
          ) : (
            tags.map((tag) => (
              <span key={tag} className="insp-tag">
                {tag}
              </span>
            ))
          )}
        </div>

        <div className="insp-foot">
          <button type="button" className="insp-btn" onClick={onLocate}>
            在地图中定位
          </button>
          <div className="insp-style-wrap" ref={styleWrapRef}>
            <button
              type="button"
              className={`insp-btn${styleOpen ? ' active' : ''}`}
              aria-haspopup="dialog"
              aria-expanded={styleOpen}
              onClick={() => setStyleOpen((v) => !v)}
            >
              样式
            </button>
            {styleOpen && (
              /* mm-style-panel 类名沿用旧验收脚本选择器；此处为「样式」小浮层（原型检视栏无常驻外观区） */
              <div className="insp-style-pop mm-style-panel" role="group" aria-label="节点外观">
                {selectedCount > 1 && <div className="insp-style-note">应用于 {selectedCount} 个节点</div>}
                <div className="mm-style-group">
                  <span className="mm-style-label">形状</span>
                  {NODE_SHAPES.map((shape) => (
                    <button
                      key={shape.id}
                      type="button"
                      className={node.style.shape === shape.id ? 'active' : ''}
                      title={shape.label}
                      onClick={() => onUpdateStyles({ shape: shape.id })}
                    >
                      <span className={`mm-shape-icon shape-${shape.id}`} />
                    </button>
                  ))}
                </div>
                <div className="mm-style-group">
                  <span className="mm-style-label">颜色</span>
                  {NODE_COLORS.map((color) => (
                    <button
                      key={color.id}
                      type="button"
                      className={`mm-color-swatch${node.style.color === color.id ? ' active' : ''}`}
                      title={color.label}
                      style={{ background: color.bg, borderColor: color.border }}
                      onClick={() => onUpdateStyles({ color: color.id })}
                    />
                  ))}
                </div>
                <div className="mm-style-group">
                  <span className="mm-style-label">字重</span>
                  <button
                    type="button"
                    className={`mm-bold-btn${node.style.bold ? ' active' : ''}`}
                    title="加粗"
                    onClick={() => onUpdateStyles({ bold: !node.style.bold })}
                  >
                    <strong>B</strong>
                  </button>
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            className="insp-btn danger"
            onClick={() => void onUnlink()}
            disabled={linkCount === 0}
            title={linkCount === 0 ? '该节点没有挂接记录' : '解除该节点的全部挂接记录'}
          >
            解除挂接
          </button>
        </div>
      </div>
    </>
  )
}
