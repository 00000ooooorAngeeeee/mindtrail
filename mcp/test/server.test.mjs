// 使用 SDK InMemoryTransport 做端到端 MCP 集成测试（6 个工具 + 闸门拦截 + 断连降级 + handoff prompt）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createTrailmindMcpServer } from '../lib/server.mjs'

function createMockClient(overrides = {}) {
  return {
    listWorkspaces: async () => [
      { id: 1, name: '思迹', repoPath: 'E:/mindtrail', mindmapCount: 1, sessionCount: 2 },
    ],
    getContext: async () => ({
      workspaceId: 1,
      workspaceName: '思迹',
      repoPath: 'E:/mindtrail',
      mindmapId: 10,
      mindmapName: '主图',
      draftCount: 1,
      outline: [
        { id: 'n1', parentId: null, text: '思迹', note: '根', depth: 1, childCount: 1, linkCount: 0, draft: false, committed: false },
        { id: 'n2', parentId: 'n1', text: '自动记录', note: 'MCP', depth: 2, childCount: 0, linkCount: 2, draft: true, committed: true },
      ],
      activeSessionId: 5,
      activeSessionTitle: 'AI 协作记录',
      recentEntries: [
        { id: 9, seq: 1, type: 'decision', contentMd: '**启用单一画布**', commits: ['abcdef1234567890abcdef1234567890abcdef12'] },
      ],
    }),
    logMilestone: async (body) => ({
      workspaceId: 1,
      sessionId: 5,
      entryId: 99,
      seq: 2,
      type: body.kind === 'pitfall' ? 'error' : 'decision',
      mindmapId: 10,
      nodeId: body.nodeId || null,
      noteUpdated: Boolean(body.updateNodeNote),
      nodeLinkCount: body.nodeId ? 3 : 0,
      nodeCommitUpdated: Boolean(body.commitHash || body.commitMessage),
      commitBound: body.commitHash === 'HEAD',
      commitNote: null,
    }),
    sproutNode: async (_mindmapId, body) => ({
      mindmapId: 10,
      nodeId: 'n3',
      title: body.title,
      depth: 3,
      siblingCount: 1,
      draft: true,
      committed: Boolean(body.commitHash || body.commitMessage),
      entryId: body.initialSummary ? 101 : null,
      entrySeq: body.initialSummary ? 5 : null,
    }),
    search: async () => ({
      mindmaps: [{ workspaceName: '思迹', name: '主图', nodeId: 'n2', snippet: '自动记录' }],
      entries: [{ workspaceName: '思迹', sessionTitle: '会话', seq: 1, type: 'error', snippet: '报错根因' }],
      sessions: [{ workspaceName: '思迹', title: 'AI 协作记录', status: 'active' }],
    }),
    suggestPrune: async () => ({
      totalNodes: 8,
      draftCount: 2,
      crowdedParents: [{ id: 'n1', text: '根', depth: 1, childCount: 6, linkCount: 0 }],
      deepLeaves: [],
      emptyDrafts: [{ id: 'n9', text: '空草稿', depth: 3, childCount: 0, linkCount: 0 }],
    }),
    ...overrides,
  }
}

async function connectPair(clientMock, maxSproutsPerSession = 2) {
  const server = createTrailmindMcpServer({ client: clientMock, maxSproutsPerSession })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const mcpClient = new Client({ name: 'test-client', version: '1.0.0' })
  await mcpClient.connect(clientTransport)
  return { mcpClient, server }
}

test('MCP 暴露 6 个核心工具与 trailmind_handoff prompt', async () => {
  const { mcpClient, server } = await connectPair(createMockClient())
  try {
    const tools = await mcpClient.listTools()
    const names = tools.tools.map((t) => t.name).sort()
    assert.deepEqual(names, [
      'trailmind_get_context',
      'trailmind_list_workspaces',
      'trailmind_log_milestone',
      'trailmind_search',
      'trailmind_sprout_node',
      'trailmind_suggest_prune',
    ])

    const prompt = await mcpClient.getPrompt({
      name: 'trailmind_handoff',
      arguments: { repoPath: 'E:/mindtrail' },
    })
    assert.match(prompt.messages[0].content.text, /trailmind_get_context/)
  } finally {
    await mcpClient.close()
    await server.close()
  }
})

test('各工具正常返回结构化 Markdown 摘要', async () => {
  const { mcpClient, server } = await connectPair(createMockClient())
  try {
    const ws = await mcpClient.callTool({ name: 'trailmind_list_workspaces', arguments: {} })
    assert.match(ws.content[0].text, /思迹/)

    const ctx = await mcpClient.callTool({ name: 'trailmind_get_context', arguments: { repoPath: 'E:/mindtrail' } })
    assert.match(ctx.content[0].text, /AI新枝/)
    assert.match(ctx.content[0].text, /已提交/)
    assert.match(ctx.content[0].text, /启用单一画布/)

    const log = await mcpClient.callTool({
      name: 'trailmind_log_milestone',
      arguments: {
        repoPath: 'E:/mindtrail',
        kind: 'pitfall',
        summary: '修复 SSE 超时',
        nodeId: 'n2',
        updateNodeNote: '已接通实时同步',
        commitHash: 'HEAD',
      },
    })
    assert.equal(log.isError, undefined)
    assert.match(log.content[0].text, /已挂接节点 n2 并刷新摘句/)
    assert.match(log.content[0].text, /已标记节点已提交/)
    assert.match(log.content[0].text, /已有 3 条记录/)

    const sprout = await mcpClient.callTool({
      name: 'trailmind_sprout_node',
      arguments: {
        mindmapId: 10,
        parentId: 'n1',
        title: '系统托盘',
        initialKind: 'progress',
        initialSummary: '新增托盘常驻',
        commitHash: 'HEAD',
      },
    })
    assert.equal(sprout.isError, undefined)
    assert.match(sprout.content[0].text, /已标记已提交/)
    assert.match(sprout.content[0].text, /首条记录 #5/)

    const search = await mcpClient.callTool({ name: 'trailmind_search', arguments: { q: '自动' } })
    assert.match(search.content[0].text, /导图命中/)
    assert.match(search.content[0].text, /记录命中/)

    const prune = await mcpClient.callTool({ name: 'trailmind_suggest_prune', arguments: { repoPath: 'E:/mindtrail' } })
    assert.match(prune.content[0].text, /拥挤父节点（1）/)
    assert.match(prune.content[0].text, /悬空草稿新枝（1）/)
  } finally {
    await mcpClient.close()
    await server.close()
  }
})

test('trailmind_sprout_node 单会话频率闸门拦截第 3 次调用', async () => {
  const { mcpClient, server } = await connectPair(createMockClient(), 2)
  try {
    const r1 = await mcpClient.callTool({
      name: 'trailmind_sprout_node',
      arguments: { mindmapId: 10, parentId: 'n2', title: '新枝一' },
    })
    const r2 = await mcpClient.callTool({
      name: 'trailmind_sprout_node',
      arguments: { mindmapId: 10, parentId: 'n2', title: '新枝二' },
    })
    const r3 = await mcpClient.callTool({
      name: 'trailmind_sprout_node',
      arguments: { mindmapId: 10, parentId: 'n2', title: '新枝三' },
    })
    assert.equal(r1.isError, undefined)
    assert.equal(r2.isError, undefined)
    assert.equal(r3.isError, true)
    assert.match(r3.content[0].text, /上限/)
  } finally {
    await mcpClient.close()
    await server.close()
  }
})

test('后端断连时优雅返回 isError:true 和可操作中文提示', async () => {
  const broken = createMockClient({
    listWorkspaces: async () => {
      throw new Error('无法连接到思迹本地后端（http://127.0.0.1:17860/api/v1）')
    },
  })
  const { mcpClient, server } = await connectPair(broken)
  try {
    const res = await mcpClient.callTool({ name: 'trailmind_list_workspaces', arguments: {} })
    assert.equal(res.isError, true)
    assert.match(res.content[0].text, /无法连接到思迹本地后端/)
  } finally {
    await mcpClient.close()
    await server.close()
  }
})
