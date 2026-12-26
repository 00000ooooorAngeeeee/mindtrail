// 轻量 SSE 实时变更订阅：在 jsdom / 不支持 EventSource 的环境下安全降级为空清理函数。
// Wails 桌面壳（wails.localhost）的 AssetServer 会缓冲 HTTP 响应体，导致长连接 SSE 永远无法推送，
// 因此在 wails.localhost 下直连本机回环后端 127.0.0.1:17860/api/v1/events。
export interface LiveEvent {
  kind: 'mindmap' | 'session' | 'links' | 'workspace'
  workspaceId?: number | null
  mindmapId?: number | null
  sessionId?: number | null
  updatedAt?: string | null
}

const DIRECT_BACKEND_EVENTS_URL = 'http://127.0.0.1:17860/api/v1/events'

export function resolveEventsUrl(loc?: { hostname?: string } | null): string {
  if (loc?.hostname === 'wails.localhost') {
    return DIRECT_BACKEND_EVENTS_URL
  }
  return '/api/v1/events'
}

export function subscribeLiveEvents(onEvent: (event: LiveEvent) => void): () => void {
  if (typeof EventSource === 'undefined') {
    return () => {}
  }
  const source = new EventSource(resolveEventsUrl(typeof window !== 'undefined' ? window.location : null))
  const handleChange = (e: MessageEvent<string>) => {
    try {
      const parsed = JSON.parse(e.data) as LiveEvent
      if (parsed && typeof parsed.kind === 'string') {
        onEvent(parsed)
      }
    } catch {
      /* 忽略畸形事件帧 */
    }
  }
  source.addEventListener('change', handleChange as EventListener)
  return () => {
    source.removeEventListener('change', handleChange as EventListener)
    source.close()
  }
}
