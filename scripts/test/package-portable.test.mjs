// 便携绿色包脚本纯函数单测（node:test）。
import { test } from 'node:test'
import assert from 'node:assert'
import path from 'node:path'
import { PORTABLE_ENTRIES, portableZipName, resolvePortableZipPath } from '../package-portable.mjs'

test('portableZipName / resolvePortableZipPath', () => {
  assert.strictEqual(portableZipName('0.9.0'), 'TrailMind-0.9.0-windows-x64-portable.zip')
  assert.strictEqual(
    resolvePortableZipPath('D:\\t', '0.9.0'),
    path.join('D:\\t', 'release', 'TrailMind-0.9.0-windows-x64-portable.zip'),
  )
})

test('PORTABLE_ENTRIES：包含 TrailMind.exe、trailmind-backend 与 mcp', () => {
  assert.deepStrictEqual(PORTABLE_ENTRIES, ['TrailMind.exe', 'trailmind-backend', 'mcp'])
})
