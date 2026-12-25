import { memo } from 'react'
import { ENTRY_TYPE_LABELS, type Entry, type NodeRef } from '../../api/types'
import { IconLink, IconNode } from '../../components/Icons'
import { shortHash } from './gitTimeline'
import { renderMarkdown } from './markdown'

/**
 * 条目卡片展示态（memo 化）：Markdown 渲染（06 §9）+ 标签 + commit 徽标（点击查看详情，PRD C3.5）
 * + 引用节点 chips（v1.1 联动：点击跳转导图节点定位，PRD §5 条目引用节点）。
 */
export const EntryCard = memo(function EntryCard({
  entry,
  nodes,
  onEdit,
  onDelete,
  onCommitClick,
  onNodeClick,
  onManageNodes,
}: {
  entry: Entry
  nodes?: NodeRef[]
  onEdit: (entry: Entry) => void
  onDelete: (entry: Entry) => void
  onCommitClick: (entry: Entry, hash: string) => void
  onNodeClick?: (ref: NodeRef) => void
  onManageNodes?: () => void
}) {
  return (
    <div className="entry-card">
      <div className="entry-meta">
        <span className="entry-type-dot" aria-hidden="true" />
        <span className="entry-chip">{ENTRY_TYPE_LABELS[entry.type]}</span>
        <span className="entry-seq">#{entry.seq}</span>
      </div>
      <div
        className="entry-content entry-md"
        data-testid={`entry-md-${entry.id}`}
        dangerouslySetInnerHTML={{ __html: renderMarkdown(entry.contentMd) }}
      />
      {nodes && nodes.length > 0 && (
        <div className="entry-node-chips">
          {nodes.map((r) => (
            <button
              key={`${r.mindmapId}:${r.nodeId}`}
              className="entry-node-chip"
              title={`跳转到「${r.mindmapName}」的节点`}
              onClick={() => onNodeClick?.(r)}
            >
              <IconLink size={11} />
              <span className="entry-node-chip-text">
                {r.mindmapName}：{r.nodeText || '（空白便签）'}
              </span>
            </button>
          ))}
        </div>
      )}
      {entry.commits && entry.commits.length > 0 && (
        <div className="entry-commits">
          {entry.commits.map((h) => (
            <button key={h} className="commit-badge" title={`查看提交详情 ${h}`} onClick={() => onCommitClick(entry, h)}>
              {shortHash(h)}
            </button>
          ))}
        </div>
      )}
      <div className="entry-actions">
        <button onClick={() => onManageNodes?.()}>
          <IconNode size={11} />
          <span>节点</span>
        </button>
        <button onClick={() => onEdit(entry)}>编辑</button>
        <button className="danger" onClick={() => onDelete(entry)}>
          删除
        </button>
      </div>
    </div>
  )
})
