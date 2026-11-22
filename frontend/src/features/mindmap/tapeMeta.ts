// 纸张会话带（SessionTape）展示纯函数：挂接关系反查 / 条目纯文本摘要 / 头部文案。
// 放在 mindmap 目录（task-1 可新增纯函数文件的约定目录），SessionTape 与单测共用。

/** 挂接图 {nodeId: [entryId]} 反查为 {entryId: [nodeId]}（同一节点去重，保持节点首次出现顺序）。 */
export function entryToNodes(links: Record<string, number[]> | null | undefined): Record<number, string[]> {
  const out: Record<number, string[]> = {}
  if (!links) return out
  for (const [nodeId, entryIds] of Object.entries(links)) {
    for (const entryId of entryIds) {
      const nodes = out[entryId] ?? (out[entryId] = [])
      if (!nodes.includes(nodeId)) nodes.push(nodeId)
    }
  }
  return out
}

/**
 * 条目挂接的节点 id：若当前选中节点也在挂接列表则优先返回它（点条目保持当前节点上下文），
 * 否则返回首个挂接节点；未挂接返回 null（→ 调用 onOpenEntry 打开会话定位）。
 */
export function linkedNodeForEntry(
  entryId: number,
  links: Record<string, number[]> | null | undefined,
  preferredNodeId?: string | null,
): string | null {
  const nodes = entryToNodes(links)[entryId] ?? []
  if (preferredNodeId && nodes.includes(preferredNodeId)) return preferredNodeId
  return nodes[0] ?? null
}

/** 条目正文纯文本摘要（纸张带两行截断的数据源）：去 Markdown 标题/列表/引用符号与行内标记，折叠空白。 */
export function entrySummaryText(contentMd: string | null | undefined, max = 140): string {
  const text = (contentMd ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/^\s{0,3}(#{1,6}\s+|[-*+]\s+|\d+\.\s+|>\s*)/, '').trim())
    .filter((line) => line !== '')
    .join(' ')
    .replace(/`/g, '')
    .replace(/\*\*|__/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > max ? `${text.slice(0, max)}…` : text
}

/** 纸张带头部短码文案：`#会话id · N 条`（88px 宽容不下会话标题；原型同款 `S-07 · 5 条` 短码）。 */
export function tapeHeadCode(sessionId: number | null | undefined, count: number | null | undefined): string {
  const n = typeof count === 'number' && Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
  if (typeof sessionId !== 'number' || !Number.isFinite(sessionId)) return '尚无记录'
  return `#${Math.floor(sessionId)} · ${n} 条`
}
