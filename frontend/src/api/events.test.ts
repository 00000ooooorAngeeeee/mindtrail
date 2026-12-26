import { describe, expect, it } from 'vitest'
import { resolveEventsUrl } from './events'

describe('resolveEventsUrl', () => {
  it('Wails 桌面壳 wails.localhost 直连本机回环 SSE 流绕过缓冲反代', () => {
    expect(resolveEventsUrl({ hostname: 'wails.localhost' })).toBe('http://127.0.0.1:17860/api/v1/events')
  })

  it('开发态与浏览器同源路径保持相对地址', () => {
    expect(resolveEventsUrl({ hostname: 'localhost' })).toBe('/api/v1/events')
    expect(resolveEventsUrl({ hostname: '127.0.0.1' })).toBe('/api/v1/events')
    expect(resolveEventsUrl(null)).toBe('/api/v1/events')
    expect(resolveEventsUrl(undefined)).toBe('/api/v1/events')
  })
})
