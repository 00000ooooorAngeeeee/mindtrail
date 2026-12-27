// content_json 数据层纯函数（对应 docs/05 §4 结构）。
// 解析/序列化 + 节点增删改移折叠，全部为纯函数便于单测（08 §6「前端纯函数单测」）。
// 层级关系以 nodes[].parentId 为唯一事实源，edges[] 仅保留 free 连线（M2 自由画布使用）。

export type NodeShape = 'rounded' | 'rect' | 'ellipse' | 'diamond'

export interface MindmapNodeStyle {
  color: string
  bold: boolean
  shape: NodeShape
}

/** 节点轻提交标记（仅记录关键提交消息与提交时间，替代重型 Git 面板）。 */
export interface MindmapNodeCommit {
  message: string
  time: string
}

export interface MindmapNode {
  id: string
  text: string
  note?: string
  style: MindmapNodeStyle
  tags?: string[]
  parentId: string | null
  /** 同级节点显式排序索引（由左侧结构手柄拖放排序维护；缺省按插入顺序）。 */
  order?: number
  layout: { x: number; y: number } | null
  collapsed: boolean
  /** 自由便签（无文本纯形状，PRD B2.5）。 */
  sticky: boolean
  /** AI 自动长出的萌芽草稿态（虚线边框 + 待确认角标）。 */
  draft?: boolean
  /** 节点来源标记（ai=通过 MCP 自动生长；缺省/user=人工创建）。 */
  source?: 'ai' | 'user'
  /** 轻提交标记（画布显示图标+已提交，详情展示提交消息与提交时间）。 */
  commit?: MindmapNodeCommit | null
}

export type MindmapEdgeType = 'parent-child' | 'free'

export interface MindmapEdge {
  id: string
  source: string
  target: string
  type: MindmapEdgeType
  label?: string | null
}

export interface MindmapContent {
  version: number
  rootNodeId: string
  nodes: Record<string, MindmapNode>
  edges: MindmapEdge[]
}

export const DEFAULT_NODE_STYLE: MindmapNodeStyle = { color: 'default', bold: false, shape: 'rounded' }

/** 新建导图的默认内容：单个根节点「中心主题」（与后端 MindmapContentUtil.defaultContentJson 对齐，PRD B1.1）。 */
export function defaultContent(): MindmapContent {
  return {
    version: 1,
    rootNodeId: 'n1',
    nodes: {
      n1: {
        id: 'n1',
        text: '中心主题',
        note: '',
        style: { ...DEFAULT_NODE_STYLE },
        tags: [],
        parentId: null,
        layout: null,
        collapsed: false,
        sticky: false,
      },
    },
    edges: [],
  }
}

/** 解析 content_json 字符串为结构化对象；空值回退为默认内容，非法 JSON 抛错。 */
export function parseContent(json: string | null | undefined): MindmapContent {
  if (json == null || json.trim() === '') {
    return defaultContent()
  }
  try {
    return normalize(JSON.parse(json) as Partial<MindmapContent>)
  } catch {
    throw new Error('导图内容不是合法 JSON')
  }
}

function normalize(raw: Partial<MindmapContent>): MindmapContent {
  const nodes: Record<string, MindmapNode> = {}
  const rawNodes = raw.nodes ?? {}
  for (const [id, n] of Object.entries(rawNodes)) {
    nodes[id] = {
      id,
      text: n.text ?? '',
      note: n.note,
      style: { ...DEFAULT_NODE_STYLE, ...(n.style ?? {}) },
      tags: n.tags ?? [],
      parentId: n.parentId ?? null,
      ...(typeof n.order === 'number' && Number.isFinite(n.order) ? { order: n.order } : {}),
      layout: n.layout ?? null,
      collapsed: n.collapsed ?? false,
      sticky: n.sticky ?? false,
      ...(n.draft ? { draft: true } : {}),
      ...(n.source === 'ai' || n.source === 'user' ? { source: n.source } : {}),
      ...(n.commit && typeof n.commit.message === 'string' && n.commit.message.trim() !== ''
        ? { commit: { message: n.commit.message.trim(), time: typeof n.commit.time === 'string' ? n.commit.time.trim() : '' } }
        : {}),
    }
  }
  return {
    version: raw.version ?? 1,
    rootNodeId: raw.rootNodeId ?? Object.keys(nodes)[0] ?? 'n1',
    nodes,
    edges: Array.isArray(raw.edges) ? raw.edges : [],
  }
}

export function serializeContent(content: MindmapContent): string {
  return JSON.stringify(content)
}

/** 生成下一个节点 id（形如 n1/n2/…，取现有最大数字 +1）。 */
export function nextNodeId(content: MindmapContent): string {
  let max = 0
  for (const id of Object.keys(content.nodes)) {
    const m = /^n(\d+)$/.exec(id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `n${max + 1}`
}

/** 生成下一个边 id（形如 e1/e2/…）。 */
export function nextEdgeId(content: MindmapContent): string {
  let max = 0
  for (const e of content.edges) {
    const m = /^e(\d+)$/.exec(e.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `e${max + 1}`
}

/** 收集某节点的所有后代（不含自身）。 */
export function descendants(content: MindmapContent, id: string): Set<string> {
  const children = buildChildren(content)
  const seen = new Set<string>()
  const stack = [id]
  while (stack.length) {
    const cur = stack.pop()!
    if (seen.has(cur)) continue
    seen.add(cur)
    for (const c of children.get(cur) ?? []) stack.push(c)
  }
  seen.delete(id)
  return seen
}

function buildChildren(content: MindmapContent): Map<string, string[]> {
  const children = new Map<string, string[]>()
  for (const n of Object.values(content.nodes)) {
    if (!n.parentId) continue
    const arr = children.get(n.parentId) ?? []
    arr.push(n.id)
    children.set(n.parentId, arr)
  }
  return children
}

/** 获取某节点的直接子节点 id 列表，按显式 order 稳定排序（缺省排在末尾并保持原插入顺序）。 */
export function getOrderedChildren(content: MindmapContent, parentId: string): string[] {
  const list: MindmapNode[] = []
  for (const n of Object.values(content.nodes)) {
    if (n.parentId === parentId) list.push(n)
  }
  list.sort((a, b) => {
    const oa = typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER
    const ob = typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER
    return oa - ob
  })
  return list.map((n) => n.id)
}

function reindexChildren(nodes: Record<string, MindmapNode>, orderedIds: string[]): void {
  orderedIds.forEach((id, idx) => {
    const n = nodes[id]
    if (n && n.order !== idx) {
      nodes[id] = { ...n, order: idx }
    }
  })
}

/** 新增子节点（parentId 指向目标），返回新内容。可带布局坐标。 */
export function addChild(
  content: MindmapContent,
  parentId: string,
  text = '',
  layout: { x: number; y: number } | null = null,
): MindmapContent {
  const id = nextNodeId(content)
  const node: MindmapNode = {
    id,
    text,
    style: { ...DEFAULT_NODE_STYLE },
    tags: [],
    parentId,
    layout,
    collapsed: false,
    sticky: false,
  }
  return { ...content, nodes: { ...content.nodes, [id]: node } }
}

/** 新增自由便签（无文本纯形状/备注卡，PRD B2.5）：text 空、sticky 标记、默认琥珀色。
 *  挂载到指定父节点（人工验收：便签应成为选中节点的子节点）；缺省或父节点不存在时回退根节点。 */
export function addStickyNote(
  content: MindmapContent,
  layout: { x: number; y: number } | null = null,
  parentId: string | null = null,
): MindmapContent {
  const target = parentId && content.nodes[parentId] ? parentId : content.rootNodeId
  const id = nextNodeId(content)
  const node: MindmapNode = {
    id,
    text: '',
    style: { ...DEFAULT_NODE_STYLE, color: 'amber' },
    tags: [],
    parentId: target,
    layout,
    collapsed: false,
    sticky: true,
  }
  return { ...content, nodes: { ...content.nodes, [id]: node } }
}

/** 新增同级节点（挂在目标节点的父节点下；根节点退化为在根下新增子节点）。 */
export function addSibling(
  content: MindmapContent,
  id: string,
  text = '',
  layout: { x: number; y: number } | null = null,
): MindmapContent {
  const node = content.nodes[id]
  if (!node) return content
  const parentId = node.parentId && content.nodes[node.parentId] ? node.parentId : content.rootNodeId
  return addChild(content, parentId, text, layout)
}

/** 更新节点文本（编辑 AI 草稿新枝时自动转正为实线节点）。 */
export function updateNodeText(content: MindmapContent, id: string, text: string): MindmapContent {
  const node = content.nodes[id]
  if (!node) return content
  if (node.text === text && !node.draft) return content
  const next: MindmapNode = { ...node, text }
  if (next.draft) delete next.draft
  return { ...content, nodes: { ...content.nodes, [id]: next } }
}

/** 确认保留单个 AI 草稿新枝（清除 draft 标记；非草稿返回原引用）。 */
export function confirmDraftNode(content: MindmapContent, id: string): MindmapContent {
  const node = content.nodes[id]
  if (!node || !node.draft) return content
  const next: MindmapNode = { ...node }
  delete next.draft
  return { ...content, nodes: { ...content.nodes, [id]: next } }
}

/** 一键确认保留全部 AI 草稿新枝（无草稿返回原引用）。 */
export function confirmAllDraftNodes(content: MindmapContent): MindmapContent {
  let changed = false
  const nodes: Record<string, MindmapNode> = {}
  for (const [id, n] of Object.entries(content.nodes)) {
    if (n.draft) {
      const next: MindmapNode = { ...n }
      delete next.draft
      nodes[id] = next
      changed = true
    } else {
      nodes[id] = n
    }
  }
  return changed ? { ...content, nodes } : content
}

/** 统计当前导图待确认的 AI 草稿新枝数量。 */
export function countDraftNodes(content: MindmapContent): number {
  let count = 0
  for (const n of Object.values(content.nodes)) {
    if (n.draft) count++
  }
  return count
}

/** 更新节点摘句/备注（node.note；无变化返回原内容引用，apply 跳过）。 */
export function updateNodeNote(content: MindmapContent, id: string, note: string): MindmapContent {
  const node = content.nodes[id]
  if (!node) return content
  if ((node.note ?? '') === note) return content
  return { ...content, nodes: { ...content.nodes, [id]: { ...node, note } } }
}

/** 更新节点轻提交标记（传 null 或空消息时清除；无变化返回原内容引用）。 */
export function updateNodeCommit(
  content: MindmapContent,
  id: string,
  commit: MindmapNodeCommit | null,
): MindmapContent {
  const node = content.nodes[id]
  if (!node) return content
  const nextCommit: MindmapNodeCommit | null =
    commit && commit.message.trim() !== ''
      ? { message: commit.message.trim(), time: (commit.time ?? '').trim() }
      : null
  const prev = node.commit ?? null
  if (prev === null && nextCommit === null) return content
  if (prev && nextCommit && prev.message === nextCommit.message && prev.time === nextCommit.time) return content
  const nextNode: MindmapNode = { ...node }
  if (nextCommit) nextNode.commit = nextCommit
  else delete nextNode.commit
  return { ...content, nodes: { ...content.nodes, [id]: nextNode } }
}

/** 更新节点标签列表（去空白、保序去重；无变化返回原内容引用，apply 跳过）。 */
export function updateNodeTags(content: MindmapContent, id: string, tags: string[]): MindmapContent {
  const node = content.nodes[id]
  if (!node) return content
  const cleaned: string[] = []
  const seen = new Set<string>()
  for (const raw of tags) {
    const t = raw.trim()
    if (!t || seen.has(t)) continue
    seen.add(t)
    cleaned.push(t)
  }
  const prev = node.tags ?? []
  if (prev.length === cleaned.length && prev.every((v, i) => v === cleaned[i])) return content
  return { ...content, nodes: { ...content.nodes, [id]: { ...node, tags: cleaned } } }
}

/** 更新节点样式（形状/颜色/加粗，按 Partial 合并，PRD B2.4/B2.6 批量设色）；节点不存在跳过，无变化返回原内容。 */
export function updateNodesStyle(
  content: MindmapContent,
  ids: string[],
  style: Partial<MindmapNodeStyle>,
): MindmapContent {
  let changed = false
  let nodes = content.nodes
  for (const id of ids) {
    const node = nodes[id]
    if (!node) continue
    nodes = { ...nodes, [id]: { ...node, style: { ...node.style, ...style } } }
    changed = true
  }
  return changed ? { ...content, nodes } : content
}

/** 删除子树（含自身）；根节点不可删，返回原内容。 */
export function deleteSubtree(content: MindmapContent, id: string): MindmapContent {
  const node = content.nodes[id]
  if (!node || node.parentId === null) return content
  const toRemove = descendants(content, id)
  toRemove.add(id)

  const nodes: Record<string, MindmapNode> = {}
  for (const [nid, n] of Object.entries(content.nodes)) {
    if (!toRemove.has(nid)) nodes[nid] = n
  }
  const edges = content.edges.filter((e) => !toRemove.has(e.source) && !toRemove.has(e.target))
  return { ...content, nodes, edges }
}

/** 批量删除多个节点（含各自子树，PRD B2.6）；根节点跳过；选中子树的父与后代按并集只删一次。 */
export function deleteNodes(content: MindmapContent, ids: string[]): MindmapContent {
  const toRemove = new Set<string>()
  for (const id of ids) {
    const node = content.nodes[id]
    if (!node || node.parentId === null) continue
    toRemove.add(id)
    for (const d of descendants(content, id)) toRemove.add(d)
  }
  if (toRemove.size === 0) return content
  const nodes: Record<string, MindmapNode> = {}
  for (const [nid, n] of Object.entries(content.nodes)) {
    if (!toRemove.has(nid)) nodes[nid] = n
  }
  const edges = content.edges.filter((e) => !toRemove.has(e.source) && !toRemove.has(e.target))
  return { ...content, nodes, edges }
}

/** 移动节点到新父节点；根不可移；移到自身/自身子树（成环）或目标不存在时返回原内容。 */
export function moveNode(content: MindmapContent, id: string, newParentId: string): MindmapContent {
  return reparentNode(content, id, newParentId)
}

/** 将节点重挂到新父节点末尾（维护 order 索引）；可选同步更新该节点的 layout 坐标。 */
export function reparentNode(
  content: MindmapContent,
  sourceId: string,
  targetParentId: string,
  targetPos?: { x: number; y: number } | null,
): MindmapContent {
  const source = content.nodes[sourceId]
  if (!source || source.parentId === null) return content
  if (sourceId === targetParentId || !content.nodes[targetParentId]) return content
  if (descendants(content, sourceId).has(targetParentId)) return content

  const oldParentId = source.parentId
  const sameParent = oldParentId === targetParentId
  const roundedPos = targetPos ? { x: Math.round(targetPos.x), y: Math.round(targetPos.y) } : undefined
  const posChanged =
    roundedPos !== undefined && (source.layout?.x !== roundedPos.x || source.layout?.y !== roundedPos.y)

  if (sameParent && !posChanged) return content

  const nodes: Record<string, MindmapNode> = { ...content.nodes }
  const movedNode: MindmapNode = {
    ...source,
    parentId: targetParentId,
    ...(roundedPos !== undefined ? { layout: roundedPos } : {}),
  }
  // 人工拖动层级时，AI 草稿新枝自动转正
  if (movedNode.draft) delete movedNode.draft
  nodes[sourceId] = movedNode

  if (!sameParent) {
    const nextSibs = getOrderedChildren(content, targetParentId)
    nextSibs.push(sourceId)
    reindexChildren(nodes, nextSibs)
    const oldSibs = getOrderedChildren(content, oldParentId).filter((nid) => nid !== sourceId)
    reindexChildren(nodes, oldSibs)
  }

  return { ...content, nodes }
}

/** 将 source 移动到 target 的同级前方或后方（支持同父重排与跨父插入），维护 order 索引。 */
export function reorderSibling(
  content: MindmapContent,
  sourceId: string,
  targetId: string,
  position: 'before' | 'after',
): MindmapContent {
  const source = content.nodes[sourceId]
  const target = content.nodes[targetId]
  if (!source || !target) return content
  if (sourceId === targetId) return content
  if (source.parentId === null || target.parentId === null) return content

  const newParentId = target.parentId
  if (!content.nodes[newParentId]) return content
  if (source.parentId !== newParentId && descendants(content, sourceId).has(newParentId)) return content

  const original = getOrderedChildren(content, newParentId)
  const list = original.filter((nid) => nid !== sourceId)
  const targetIdx = list.indexOf(targetId)
  if (targetIdx === -1) return content
  list.splice(position === 'before' ? targetIdx : targetIdx + 1, 0, sourceId)

  if (
    source.parentId === newParentId &&
    list.length === original.length &&
    list.every((nid, i) => nid === original[i])
  ) {
    return content
  }

  const nodes: Record<string, MindmapNode> = { ...content.nodes }
  const reorderedNode: MindmapNode = { ...source, parentId: newParentId }
  // 人工调整同级顺序时，AI 草稿新枝自动转正
  if (reorderedNode.draft) delete reorderedNode.draft
  nodes[sourceId] = reorderedNode
  reindexChildren(nodes, list)
  if (source.parentId !== newParentId) {
    const oldSibs = getOrderedChildren(content, source.parentId).filter((nid) => nid !== sourceId)
    reindexChildren(nodes, oldSibs)
  }

  return { ...content, nodes }
}

/**
 * 无损合并节点：将 source 合并入 target 后删除 source。
 * - 标题：target 为空则继承 source 标题；两者均非空且不同则在 target.note 追加「【合并自：…】」
 * - 备注：保留双方非空备注，以空行分隔
 * - 标签：保序去重合并
 * - 子节点：source 的直接子节点全部重挂到 target 末尾
 * - 自由边：端点重定向至 target，剔除自环与重复边（优先保留非空标签）
 */
export function mergeNodes(content: MindmapContent, sourceId: string, targetId: string): MindmapContent {
  const source = content.nodes[sourceId]
  const target = content.nodes[targetId]
  if (!source || !target) return content
  if (sourceId === targetId) return content
  if (sourceId === content.rootNodeId || source.parentId === null) return content
  if (descendants(content, sourceId).has(targetId)) return content

  const srcTitle = source.text.trim()
  const tgtTitle = target.text.trim()
  const nextText = tgtTitle === '' && srcTitle !== '' ? source.text : target.text

  const noteParts: string[] = []
  const tgtNote = (target.note ?? '').trim()
  const srcNote = (source.note ?? '').trim()
  if (tgtNote) noteParts.push(tgtNote)
  if (tgtTitle !== '' && srcTitle !== '' && tgtTitle !== srcTitle) {
    noteParts.push(`【合并自：${srcTitle}】`)
  }
  if (srcNote) noteParts.push(srcNote)
  const nextNote = noteParts.length > 0 ? noteParts.join('\n\n') : target.note

  const mergedTags: string[] = []
  const seenTags = new Set<string>()
  for (const raw of [...(target.tags ?? []), ...(source.tags ?? [])]) {
    const t = raw.trim()
    if (!t || seenTags.has(t)) continue
    seenTags.add(t)
    mergedTags.push(t)
  }

  const nodes: Record<string, MindmapNode> = { ...content.nodes }
  const mergedTarget: MindmapNode = {
    ...target,
    text: nextText,
    ...(nextNote !== undefined ? { note: nextNote } : {}),
    tags: mergedTags,
    ...(!target.commit && source.commit ? { commit: source.commit } : {}),
  }
  // 人工执行合并后，目标节点自动转正
  if (mergedTarget.draft) delete mergedTarget.draft
  nodes[targetId] = mergedTarget

  const targetChildren = getOrderedChildren(content, targetId).filter((nid) => nid !== sourceId)
  const sourceChildren = getOrderedChildren(content, sourceId)
  for (const cid of sourceChildren) {
    nodes[cid] = { ...nodes[cid], parentId: targetId }
  }
  reindexChildren(nodes, [...targetChildren, ...sourceChildren])

  const oldParentId = source.parentId
  delete nodes[sourceId]
  if (oldParentId && oldParentId !== targetId && nodes[oldParentId]) {
    const oldSibs = getOrderedChildren(content, oldParentId).filter((nid) => nid !== sourceId)
    reindexChildren(nodes, oldSibs)
  }

  const edges: MindmapEdge[] = []
  const edgeIndex = new Map<string, number>()
  for (const e of content.edges) {
    const nextSource = e.source === sourceId ? targetId : e.source
    const nextTarget = e.target === sourceId ? targetId : e.target
    if (nextSource === nextTarget) continue
    const key = `${nextSource}->${nextTarget}`
    const existingIdx = edgeIndex.get(key)
    if (existingIdx !== undefined) {
      if (!edges[existingIdx].label && e.label) {
        edges[existingIdx] = { ...edges[existingIdx], label: e.label }
      }
      continue
    }
    edgeIndex.set(key, edges.length)
    edges.push({ ...e, source: nextSource, target: nextTarget })
  }

  return { ...content, nodes, edges }
}

/** 折叠/展开切换。 */
export function toggleCollapse(content: MindmapContent, id: string): MindmapContent {
  const node = content.nodes[id]
  if (!node) return content
  return { ...content, nodes: { ...content.nodes, [id]: { ...node, collapsed: !node.collapsed } } }
}

/**
 * 更新自由边标签（PRD B2.2 P1「可编辑标签」；label 字段语义见 docs/05 §4）。
 * 空白/纯空格视为清除（置 null）；边不存在或无变化返回原内容（引用相等，apply 跳过）。
 */
export function updateEdgeLabel(content: MindmapContent, edgeId: string, label: string): MindmapContent {
  const edge = content.edges.find((e) => e.id === edgeId)
  if (!edge) return content
  const next = label.trim() === '' ? null : label.trim()
  if ((edge.label ?? null) === next) return content
  return { ...content, edges: content.edges.map((e) => (e.id === edgeId ? { ...e, label: next } : e)) }
}
