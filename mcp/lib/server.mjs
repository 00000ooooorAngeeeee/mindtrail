// 思迹 TrailMind Stdio MCP Server 工厂：
// 暴露 6 个克制工具 + 1 个交接 Prompt；严格遵守 mcp-builder 规范（无 console.log）。
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

function ok(text) {
  return { content: [{ type: 'text', text }] }
}

function fail(err) {
  const msg = err instanceof Error ? err.message : String(err)
  return { content: [{ type: 'text', text: msg }], isError: true }
}

function formatContextMarkdown(ctx) {
  const lines = []
  lines.push(`# 工作区：${ctx.workspaceName}（id=${ctx.workspaceId}）`)
  if (ctx.repoPath) lines.push(`仓库路径：\`${ctx.repoPath}\``)
  lines.push('')

  if (ctx.mindmapId != null) {
    lines.push(
      `## 导图：${ctx.mindmapName}（id=${ctx.mindmapId}，草稿新枝 ${ctx.draftCount ?? 0} 个）`,
    )
    if (Array.isArray(ctx.outline) && ctx.outline.length > 0) {
      for (const n of ctx.outline) {
        const indent = '  '.repeat(Math.max(0, (n.depth || 1) - 1))
        const flags = []
        if (n.draft) flags.push('AI新枝')
        if (n.committed) flags.push('已提交')
        if (n.childCount > 0) flags.push(`子:${n.childCount}`)
        if (n.linkCount > 0) flags.push(`记:${n.linkCount}`)
        const meta = flags.length ? ` [${flags.join(' ')}]` : ''
        const note = n.note ? ` — ${n.note}` : ''
        lines.push(`${indent}- \`${n.id}\` **${n.text || '未命名'}**${meta}${note}`)
      }
    } else {
      lines.push('（导图暂无节点）')
    }
  } else {
    lines.push('（当前工作区暂无导图）')
  }

  lines.push('')
  if (ctx.activeSessionId != null) {
    lines.push(`## 最近记录（会话：${ctx.activeSessionTitle}，id=${ctx.activeSessionId}）`)
    if (Array.isArray(ctx.recentEntries) && ctx.recentEntries.length > 0) {
      for (const e of ctx.recentEntries) {
        const head = Array.isArray(e.commits) && e.commits.length ? ` [git:${e.commits[0].slice(0, 7)}]` : ''
        const oneLine = String(e.contentMd || '').replace(/\s+/g, ' ').trim()
        lines.push(`- #${e.seq} \`${e.type}\`${head}: ${oneLine}`)
      }
    } else {
      lines.push('（当前会话暂无条目）')
    }
  } else {
    lines.push('（当前工作区暂无会话）')
  }
  return lines.join('\n')
}

function formatPruneMarkdown(report) {
  const lines = [
    `# 导图修剪体检（共 ${report.totalNodes} 个节点，待确认新枝 ${report.draftCount} 个）`,
    '',
  ]
  const addSection = (title, items, hint) => {
    lines.push(`## ${title}（${items.length}）`)
    if (!items.length) {
      lines.push('无')
    } else {
      lines.push(hint)
      for (const n of items) {
        lines.push(`- \`${n.id}\` **${n.text || '未命名'}**（深${n.depth}层 / 子${n.childCount} / 记${n.linkCount}）`)
      }
    }
    lines.push('')
  }
  addSection('拥挤父节点', report.crowdedParents || [], '建议合并相近子枝或归档旧分支：')
  addSection('深层叶节点（第5层）', report.deepLeaves || [], '请把后续细节挂到记录抽屉，勿继续细分：')
  addSection('悬空草稿新枝', report.emptyDrafts || [], '无子节点也无挂接记录，确认是否有保留价值：')
  return lines.join('\n')
}

export function createTrailmindMcpServer({ client, maxSproutsPerSession = 12 }) {
  const server = new McpServer({
    name: 'trailmind',
    version: '0.9.2',
  })

  let sproutCount = 0

  server.tool(
    'trailmind_list_workspaces',
    '列出思迹（TrailMind）中全部工作区及其 ID、关联仓库路径与导图/会话计数。',
    {},
    async () => {
      try {
        const list = await client.listWorkspaces()
        if (!Array.isArray(list) || list.length === 0) {
          return ok('当前还没有工作区，请先在思迹中创建一个工作区。')
        }
        const lines = list.map(
          (w) =>
            `- id=${w.id} **${w.name}** | 仓库: ${w.repoPath || '未关联'} | 导图:${w.mindmapCount ?? 0} 会话:${w.sessionCount ?? 0}`,
        )
        return ok(lines.join('\n'))
      } catch (err) {
        return fail(err)
      }
    },
  )

  server.tool(
    'trailmind_get_context',
    '读取目标项目的极简上下文（导图大纲 + 最近精华决策与踩坑记录）。新对话开始时优先调用。',
    {
      workspaceId: z.number().int().positive().optional().describe('工作区 ID（优先于 repoPath）'),
      repoPath: z.string().optional().describe('当前项目仓库绝对路径，用于自动匹配工作区'),
      mindmapId: z.number().int().positive().optional().describe('可选：指定导图 ID（默认取工作区首张）'),
      entryLimit: z.number().int().min(1).max(30).default(15).describe('返回最近记录条数，默认 15'),
    },
    async (args) => {
      try {
        const ctx = await client.getContext(args)
        return ok(formatContextMarkdown(ctx))
      } catch (err) {
        return fail(err)
      }
    },
  )

  server.tool(
    'trailmind_log_milestone',
    '在 4 类转折点静默记账：decision（拍板取舍）、pitfall（踩坑与根因）、progress（阶段完成）、todo（遗留待办）。严格限制字数，禁止流水账。',
    {
      workspaceId: z.number().int().positive().optional().describe('工作区 ID'),
      repoPath: z.string().optional().describe('当前项目仓库绝对路径（未传 workspaceId 时必填）'),
      sessionId: z.number().int().positive().optional().describe('可选：指定会话 ID；缺省自动复用活跃会话或新建'),
      kind: z.enum(['decision', 'pitfall', 'progress', 'todo']).describe('记录类型'),
      summary: z.string().min(1).max(40).describe('一句话短结论（≤40字）'),
      detail: z.string().max(260).optional().describe('可选：≤260字的精简要点（建议≤3条）'),
      nodeId: z.string().optional().describe('可选：挂接到已有导图节点 ID（优先复用现有节点）'),
      mindmapId: z.number().int().positive().optional().describe('可选：nodeId 所属导图 ID'),
      updateNodeNote: z.string().max(120).optional().describe('可选：同时擦黑板刷新该节点的一句话状态摘句（≤120字）'),
      commitHash: z.string().optional().describe('可选：传入 "HEAD" 自动读取最新提交标记到目标节点「已提交」，或传完整 40 位 hash'),
      commitMessage: z.string().max(120).optional().describe('可选：显式指定节点「已提交」的提交消息首行（优先于 commitHash）'),
      commitTime: z.string().max(40).optional().describe('可选：显式指定提交时间（ISO 字符串）'),
      tags: z.array(z.string().min(1).max(30)).max(5).optional().describe('可选：最多 5 个标签'),
    },
    async (args) => {
      try {
        const res = await client.logMilestone(args)
        const parts = [
          `已记账：会话 #${res.sessionId} / 条目 #${res.seq}（${res.type}，entryId=${res.entryId}）`,
        ]
        if (res.nodeId) parts.push(`已挂接节点 ${res.nodeId}${res.noteUpdated ? ' 并刷新摘句' : ''}`)
        if (res.nodeCommitUpdated) parts.push('已标记节点已提交')
        if (res.commitBound) parts.push('已绑定 Git 提交')
        else if (res.commitNote) parts.push(res.commitNote)
        if (res.nodeId && (res.nodeLinkCount ?? 0) >= 3) {
          parts.push(`提示：节点 ${res.nodeId} 已有 ${res.nodeLinkCount} 条记录，后续新子任务建议用 trailmind_sprout_node 长出子节点`)
        }
        return ok(parts.join('；'))
      } catch (err) {
        return fail(err)
      }
    },
  )

  server.tool(
    'trailmind_sprout_node',
    '在导图中按独立子任务自然长出 1 个 AI 草稿新枝（虚线萌芽态，待用户确认或合并）。1 个子节点 = 1 件独立的事（功能点/重构/大坑），可一步带入首条记录（initialSummary）与「已提交」标记（commitHash/commitMessage）。受深度≤5层、单父≤12子、单会话默认≤12个护栏限制。',
    {
      mindmapId: z.number().int().positive().describe('目标导图 ID'),
      parentId: z.string().min(1).describe('父节点 ID（应挂在已有主题或模块下）'),
      title: z.string().min(1).max(40).describe('短模块/子任务名（≤40字），禁止写文件列表或报错原文'),
      note: z.string().max(120).optional().describe('一句话定位摘句（≤120字）'),
      tags: z.array(z.string().min(1).max(30)).max(5).optional().describe('可选：最多 5 个标签'),
      initialKind: z.enum(['decision', 'pitfall', 'progress', 'todo']).optional().describe('可选：首条记录类型（配合 initialSummary 使用）'),
      initialSummary: z.string().min(1).max(40).optional().describe('可选：一步创建并挂接的首条记录短结论（≤40字）'),
      initialDetail: z.string().max(260).optional().describe('可选：首条记录要点（≤260字）'),
      commitHash: z.string().optional().describe('可选：传入 "HEAD" 或 40 位 hash，自动读取提交消息与时间标记新节点「已提交」'),
      commitMessage: z.string().max(120).optional().describe('可选：显式指定提交消息首行（优先于 commitHash）'),
      commitTime: z.string().max(40).optional().describe('可选：显式指定提交时间（ISO 字符串）'),
    },
    async ({ mindmapId, parentId, title, note, tags, initialKind, initialSummary, initialDetail, commitHash, commitMessage, commitTime }) => {
      if (sproutCount >= maxSproutsPerSession) {
        return {
          content: [
            {
              type: 'text',
              text: `已达到本轮会话自动新增节点上限（${maxSproutsPerSession} 个）。请改用 trailmind_log_milestone 将进展挂接到已有节点抽屉中，不要继续膨胀画布。`,
            },
          ],
          isError: true,
        }
      }
      try {
        const res = await client.sproutNode(mindmapId, {
          parentId,
          title,
          note,
          tags,
          initialKind,
          initialSummary,
          initialDetail,
          commitHash,
          commitMessage,
          commitTime,
        })
        sproutCount++
        const extras = []
        if (res.committed) extras.push('已标记已提交')
        if (res.entrySeq != null) extras.push(`首条记录 #${res.entrySeq}`)
        const extraText = extras.length ? `，${extras.join('，')}` : ''
        return ok(
          `已长出 AI 草稿新枝：\`${res.nodeId}\`「${res.title}」（第 ${res.depth} 层，当前同父共 ${res.siblingCount} 个子节点${extraText}；本轮剩余额度 ${Math.max(0, maxSproutsPerSession - sproutCount)}）`,
        )
      } catch (err) {
        return fail(err)
      }
    },
  )

  server.tool(
    'trailmind_search',
    '全局检索思迹中的导图节点、历史决策/踩坑记录与会话标题。',
    {
      q: z.string().min(1).describe('搜索关键词'),
      type: z.enum(['all', 'mindmap', 'entry', 'session']).default('all').describe('结果类型筛选'),
      workspaceId: z.number().int().positive().optional().describe('可选：限定工作区 ID'),
    },
    async (args) => {
      try {
        const res = await client.search(args)
        const lines = []
        if (res?.mindmaps?.length) {
          lines.push('## 导图命中')
          for (const m of res.mindmaps) {
            lines.push(`- [${m.workspaceName}] **${m.name}** (${m.nodeId || '根'}): ${m.snippet}`)
          }
        }
        if (res?.entries?.length) {
          lines.push('## 记录命中')
          for (const e of res.entries) {
            lines.push(`- [${e.workspaceName} / ${e.sessionTitle}] #${e.seq} \`${e.type}\`: ${e.snippet}`)
          }
        }
        if (res?.sessions?.length) {
          lines.push('## 会话命中')
          for (const s of res.sessions) {
            lines.push(`- [${s.workspaceName}] **${s.title}** (${s.status})`)
          }
        }
        return ok(lines.length ? lines.join('\n') : `未找到与「${args.q}」相关的记录。`)
      } catch (err) {
        return fail(err)
      }
    },
  )

  server.tool(
    'trailmind_suggest_prune',
    '只读体检导图结构：找出拥挤父节点（≥10 子节点）、第 5 层深叶节点和悬空草稿新枝，供人工修剪合并。绝不删除任何节点。',
    {
      workspaceId: z.number().int().positive().optional().describe('工作区 ID'),
      repoPath: z.string().optional().describe('当前项目仓库绝对路径'),
      mindmapId: z.number().int().positive().optional().describe('可选：指定导图 ID'),
    },
    async (args) => {
      try {
        const report = await client.suggestPrune(args)
        return ok(formatPruneMarkdown(report))
      } catch (err) {
        return fail(err)
      }
    },
  )

  server.prompt(
    'trailmind_handoff',
    '引导新会话开头读取思迹项目上下文并遵守自动记录纪律。',
    {
      repoPath: z.string().describe('当前项目仓库绝对路径'),
    },
    ({ repoPath }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `请先调用 trailmind_get_context（repoPath="${repoPath}"）了解当前项目的导图骨架、待确认新枝和最近决策/踩坑。`,
              '后续工作遵守 4 条记录纪律：',
              '1. 不记流水账，仅在拍板取舍（decision）、真踩坑与根因（pitfall）、阶段完成（progress，可带 commitHash="HEAD"）、遗留待办（todo）时记录；',
              '2. 按子任务自然长枝：1 个子节点 = 1 件独立的事（功能点/重构/大坑），每个节点尽量只放 1–2 条同主题记录；',
              '3. 开启新子任务或目标节点已有 ≥2 条记录时，优先调用 trailmind_sprout_node 长出子节点（可一步带入 initialSummary 与 commitHash="HEAD"），深度≤5层、单父≤12子；',
              '4. 禁止把单文件改动、小报错或鸡毛蒜皮小修单独建节点；回答用户时简洁说明查到的关键上下文即可。',
            ].join('\n'),
          },
        },
      ],
    }),
  )

  return server
}
