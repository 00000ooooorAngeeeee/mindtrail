// 开发态壳直连启动器纯函数单测（node:test）。
import { test } from 'node:test'
import assert from 'node:assert'
import {
  DEV_BACKEND_HEALTH_URL,
  DEV_FRONTEND_URL,
  buildDevShellEnv,
  needsShellBuild,
  waitForHttpReady,
} from '../dev-shell.mjs'

test('默认开发地址常量指向本机回环', () => {
  assert.strictEqual(DEV_FRONTEND_URL, 'http://127.0.0.1:5173')
  assert.strictEqual(DEV_BACKEND_HEALTH_URL, 'http://127.0.0.1:17860/api/v1/health')
})

test('needsShellBuild：exe 缺失或源码较新返回 true，exe 最新返回 false', () => {
  assert.strictEqual(
    needsShellBuild('TrailMind.exe', ['main.go'], () => {
      throw new Error('ENOENT')
    }),
    true,
  )

  const olderExeStats = { 'TrailMind.exe': { mtimeMs: 100 }, 'main.go': { mtimeMs: 200 }, 'app.go': { mtimeMs: 50 } }
  assert.strictEqual(needsShellBuild('TrailMind.exe', ['app.go', 'main.go'], (p) => olderExeStats[p]), true)

  const newerExeStats = { 'TrailMind.exe': { mtimeMs: 300 }, 'main.go': { mtimeMs: 200 }, 'wails.json': { mtimeMs: 300 } }
  assert.strictEqual(needsShellBuild('TrailMind.exe', ['main.go', 'wails.json', 'missing.go'], (p) => {
    if (!(p in newerExeStats)) throw new Error('ENOENT')
    return newerExeStats[p]
  }), false)
})

test('buildDevShellEnv：保留原环境变量并注入 TRAILMIND_DEV_URL', () => {
  const base = { PATH: 'C:\\Windows', FOO: 'bar' }
  const env = buildDevShellEnv(base, 'http://127.0.0.1:5173')
  assert.strictEqual(env.PATH, 'C:\\Windows')
  assert.strictEqual(env.FOO, 'bar')
  assert.strictEqual(env.TRAILMIND_DEV_URL, 'http://127.0.0.1:5173')
  assert.strictEqual('TRAILMIND_DEV_URL' in base, false)
})

test('waitForHttpReady：重试后返回成功，持续失败或 5xx 超时抛错', async () => {
  let attempts = 0
  const ok = await waitForHttpReady('http://127.0.0.1:5173', {
    timeoutMs: 500,
    intervalMs: 10,
    fetchImpl: async () => {
      attempts++
      if (attempts < 3) throw new Error('ECONNREFUSED')
      return { status: 200 }
    },
  })
  assert.strictEqual(ok, true)
  assert.strictEqual(attempts, 3)

  await assert.rejects(
    waitForHttpReady('http://127.0.0.1:17860/api/v1/health', {
      timeoutMs: 60,
      intervalMs: 15,
      fetchImpl: async () => ({ status: 502 }),
    }),
    /等待服务就绪超时.*HTTP 502/,
  )
})
