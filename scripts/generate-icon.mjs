// 生成方案 A 品牌图标：低饱和橄榄绿圆角底 + 居中 2×2 暖白圆角方格（对齐 topbar.css 的 .logo）。
// 纯 Node 内建 zlib 实现（零第三方依赖），4×4 超采样解析圆角矩形 SDF，输出：
//   - branding/icon.ico（16–128 帧为 32 位 BGRA DIB + AND 掩码，256 帧为 PNG，兼容 Windows 任务栏/Shell/NSIS）
//   - branding/icon-256.png（256×256 预览图）
// 用法：node scripts/generate-icon.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BRANDING = path.join(ROOT, 'branding')
const SIZES = [16, 24, 32, 48, 64, 128, 256]

// —— CRC32 & PNG 编码（纯 Node）——
const CRC_TABLE = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let c = i
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
  CRC_TABLE[i] = c >>> 0
}

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0 // filter: none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  const idat = zlib.deflateSync(raw, { level: 9 })
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))])
}

function encodeBmpForIco(size, rgba) {
  const header = Buffer.alloc(40)
  const xorSize = size * size * 4
  const andRowBytes = Math.ceil(size / 32) * 4
  const andSize = andRowBytes * size

  // BITMAPINFOHEADER：ICO 内 biHeight = 2 * size（XOR 彩色位图 + AND 掩码）
  header.writeUInt32LE(40, 0)
  header.writeInt32LE(size, 4)
  header.writeInt32LE(size * 2, 8)
  header.writeUInt16LE(1, 12) // biPlanes
  header.writeUInt16LE(32, 14) // biBitCount
  header.writeUInt32LE(0, 16) // biCompression = BI_RGB
  header.writeUInt32LE(xorSize + andSize, 20)

  const xorData = Buffer.alloc(xorSize)
  const andData = Buffer.alloc(andSize)
  for (let y = 0; y < size; y++) {
    const dstY = size - 1 - y // BMP 自底向上
    for (let x = 0; x < size; x++) {
      const s = (y * size + x) * 4
      const d = (dstY * size + x) * 4
      xorData[d] = rgba[s + 2] // B
      xorData[d + 1] = rgba[s + 1] // G
      xorData[d + 2] = rgba[s] // R
      xorData[d + 3] = rgba[s + 3] // A
      if (rgba[s + 3] === 0) {
        const byteIdx = dstY * andRowBytes + (x >> 3)
        andData[byteIdx] |= 0x80 >> (x & 7)
      }
    }
  }
  return Buffer.concat([header, xorData, andData])
}

function buildIcoFromEntries(entries) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // type = icon
  header.writeUInt16LE(entries.length, 4)

  const dir = Buffer.alloc(16 * entries.length)
  let offset = 6 + dir.length
  entries.forEach(({ size, data }, idx) => {
    const o = idx * 16
    dir.writeUInt8(size >= 256 ? 0 : size, o)
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1)
    dir.writeUInt8(0, o + 2)
    dir.writeUInt8(0, o + 3)
    dir.writeUInt16LE(1, o + 4) // color planes
    dir.writeUInt16LE(32, o + 6) // bpp
    dir.writeUInt32LE(data.length, o + 8)
    dir.writeUInt32LE(offset, o + 12)
    offset += data.length
  })
  return Buffer.concat([header, dir, ...entries.map((e) => e.data)])
}

// —— 矢量 SDF 渲染（归一化坐标 [0, 1]）——
function sdRoundedRect(px, py, cx, cy, hx, hy, r) {
  const qx = Math.abs(px - cx) - hx + r
  const qy = Math.abs(py - cy) - hy + r
  const ox = Math.max(qx, 0)
  const oy = Math.max(qy, 0)
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function samplePixel(u, v, pxSize) {
  // 外层圆角底板（略留 5.5% 透明边距，视觉大小与系统标准图标一致）
  const baseHalf = 0.445
  const baseR = 0.21
  const dBase = sdRoundedRect(u, v, 0.5, 0.5, baseHalf, baseHalf, baseR)
  if (dBase > pxSize) return [0, 0, 0, 0]

  const baseCov = clamp01(0.5 - dBase / pxSize)
  // 橄榄绿柔和斜向渐变 #76845e → #63704d
  const gradT = clamp01((u * 0.45 + v * 0.55 - 0.1) / 0.8)
  let r = lerp(0x76, 0x63, gradT)
  let g = lerp(0x84, 0x70, gradT)
  let b = lerp(0x5e, 0x4d, gradT)

  // 微妙顶部内高光边框（提升大图标质感，16px 下自然淡出不浑浊）
  const innerStroke = Math.exp(-Math.pow((dBase + pxSize * 0.85) / (pxSize * 0.9), 2))
  const topFade = clamp01(1.15 - v * 1.45)
  const hiAlpha = 0.18 * innerStroke * topFade
  r = lerp(r, 255, hiAlpha)
  g = lerp(g, 255, hiAlpha)
  b = lerp(b, 255, hiAlpha)

  // 居中 2×2 四枚暖白圆角方格（对齐品牌 .logo，小尺寸清晰锐利）
  const tileSize = 0.21
  const gap = 0.095
  const tileHalf = tileSize / 2
  const tileR = 0.052
  const offset = (tileSize + gap) / 2
  const centers = [
    [0.5 - offset, 0.5 - offset],
    [0.5 + offset, 0.5 - offset],
    [0.5 - offset, 0.5 + offset],
    [0.5 + offset, 0.5 + offset],
  ]

  let dTile = Infinity
  for (const [cx, cy] of centers) {
    const d = sdRoundedRect(u, v, cx, cy, tileHalf, tileHalf, tileR)
    if (d < dTile) dTile = d
  }
  const tileCov = clamp01(0.5 - dTile / pxSize)
  if (tileCov > 0) {
    r = lerp(r, 0xfa, tileCov)
    g = lerp(g, 0xf8, tileCov)
    b = lerp(b, 0xf3, tileCov)
  }

  return [r, g, b, baseCov]
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4)
  const ss = 4 // 4×4 超采样
  const pxSize = 1 / size
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0
      let accG = 0
      let accB = 0
      let accA = 0
      for (let sy = 0; sy < ss; sy++) {
        const v = (y + (sy + 0.5) / ss) / size
        for (let sx = 0; sx < ss; sx++) {
          const u = (x + (sx + 0.5) / ss) / size
          const [r, g, b, a] = samplePixel(u, v, pxSize * 0.85)
          accR += r * a
          accG += g * a
          accB += b * a
          accA += a
        }
      }
      const n = ss * ss
      const alpha = accA / n
      const idx = (y * size + x) * 4
      if (alpha > 0) {
        rgba[idx] = Math.round(accR / accA)
        rgba[idx + 1] = Math.round(accG / accA)
        rgba[idx + 2] = Math.round(accB / accA)
        rgba[idx + 3] = Math.round(alpha * 255)
      }
    }
  }
  return rgba
}

mkdirSync(BRANDING, { recursive: true })
const rendered = SIZES.map((size) => ({ size, rgba: renderIconRgba(size) }))
const entries = rendered.map(({ size, rgba }) => ({
  size,
  data: size >= 256 ? encodePng(size, size, rgba) : encodeBmpForIco(size, rgba),
}))
const png256 = entries[entries.length - 1].data
const icoPath = path.join(BRANDING, 'icon.ico')
const png256Path = path.join(BRANDING, 'icon-256.png')
writeFileSync(icoPath, buildIcoFromEntries(entries))
writeFileSync(png256Path, png256)

console.log(`[generate-icon] 已生成 ${path.relative(ROOT, icoPath)}（${SIZES.join('/')}，16–128 DIB + 256 PNG，${entries.reduce((s, e) => s + e.data.length, 0)} bytes 载荷）`)
console.log(`[generate-icon] 已生成 ${path.relative(ROOT, png256Path)}（预览图）`)
