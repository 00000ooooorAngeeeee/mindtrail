#!/usr/bin/env node
// 思迹 TrailMind Stdio MCP Server 入口（供 Antigravity / DeepSeek Harness / Workbuddy 拉起）。
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createTrailmindClient } from './lib/client.mjs'
import { createTrailmindMcpServer } from './lib/server.mjs'

const maxSprouts = Number(process.env.TRAILMIND_MAX_SPROUTS || 2)
const client = createTrailmindClient()
const server = createTrailmindMcpServer({
  client,
  maxSproutsPerSession: Number.isFinite(maxSprouts) && maxSprouts > 0 ? Math.floor(maxSprouts) : 2,
})

const transport = new StdioServerTransport()
await server.connect(transport)
console.error('[trailmind-mcp] ready via stdio')

const shutdown = async () => {
  await server.close().catch(() => {})
  process.exit(0)
}
process.on('SIGINT', () => void shutdown())
process.on('SIGTERM', () => void shutdown())
