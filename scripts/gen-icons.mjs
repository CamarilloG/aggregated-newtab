// 生成占位图标（无第三方依赖，使用 Node 内置 zlib 编码 PNG）。
// 设计：深色圆角方块底 + 青/靛渐变光环 + 中心高亮点，呼应「聚合 / 入口」主题。
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const outDir = resolve(__dirname, '../public/icons')
mkdirSync(outDir, { recursive: true })

const crcTable = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crc])
}

function encodePng(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type RGBA
  const stride = size * 4
  const raw = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0 // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride)
  }
  const idat = deflateSync(raw, { level: 9 })
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function render(size) {
  const buf = Buffer.alloc(size * size * 4)
  const cx = (size - 1) / 2
  const cy = (size - 1) / 2
  const R = size * 0.4
  const ringW = Math.max(1.2, size * 0.09)
  const dotR = size * 0.14
  const corner = size * 0.24
  const bg = [11, 16, 32]
  const accent = [56, 189, 248] // #38BDF8
  const accent2 = [129, 140, 248] // #818CF8

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const rx = Math.min(x, size - 1 - x)
      const ry = Math.min(y, size - 1 - y)
      if (rx < corner && ry < corner) {
        const dx = corner - rx
        const dy = corner - ry
        if (dx * dx + dy * dy > corner * corner) {
          buf[i + 3] = 0
          continue
        }
      }
      let r = bg[0]
      let g = bg[1]
      let b = bg[2]
      const d = Math.hypot(x - cx, y - cy)
      if (Math.abs(d - R) < ringW / 2) {
        const t = y / size
        r = accent[0] * (1 - t) + accent2[0] * t
        g = accent[1] * (1 - t) + accent2[1] * t
        b = accent[2] * (1 - t) + accent2[2] * t
      }
      if (d < dotR) {
        r = accent[0]
        g = accent[1]
        b = accent[2]
      }
      buf[i] = r
      buf[i + 1] = g
      buf[i + 2] = b
      buf[i + 3] = 255
    }
  }
  return buf
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(resolve(outDir, `icon-${size}.png`), encodePng(size, render(size)))
}
console.log('[gen-icons] 已生成 16/32/48/128 占位图标 ->', outDir)
