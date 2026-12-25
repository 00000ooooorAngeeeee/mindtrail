// 轻量 SSE 实时变更订阅：在 jsdom / 不支持 EventSource 的环境下安全降级为空清理函数。
export interface LiveEvent {
  kind: 'mindmap' | 'session' | 'links' | 'workspace'
  workspaceId?: number | null
  mindmapId?: number | null
  sessionId?: number | null
  updatedAt?: string | null
}

export function subscribeLiveEvents(onEvent: (event: LiveEvent) => void): () => void {
  if (typeof EventSource === 'undefined') {
    return () => {}
  }
  const source = new EventSource('/api/v1/events')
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
