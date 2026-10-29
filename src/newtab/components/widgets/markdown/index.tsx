import { useMemo, useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import './markdown.css'

const sample = '# Markdown 预览\n\n输入 **Markdown**，右侧会实时预览。\n\n- 支持标题、列表和代码\n- 可下载为 HTML'

function escapeHtml(value: string) { return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') }
function inline(value: string) { return value.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>') }
function markdownToHtml(source: string) {
  const lines = source.split(/\r?\n/); const output: string[] = []; let inCode = false; let code: string[] = []
  for (const line of lines) {
    if (line.trim().startsWith('```')) { if (inCode) { output.push(`<pre><code>${code.join('\n')}</code></pre>`); code = [] }; inCode = !inCode; continue }
    if (inCode) { code.push(escapeHtml(line)); continue }
    const heading = line.match(/^(#{1,6})\s+(.+)$/)
    if (heading) { output.push(`<h${heading[1].length}>${inline(escapeHtml(heading[2]))}</h${heading[1].length}>`); continue }
    if (/^\s*[-*]\s+/.test(line)) { output.push(`<li>${inline(escapeHtml(line.replace(/^\s*[-*]\s+/, '')))}</li>`); continue }
    if (!line.trim()) { output.push(''); continue }
    output.push(`<p>${inline(escapeHtml(line))}</p>`)
  }
  if (inCode) output.push(`<pre><code>${code.join('\n')}</code></pre>`)
  return output.join('\n').replace(/(?:<li>.*<\/li>\n?)+/g, (items) => `<ul>${items}</ul>`)
}

export function Tile({ expand }: WidgetRenderProps) {
  return <button className="tile tile-markdown markdown-tile" onClick={expand}><span className="markdown-symbol">M↓</span><span><b>Markdown 预览</b><small>编辑 · 预览 · 导出</small></span><span className="markdown-arrow">→</span></button>
}

export function Panel() {
  const [source, setSource] = useState(sample)
  const html = useMemo(() => markdownToHtml(source), [source])
  const download = () => { const blob = new Blob([`<!doctype html><meta charset="utf-8"><style>body{font:16px system-ui;max-width:760px;margin:40px auto;line-height:1.7}code,pre{background:#f1f3f5;padding:2px 5px;border-radius:4px}pre{padding:14px;overflow:auto}</style>${html}`], { type: 'text/html;charset=utf-8' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'markdown-preview.html'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000) }
  return <div className="markdown-panel"><div className="markdown-columns"><textarea value={source} onChange={(e) => setSource(e.target.value)} spellCheck={false} /><article className="markdown-preview" dangerouslySetInnerHTML={{ __html: html }} /></div><div className="markdown-actions"><small>本地预览，输入内容不会上传。</small><button className="primary" onClick={download}>下载 HTML</button></div></div>
}
