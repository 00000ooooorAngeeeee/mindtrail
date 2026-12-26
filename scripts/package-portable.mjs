// 便携绿色包打包脚本（Windows x64）：把 release/ 自包含运行文件（TrailMind.exe + trailmind-backend/ + mcp/）
// 打包为 TrailMind-<version>-windows-x64-portable.zip，并输出 SHA256 校验值。
// 用法：node scripts/package-portable.mjs  （或 npm run package:portable）
// 前置：已执行 npm run package 产出完整 release/。
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { missingReleaseEntries, readVersion } from './package-installer.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** 便携包纳入的顶层条目（不带 .nsi / .zip / Setup.exe）。 */
export const PORTABLE_ENTRIES = ['TrailMind.exe', 'trailmind-backend', 'mcp']

/** 生成便携包文件名：TrailMind-<version>-windows-x64-portable.zip。 */
export function portableZipName(version) {
  return `TrailMind-${version}-windows-x64-portable.zip`
}

/** 便携包输出路径：release/TrailMind-<version>-windows-x64-portable.zip。 */
export function resolvePortableZipPath(root, version) {
  return path.join(root, 'release', portableZipName(version))
}

function sha256File(filePath) {
  const hash = createHash('sha256')
  hash.update(readFileSync(filePath))
  return hash.digest('hex')
}

function main() {
  const version = readVersion(ROOT)
  const releaseDir = path.join(ROOT, 'release')
  const missing = missingReleaseEntries(releaseDir)
  if (missing.length > 0) {
    console.error('[portable] release 产物不完整，缺少：')
    for (const m of missing) console.error(`           ${m}`)
    console.error('           请先执行 npm run package（完整自包含打包）')
    process.exit(1)
  }

  const outZip = resolvePortableZipPath(ROOT, version)
  const stageRoot = path.join(os.tmpdir(), `trailmind-portable-${Date.now()}`)
  const stageApp = path.join(stageRoot, 'TrailMind')

  try {
    mkdirSync(stageApp, { recursive: true })
    for (const entry of PORTABLE_ENTRIES) {
      const src = path.join(releaseDir, entry)
      const dst = path.join(stageApp, entry)
      if (!existsSync(src)) {
        console.error(`[portable] 缺少必要条目：${src}`)
        process.exit(1)
      }
      if (statSync(src).isDirectory()) cpSync(src, dst, { recursive: true })
      else copyFileSync(src, dst)
      console.log(`[portable] 暂存 ${entry}`)
    }

    if (existsSync(outZip)) rmSync(outZip, { force: true })
    const psCmd = `Compress-Archive -Path '${stageApp.replace(/'/g, "''")}' -DestinationPath '${outZip.replace(/'/g, "''")}' -CompressionLevel Optimal -Force`
    console.log(`[portable] 压缩为 ${path.relative(ROOT, outZip)} …`)
    const r = spawnSync('pwsh', ['-NoProfile', '-Command', psCmd], { stdio: 'inherit', windowsHide: true })
    if (r.error || r.status !== 0) {
      const fallback = spawnSync('powershell', ['-NoProfile', '-Command', psCmd], { stdio: 'inherit', windowsHide: true })
      if (fallback.status !== 0) {
        console.error(`[portable] 压缩失败（exit=${fallback.status}）`)
        process.exit(fallback.status ?? 1)
      }
    }
    if (!existsSync(outZip)) {
      console.error(`[portable] 未生成预期产物：${outZip}`)
      process.exit(1)
    }
    const sizeMb = (statSync(outZip).size / (1024 * 1024)).toFixed(2)
    const digest = sha256File(outZip)
    console.log(`\n[portable] 完成：${outZip}（${sizeMb} MB）`)
    console.log(`[portable] SHA256: ${digest}`)
  } finally {
    if (existsSync(stageRoot)) rmSync(stageRoot, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
