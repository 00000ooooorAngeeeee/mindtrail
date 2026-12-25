// 思迹 TrailMind 本地 REST 客户端封装（无 console.log，避免污染 Stdio MCP 协议流）。
const DEFAULT_BASE_URL = 'http://127.0.0.1:17860/api/v1'
const TIMEOUT_MS = 10_000

export function createTrailmindClient({
  baseUrl = process.env.TRAILMIND_API_URL || DEFAULT_BASE_URL,
  fetchImpl = globalThis.fetch,
} = {}) {
  const root = baseUrl.replace(/\/+$/, '')

  async function request(path, options = {}) {
    const url = `${root}${path}`
    let res
    try {
      res = await fetchImpl(url, {
        ...options,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      throw new Error(
        `无法连接到思迹本地后端（${root}）。请确认思迹桌面端或 npm run dev 正在运行。原始错误：${msg}`,
      )
    }

    let payload = null
    try {
      payload = await res.json()
    } catch {
      if (!res.ok) {
        throw new Error(`思迹接口返回异常状态 ${res.status}（${path}）`)
      }
      throw new Error(`思迹接口响应不是合法 JSON（${path}）`)
    }

    if (!res.ok || (payload && typeof payload.code === 'number' && payload.code !== 0)) {
      const reason = payload?.message || `HTTP ${res.status}`
      throw new Error(`思迹接口拒绝请求：${reason}`)
    }
    return payload?.data
  }

  function qs(params) {
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        sp.set(k, String(v))
      }
    }
    const str = sp.toString()
    return str ? `?${str}` : ''
  }

  return {
    listWorkspaces: () => request('/workspaces'),
    getContext: ({ workspaceId, repoPath, mindmapId, entryLimit } = {}) =>
      request(`/agent/context${qs({ workspaceId, repoPath, mindmapId, entryLimit })}`),
    logMilestone: (body) =>
      request('/agent/milestone', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    sproutNode: (mindmapId, body) =>
      request(`/mindmaps/${mindmapId}/nodes/sprout`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    search: ({ q, type = 'all', workspaceId } = {}) =>
      request(`/search${qs({ q, type, workspaceId })}`),
    suggestPrune: ({ workspaceId, repoPath, mindmapId } = {}) =>
      request(`/agent/prune${qs({ workspaceId, repoPath, mindmapId })}`),
  }
}
