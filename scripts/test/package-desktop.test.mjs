// 桌面端打包脚本关键逻辑单测（node:test，无第三方依赖）。
// C 档位：已移除便携 MySQL 下载/缓存/组装，release 仅含壳 exe + 后端 app-image。
import { test } from 'node:test'
import assert from 'node:assert'
import path from 'node:path'
import {
  SHELL_APP_NAME,
  resolveShellIcon,
  resolveShellAppIconPng,
  resolveShellBuildDir,
  resolveShellExe,
  resolveBackendAppImage,
  resolveMcpDir,
  shouldCopyMcpEntry,
  resolveReleaseDir,
  buildReleaseLayout,
} from '../package-desktop.mjs'

test('resolveShellIcon / resolveShellAppIconPng：branding→desktop/wails/build 约定路径', () => {
  assert.strictEqual(resolveShellIcon('D:\\t'), path.join('D:\\t', 'desktop', 'wails', 'build', 'windows', 'icon.ico'))
  assert.strictEqual(resolveShellAppIconPng('D:\\t'), path.join('D:\\t', 'desktop', 'wails', 'build', 'appicon.png'))
})

test('resolveShellExe：wails build/bin/<app>.exe', () => {
  assert.strictEqual(resolveShellExe(resolveShellBuildDir('D:\\t')), path.join('D:\\t', 'desktop', 'wails', 'build', 'bin', `${SHELL_APP_NAME}.exe`))
})

test('resolveBackendAppImage / resolveMcpDir / resolveReleaseDir', () => {
  assert.strictEqual(SHELL_APP_NAME, 'TrailMind')
  assert.strictEqual(resolveBackendAppImage('D:\\t'), path.join('D:\\t', 'backend', 'target', 'trailmind-backend'))
  assert.strictEqual(resolveMcpDir('D:\\t'), path.join('D:\\t', 'mcp'))
  assert.strictEqual(resolveReleaseDir('D:\\t'), path.join('D:\\t', 'release'))
})

test('shouldCopyMcpEntry：排除 test 目录与临时文件，保留运行文件与 node_modules', () => {
  assert.strictEqual(shouldCopyMcpEntry('D:\\t\\mcp\\index.mjs'), true)
  assert.strictEqual(shouldCopyMcpEntry('D:\\t\\mcp\\lib\\server.mjs'), true)
  assert.strictEqual(shouldCopyMcpEntry('D:\\t\\mcp\\node_modules\\zod\\index.js'), true)
  assert.strictEqual(shouldCopyMcpEntry('D:\\t\\mcp\\test'), false)
  assert.strictEqual(shouldCopyMcpEntry('D:\\t\\mcp\\test\\server.test.mjs'), false)
  assert.strictEqual(shouldCopyMcpEntry('D:\\t\\mcp\\debug.log'), false)
})

test('buildReleaseLayout：壳 exe + 后端 app-image + mcp 平铺到 release/（无便携 MySQL）', () => {
  const layout = buildReleaseLayout({ shellExe: 'D:\\shell.exe', backendAppImage: 'D:\\backend', mcpDir: 'D:\\mcp' })
  assert.deepStrictEqual(layout, [
    { from: 'D:\\shell.exe', to: 'TrailMind.exe', isDir: false },
    { from: 'D:\\backend', to: 'trailmind-backend', isDir: true },
    { from: 'D:\\mcp', to: 'mcp', isDir: true, filter: shouldCopyMcpEntry },
  ])
})
