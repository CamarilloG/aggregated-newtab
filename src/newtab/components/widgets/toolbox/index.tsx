import { useEffect, useRef, useState } from 'react'
import lamejs from 'lamejs'
import { zipSync } from 'fflate'
import type { WidgetRenderProps } from '../kit'
import './toolbox.css'

type ToolKind = 'image' | 'file' | 'compress' | 'media' | 'pdf'
interface HistoryItem { id: string; name: string; kind: string; at: number }
const HISTORY_KEY = 'toolbox:history'
const tools: Array<{ kind: ToolKind; icon: string; title: string; desc: string }> = [
  { kind: 'image', icon: '🖼️', title: '图片互转', desc: 'PNG / JPG / WEBP / AVIF' },
  { kind: 'file', icon: '📄', title: '文本工具', desc: 'JSON / YAML / XML / HTML' },
  { kind: 'compress', icon: '📦', title: '文件压缩', desc: '本地 GZIP 压缩' },
  { kind: 'media', icon: '🎵', title: '媒体转换', desc: 'MP4 / NPM → MP3' },
  { kind: 'pdf', icon: '📑', title: 'PDF 工具', desc: '合并 / 图片转 PDF' },
]

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function baseName(name: string) { return name.replace(/\.[^.]+$/, '') }

function uniqueZipName(entries: Record<string, Uint8Array>, name: string) {
  if (!entries[name]) return name
  const match = name.match(/^(.*?)(\.[^.]+)?$/)
  const stem = match?.[1] ?? name
  const extension = match?.[2] ?? ''
  let index = 2
  while (entries[`${stem} (${index})${extension}`]) index += 1
  return `${stem} (${index})${extension}`
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i += 1; continue }
    if (char === '"') { quoted = !quoted; continue }
    if (char === ',' && !quoted) { row.push(cell); cell = ''; continue }
    if ((char === '\n' || char === '\r') && !quoted) { if (char === '\r' && text[i + 1] === '\n') i += 1; row.push(cell); if (row.some((value) => value.length)) rows.push(row); row = []; cell = ''; continue }
    cell += char
  }
  row.push(cell); if (row.some((value) => value.length)) rows.push(row)
  return rows
}

function csvEscape(value: unknown) { const text = value == null ? '' : String(value); return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text }

function escapeHtml(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character)
}

function toHtmlDocument(text: string) {
  try {
    const parsed: unknown = JSON.parse(text)
    if (Array.isArray(parsed) && parsed.length && parsed.every((item) => item && typeof item === 'object' && !Array.isArray(item))) {
      const keys = Array.from(new Set(parsed.flatMap((item) => Object.keys(item as Record<string, unknown>))))
      const header = keys.map((key) => `<th>${escapeHtml(key)}</th>`).join('')
      const rows = parsed.map((item) => `<tr>${keys.map((key) => `<td>${escapeHtml((item as Record<string, unknown>)[key])}</td>`).join('')}</tr>`).join('')
      return `<!doctype html><meta charset="utf-8"><table><thead><tr>${header}</tr></thead><tbody>${rows}</tbody></table>`
    }
    return `<!doctype html><meta charset="utf-8"><pre>${escapeHtml(JSON.stringify(parsed, null, 2))}</pre>`
  } catch {
    return `<!doctype html><meta charset="utf-8"><pre>${escapeHtml(text)}</pre>`
  }
}

function bytesToBase64(bytes: Uint8Array) {
  let output = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    output += btoa(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)))
  }
  return output
}

function base64ToBytes(value: string) {
  const binary = atob(value.replace(/\s/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function detectBinaryType(bytes: Uint8Array) {
  const ascii = (start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length))
  if (ascii(0, 4) === '\x89PNG') return { extension: 'png', mime: 'image/png' }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { extension: 'jpg', mime: 'image/jpeg' }
  if (ascii(0, 4) === 'GIF8') return { extension: 'gif', mime: 'image/gif' }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return { extension: 'webp', mime: 'image/webp' }
  if (ascii(0, 4) === '%PDF') return { extension: 'pdf', mime: 'application/pdf' }
  if (ascii(0, 4) === 'PK\x03\x04') return { extension: 'zip', mime: 'application/zip' }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE') return { extension: 'wav', mime: 'audio/wav' }
  if (ascii(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return { extension: 'mp3', mime: 'audio/mpeg' }
  if (ascii(4, 4) === 'ftyp') return { extension: 'mp4', mime: 'video/mp4' }
  return { extension: 'bin', mime: 'application/octet-stream' }
}

async function retryTask<T>(task: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try { return await task() } catch (error) { lastError = error }
  }
  throw lastError
}

async function encodeMp3(file: File, startSec = 0, endSec?: number, bitrate = 128): Promise<Blob> {
  const context = new AudioContext()
  try {
    const decoded = await context.decodeAudioData(await file.arrayBuffer())
    const encoder = new lamejs.Mp3Encoder(1, decoded.sampleRate, bitrate)
    const start = Math.max(0, Math.floor(startSec * decoded.sampleRate))
    const end = Math.min(decoded.length, endSec && endSec > startSec ? Math.floor(endSec * decoded.sampleRate) : decoded.length)
    const samples = decoded.getChannelData(0).subarray(start, end)
    const chunkSize = 1152
    const chunks: ArrayBuffer[] = []
    for (let offset = 0; offset < samples.length; offset += chunkSize) {
      const end = Math.min(offset + chunkSize, samples.length)
      const pcm = new Int16Array(end - offset)
      for (let i = offset; i < end; i += 1) pcm[i - offset] = Math.max(-1, Math.min(1, samples[i])) * 0x7fff
      const encoded = encoder.encodeBuffer(pcm)
      if (encoded.length) chunks.push(new Uint8Array(encoded).buffer as ArrayBuffer)
    }
    const tail = encoder.flush()
    if (tail.length) chunks.push(new Uint8Array(tail).buffer as ArrayBuffer)
    return new Blob(chunks, { type: 'audio/mpeg' })
  } finally {
    await context.close()
  }
}

export function Tile({ expand }: WidgetRenderProps) {
  return <button className="tile tile-toolbox toolbox-tile" onClick={expand}><span className="toolbox-tile-icon">🧰</span><span><b>工具箱</b><small>格式转换 · 压缩</small></span><span className="toolbox-tile-arrow">→</span></button>
}

export function Panel() {
  const inputRef = useRef<HTMLInputElement>(null)
  const cancelRef = useRef(false)
  const [active, setActive] = useState<ToolKind>('image')
  const [files, setFiles] = useState<File[]>([])
  const [target, setTarget] = useState('png')
  const [quality, setQuality] = useState(0.92)
  const [imageWidth, setImageWidth] = useState('')
  const [imageHeight, setImageHeight] = useState('')
  const [mediaStart, setMediaStart] = useState('0')
  const [mediaEnd, setMediaEnd] = useState('')
  const [mediaBitrate, setMediaBitrate] = useState('128')
  const [progress, setProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState<HistoryItem[]>(() => {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]') as HistoryItem[] } catch { return [] }
  })
  const [message, setMessage] = useState('选择文件后即可在本地处理，文件不会上传。')

  useEffect(() => {
    if (inputRef.current) inputRef.current.multiple = true
  }, [active])

  const record = (name: string, kind: string) => {
    setHistory((previous) => {
      const next = [{ id: `${Date.now()}-${Math.random()}`, name, kind, at: Date.now() }, ...previous].slice(0, 8)
      try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)) } catch { /* 存储受限时不影响文件处理 */ }
      return next
    })
  }
  const clearHistory = () => { setHistory([]); try { localStorage.removeItem(HISTORY_KEY) } catch { /* ignore */ } }

  const choose = (kind: ToolKind) => {
    setActive(kind)
    setFiles([])
    setTarget(kind === 'image' ? 'png' : kind === 'pdf' ? 'merge' : 'json')
    setProgress(0)
    setMessage('选择文件后即可开始。')
    cancelRef.current = false
    inputRef.current?.click()
  }
  const onFiles = async (next?: FileList | File[]) => {
    const selected = next ? Array.from(next) : []
    if (!selected.length) return
    setFiles(selected)
    setProgress(0)
    setMessage(`已选择 ${selected.length} 个文件，共 ${(selected.reduce((sum, item) => sum + item.size, 0) / 1024 / 1024).toFixed(2)} MB`)
    if (active === 'pdf' && target !== 'images' && selected[0]) {
      try {
        const { PDFDocument } = await import('pdf-lib')
        const document = await PDFDocument.load(await selected[0].arrayBuffer())
        setMessage(`已选择 ${selected.length} 个文件；${selected[0].name} 共 ${document.getPageCount()} 页。`)
      } catch {
        setMessage('PDF 预检失败，文件可能损坏或受密码保护。')
      }
    }
  }
  const convertImage = async () => {
    if (!files.length) return
    const mime = target === 'jpg' ? 'image/jpeg' : `image/${target}`
    const failed: string[] = []
    for (const file of files) {
      if (cancelRef.current) { setMessage('已取消批处理。'); return }
      try {
        await retryTask(async () => {
          const img = new Image(); img.src = URL.createObjectURL(file)
          try {
            await img.decode()
            const requestedWidth = Number(imageWidth); const requestedHeight = Number(imageHeight)
            const width = requestedWidth > 0 ? requestedWidth : requestedHeight > 0 ? Math.round(img.naturalWidth * requestedHeight / img.naturalHeight) : img.naturalWidth
            const height = requestedHeight > 0 ? requestedHeight : requestedWidth > 0 ? Math.round(img.naturalHeight * requestedWidth / img.naturalWidth) : img.naturalHeight
            const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height
            canvas.getContext('2d')?.drawImage(img, 0, 0, width, height)
            await new Promise<void>((resolve, reject) => canvas.toBlob((blob) => { if (blob) { const name = `${baseName(file.name)}.${target}`; download(blob, name); record(name, '图片转换'); resolve() } else reject(new Error('canvas export failed')) }, mime, quality))
          } finally { URL.revokeObjectURL(img.src) }
        })
      } catch { failed.push(file.name) }
      setProgress(Math.round(((files.indexOf(file) + 1) / files.length) * 100))
    }
    if (failed.length) setFiles(files.filter((file) => failed.includes(file.name)))
    setMessage(failed.length ? `已完成 ${files.length - failed.length} 张图片转换，${failed.length} 个文件失败。再次点击“开始转换”可重试失败项。` : `已完成 ${files.length} 张图片转换。`)
  }
  const convertText = async () => {
    if (!files.length) return
    const failed: string[] = []
    for (const file of files) {
      if (cancelRef.current) { setMessage('已取消批处理。'); return }
      const text = target === 'base64' ? '' : await file.text(); let output = text
      if (target === 'json') {
        try { output = JSON.stringify(JSON.parse(text), null, 2) }
        catch {
          try {
            if (!/^\s*</.test(text)) throw new Error('not xml')
            const { XMLParser } = await import('fast-xml-parser')
            output = JSON.stringify(new XMLParser({ ignoreAttributes: false }).parse(text), null, 2)
          } catch {
            try {
            const { load } = await import('js-yaml')
            const yamlValue = load(text)
            if (yamlValue && typeof yamlValue === 'object') output = JSON.stringify(yamlValue, null, 2)
            else throw new Error('not structured yaml')
            } catch {
              const rows = parseCsv(text)
              output = rows.length > 1 && rows[0].length > 1 ? JSON.stringify(rows.slice(1).map((row) => Object.fromEntries(rows[0].map((key, index) => [key || `column${index + 1}`, row[index] ?? '']))), null, 2) : JSON.stringify(text.split(/\r?\n/).filter(Boolean).map((line) => ({ value: line })), null, 2)
            }
          }
        }
      }
      if (target === 'yaml') { const { dump, load } = await import('js-yaml'); try { output = dump(JSON.parse(text), { noRefs: true, lineWidth: -1 }) } catch { output = dump(load(text), { noRefs: true, lineWidth: -1 }) } }
      if (target === 'xml') { const { XMLBuilder } = await import('fast-xml-parser'); output = new XMLBuilder({ format: true, ignoreAttributes: false }).build({ root: JSON.parse(text) }) }
      if (target === 'csv') {
        try {
          const parsed: unknown = JSON.parse(text)
          if (Array.isArray(parsed) && parsed.length && parsed.every((item) => item && typeof item === 'object' && !Array.isArray(item))) {
            const keys = Array.from(new Set(parsed.flatMap((item) => Object.keys(item as Record<string, unknown>))))
            output = `${keys.map(csvEscape).join(',')}\n${parsed.map((item) => keys.map((key) => csvEscape((item as Record<string, unknown>)[key])).join(',')).join('\n')}`
          } else output = `value\n${text.split(/\r?\n/).filter(Boolean).map(csvEscape).join('\n')}`
        } catch { output = `value\n${text.split(/\r?\n/).filter(Boolean).map(csvEscape).join('\n')}` }
      }
      if (target === 'html') output = toHtmlDocument(text)
      if (target === 'base64') output = bytesToBase64(new Uint8Array(await file.arrayBuffer()))
      if (target === 'base64-decode') { try { const bytes = base64ToBytes(text); const type = detectBinaryType(bytes); const name = `${baseName(file.name)}.${type.extension}`; download(new Blob([bytes], { type: type.mime }), name); record(name, 'Base64 解码'); setProgress(Math.round(((files.indexOf(file) + 1) / files.length) * 100)); continue } catch { failed.push(file.name); continue } }
      if (target === 'url-encode') output = encodeURIComponent(text)
      if (target === 'url-decode') { try { output = decodeURIComponent(text) } catch { failed.push(file.name); continue } }
      const outputExtension = target === 'url-encode' || target === 'url-decode' || target === 'base64-decode' ? 'txt' : target
      const name = `${baseName(file.name)}.${outputExtension}`
      const contentType = target === 'html' ? 'text/html;charset=utf-8' : target === 'xml' ? 'application/xml;charset=utf-8' : 'text/plain;charset=utf-8'
      download(new Blob([output], { type: contentType }), name)
      record(name, '文本处理')
      setProgress(Math.round(((files.indexOf(file) + 1) / files.length) * 100))
    }
    if (failed.length) setFiles(files.filter((file) => failed.includes(file.name)))
    setMessage(failed.length ? `已完成 ${files.length - failed.length} 个文件转换，${failed.length} 个文件失败。再次点击“开始转换”可重试失败项。` : `已完成 ${files.length} 个文件转换。`)
  }
  const compress = async () => {
    if (!files.length) return
    if (files.length > 1) {
      const entries: Record<string, Uint8Array> = {}
      for (const [index, item] of files.entries()) { if (cancelRef.current) { setMessage('已取消压缩。'); return }; entries[uniqueZipName(entries, item.name)] = new Uint8Array(await item.arrayBuffer()); setProgress(Math.round(((index + 1) / files.length) * 80)) }
      const zipped = zipSync(entries)
      download(new Blob([zipped.buffer as ArrayBuffer], { type: 'application/zip' }), 'toolbox-files.zip')
      record('toolbox-files.zip', 'ZIP 打包')
      setMessage(`已将 ${files.length} 个文件打包为 ZIP。`)
      setProgress(100)
      return
    }
    const file = files[0]
    if (!('CompressionStream' in window)) { setMessage('当前浏览器不支持 GZIP 压缩。'); return }
    const stream = file.stream().pipeThrough(new CompressionStream('gzip')); const name = `${file.name}.gz`; download(await new Response(stream).blob(), name); record(name, 'GZIP 压缩'); setProgress(100); setMessage('压缩完成，已开始下载。')
  }
  const convertMedia = async () => {
    if (!files.length) return
    const failed: string[] = []
    setBusy(true); setProgress(0); setMessage('正在顺序解码媒体并编码 MP3，请保持页面打开……')
    try {
      const start = Number(mediaStart) || 0
      const end = mediaEnd ? Number(mediaEnd) : undefined
      for (const [index, file] of files.entries()) {
        if (cancelRef.current) { setMessage('已取消媒体批处理。'); return }
        try {
          const output = await retryTask(() => encodeMp3(file, start, end, Number(mediaBitrate)))
          if (!cancelRef.current) { const name = `${baseName(file.name)}.mp3`; download(output, name); record(name, 'MP3 转换') }
        } catch { failed.push(file.name) }
        setProgress(Math.round(((index + 1) / files.length) * 100))
      }
      if (failed.length) setFiles(files.filter((file) => failed.includes(file.name)))
      setMessage(failed.length ? `已完成 ${files.length - failed.length} 个媒体转换，${failed.length} 个文件失败。再次点击“转换为 MP3”可重试失败项。` : `已完成 ${files.length} 个媒体转换，已开始下载。`)
    } finally { setBusy(false) }
  }
  const convertPdf = async () => {
    if (!files.length) return
    setBusy(true); setProgress(5); setMessage('正在本地生成 PDF，请稍候……')
    try {
      const { PDFDocument, degrees } = await import('pdf-lib')
      if (target === 'render-png' || target === 'render-jpg') {
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.mjs', import.meta.url).toString()
        const pdfDocument = await pdfjs.getDocument({ data: await files[0].arrayBuffer() }).promise
        const extension = target === 'render-png' ? 'png' : 'jpg'
        const mime = target === 'render-png' ? 'image/png' : 'image/jpeg'
        for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
          if (cancelRef.current) { setMessage('已取消 PDF 图片导出。'); return }
          const page = await pdfDocument.getPage(pageNumber)
          const viewport = page.getViewport({ scale: 1.5 })
          const canvas = document.createElement('canvas'); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height)
          await page.render({ canvas, viewport }).promise
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92))
          if (blob) { const name = `${baseName(files[0].name)}-page-${pageNumber}.${extension}`; download(blob, name); record(name, `PDF 转 ${extension.toUpperCase()}`) }
          setProgress(Math.round((pageNumber / pdfDocument.numPages) * 100))
        }
        setMessage(`已将 PDF 导出为 ${pdfDocument.numPages} 张 ${extension.toUpperCase()} 图片。`)
        return
      }
      if (target === 'split') {
        const source = await PDFDocument.load(await files[0].arrayBuffer())
        const indices = source.getPageIndices()
        for (const [index, pageIndex] of indices.entries()) {
          if (cancelRef.current) { setMessage('已取消 PDF 拆分。'); return }
          const single = await PDFDocument.create()
          const [page] = await single.copyPages(source, [pageIndex])
          single.addPage(page)
          const bytes = await single.save()
          const name = `${baseName(files[0].name)}-${index + 1}.pdf`
          download(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }), name)
          record(name, 'PDF 拆分')
          setProgress(Math.round(((index + 1) / indices.length) * 100))
        }
        setMessage(`已将 PDF 拆分为 ${indices.length} 个文件。`)
        return
      }
      const output = await PDFDocument.create()
      if (target === 'merge') {
        for (const [index, file] of files.entries()) {
          const source = await PDFDocument.load(await file.arrayBuffer())
          const pages = await output.copyPages(source, source.getPageIndices())
          pages.forEach((page) => output.addPage(page))
          setProgress(Math.round(((index + 1) / files.length) * 90))
        }
      } else if (target === 'images') {
        for (const [index, file] of files.entries()) {
          const bytes = await file.arrayBuffer()
          const image = file.type === 'image/png' || /\.png$/i.test(file.name) ? await output.embedPng(bytes) : await output.embedJpg(bytes)
          const maxWidth = 595; const maxHeight = 842; const scale = Math.min(1, maxWidth / image.width, maxHeight / image.height)
          const width = image.width * scale; const height = image.height * scale
          const page = output.addPage([width, height])
          page.drawImage(image, { x: 0, y: 0, width, height })
          setProgress(Math.round(((index + 1) / files.length) * 90))
        }
      } else {
        const file = files[0]
        const source = await PDFDocument.load(await file.arrayBuffer())
        const pages = await output.copyPages(source, source.getPageIndices())
        pages.forEach((page) => { page.setRotation(degrees(page.getRotation().angle + (target === 'rotate-right' ? 90 : -90))); output.addPage(page) })
        setProgress(90)
      }
      if (cancelRef.current) { setMessage('已取消 PDF 处理。'); return }
      const bytes = await output.save()
      const outputName = target === 'merge' ? 'merged.pdf' : target === 'images' ? 'images.pdf' : `${baseName(files[0].name)}-rotated.pdf`
      download(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }), outputName)
      record(outputName, target === 'merge' ? 'PDF 合并' : target === 'images' ? '图片转 PDF' : 'PDF 旋转')
      setProgress(100); setMessage(target === 'merge' ? `已合并 ${files.length} 个 PDF。` : target === 'images' ? `已将 ${files.length} 张图片生成 PDF。` : 'PDF 页面旋转完成。')
    } catch { setMessage(target === 'merge' || target === 'split' || target.includes('rotate') ? 'PDF 处理失败，请确认选择的文件均为有效 PDF。' : '图片转 PDF 仅支持 PNG 或 JPG。') }
    finally { setBusy(false) }
  }
  const action = active === 'image' ? convertImage : active === 'file' ? convertText : active === 'compress' ? compress : active === 'media' ? convertMedia : convertPdf
  const runAction = async () => { cancelRef.current = false; setBusy(true); try { await action() } catch { setMessage('处理失败，请检查文件格式后重试。') } finally { setBusy(false) } }
  const cancel = () => { cancelRef.current = true; setBusy(false); setMessage('正在取消，已完成的文件不会回滚。') }
  const accept = active === 'image' ? 'image/*' : active === 'media' ? 'audio/*,video/*,.npm' : active === 'pdf' ? (target === 'merge' || target.includes('rotate') || target === 'split' || target.startsWith('render-') ? 'application/pdf,.pdf' : 'image/png,image/jpeg,.png,.jpg,.jpeg') : '*/*'
  return <div className="toolbox-panel"><div className="toolbox-intro"><div><span className="panel-label">LOCAL TOOLKIT</span><h3>常用小工具</h3></div><span className="toolbox-local">🔒 仅本地处理</span></div><div className="toolbox-grid">{tools.map((tool) => <button key={tool.kind} className={`toolbox-card${active === tool.kind ? ' active' : ''}`} onClick={() => choose(tool.kind)}><span>{tool.icon}</span><b>{tool.title}</b><small>{tool.desc}</small></button>)}</div><input ref={inputRef} hidden type="file" multiple={active !== 'media'} accept={accept} onChange={(e) => onFiles(e.target.files ?? undefined)} /><button className="toolbox-drop" onClick={() => inputRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFiles(e.dataTransfer.files) }}>{files.length ? `📎 ${files.length} 个文件：${files[0].name}${files.length > 1 ? ' 等' : ''}` : '点击选择文件，或将文件拖入此处'}</button>{active === 'image' && <><div className="toolbox-dimensions"><label>宽 <input type="number" min="1" placeholder="原尺寸" value={imageWidth} onChange={(e) => setImageWidth(e.target.value)} /></label><span>×</span><label>高 <input type="number" min="1" placeholder="自动比例" value={imageHeight} onChange={(e) => setImageHeight(e.target.value)} /></label><small>只填一项会按比例缩放</small></div><label className="toolbox-field">图片质量 <input type="range" min="0.1" max="1" step="0.05" value={quality} onChange={(e) => setQuality(Number(e.target.value))} /> <span>{Math.round(quality * 100)}%</span></label></>}{active === 'media' && <div className="toolbox-range"><label>起始秒 <input type="number" min="0" step="1" value={mediaStart} onChange={(e) => setMediaStart(e.target.value)} /></label><label>结束秒 <input type="number" min="0" step="1" placeholder="完整" value={mediaEnd} onChange={(e) => setMediaEnd(e.target.value)} /></label><label>码率 <select value={mediaBitrate} onChange={(e) => setMediaBitrate(e.target.value)}><option value="96">96 kbps</option><option value="128">128 kbps</option><option value="192">192 kbps</option><option value="256">256 kbps</option></select></label></div>}<div className="toolbox-actions">{active === 'image' && <select value={target} onChange={(e) => setTarget(e.target.value)}><option value="png">PNG</option><option value="jpg">JPG</option><option value="webp">WEBP</option><option value="avif">AVIF</option></select>}{active === 'file' && <select value={target} onChange={(e) => setTarget(e.target.value)}><option value="json">JSON 美化</option><option value="yaml">YAML</option><option value="xml">XML</option><option value="csv">CSV</option><option value="html">HTML</option><option value="base64">Base64 编码</option><option value="base64-decode">Base64 解码</option><option value="url-encode">URL 编码</option><option value="url-decode">URL 解码</option></select>}{active === 'pdf' && <select value={target} onChange={(e) => { setTarget(e.target.value); setFiles([]); setProgress(0) }}><option value="merge">合并 PDF</option><option value="images">图片转 PDF</option><option value="render-png">PDF 转 PNG</option><option value="render-jpg">PDF 转 JPG</option><option value="split">拆分 PDF</option><option value="rotate-right">PDF 右旋 90°</option><option value="rotate-left">PDF 左旋 90°</option></select>}{busy ? <button className="secondary" onClick={cancel}>取消处理</button> : <button className="primary" disabled={!files.length} onClick={runAction}>{active === 'compress' ? (files.length > 1 ? '打包 ZIP' : '压缩 GZIP') : active === 'media' ? '转换为 MP3' : active === 'pdf' ? (target === 'split' ? '拆分 PDF' : target.startsWith('render-') ? '导出图片' : '生成 PDF') : '开始转换'}</button>}</div>{progress > 0 && <div className="toolbox-progress"><i style={{ width: `${progress}%` }} /><span>{progress}%</span></div>}<p className="toolbox-message">{message}</p><div className="toolbox-history"><div className="toolbox-history-head"><span>最近任务</span>{history.length > 0 && <button onClick={clearHistory}>清空</button>}</div>{history.length ? history.slice(0, 5).map((item) => <div className="toolbox-history-row" key={item.id}><span className="toolbox-history-kind">{item.kind}</span><span className="toolbox-history-name" title={item.name}>{item.name}</span><time>{new Date(item.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div>) : <small className="toolbox-history-empty">完成任务后会显示在这里（仅保存文件名）。</small>}</div></div>
}
