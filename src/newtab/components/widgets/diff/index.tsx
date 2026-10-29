import { useMemo, useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import './diff.css'

type DiffKind = 'same' | 'add' | 'remove'
interface DiffLine { kind: DiffKind; text: string }

function keyOf(line: string, ignoreWhitespace: boolean) {
  return ignoreWhitespace ? line.replace(/\s+/g, ' ').trim() : line
}

function buildDiff(leftText: string, rightText: string, ignoreWhitespace: boolean): DiffLine[] {
  const left = leftText.replace(/\r\n/g, '\n').split('\n')
  const right = rightText.replace(/\r\n/g, '\n').split('\n')
  const rows = left.length; const columns = right.length
  if (rows * columns > 2_000_000) {
    const result: DiffLine[] = []
    const length = Math.max(rows, columns)
    for (let index = 0; index < length; index += 1) {
      const a = left[index]; const b = right[index]
      if (a === undefined) result.push({ kind: 'add', text: b })
      else if (b === undefined) result.push({ kind: 'remove', text: a })
      else if (keyOf(a, ignoreWhitespace) === keyOf(b, ignoreWhitespace)) result.push({ kind: 'same', text: a })
      else { result.push({ kind: 'remove', text: a }); result.push({ kind: 'add', text: b }) }
    }
    return result
  }
  const width = columns + 1
  const table = new Uint32Array((rows + 1) * width)
  for (let row = rows - 1; row >= 0; row -= 1) {
    for (let column = columns - 1; column >= 0; column -= 1) {
      const offset = row * width + column
      table[offset] = keyOf(left[row], ignoreWhitespace) === keyOf(right[column], ignoreWhitespace)
        ? table[(row + 1) * width + column + 1] + 1
        : Math.max(table[(row + 1) * width + column], table[row * width + column + 1])
    }
  }
  const result: DiffLine[] = []; let row = 0; let column = 0
  while (row < rows && column < columns) {
    if (keyOf(left[row], ignoreWhitespace) === keyOf(right[column], ignoreWhitespace)) { result.push({ kind: 'same', text: left[row] }); row += 1; column += 1 }
    else if (table[(row + 1) * width + column] >= table[row * width + column + 1]) { result.push({ kind: 'remove', text: left[row] }); row += 1 }
    else { result.push({ kind: 'add', text: right[column] }); column += 1 }
  }
  while (row < rows) { result.push({ kind: 'remove', text: left[row] }); row += 1 }
  while (column < columns) { result.push({ kind: 'add', text: right[column] }); column += 1 }
  return result
}

function asUnifiedText(lines: DiffLine[]) {
  return lines.map((line) => `${line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '} ${line.text}`).join('\n')
}

async function copyText(text: string) {
  if (navigator.clipboard) await navigator.clipboard.writeText(text)
}

export function Tile({ expand }: WidgetRenderProps) {
  return <button className="tile tile-diff diff-tile" onClick={expand}><span className="diff-symbol">±</span><span><b>文本对比</b><small>配置 · 响应 · 版本差异</small></span><span className="diff-arrow">→</span></button>
}

export function Panel() {
  const [left, setLeft] = useState('')
  const [right, setRight] = useState('')
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false)
  const [showSame, setShowSame] = useState(true)
  const [copied, setCopied] = useState(false)
  const diff = useMemo(() => buildDiff(left, right, ignoreWhitespace), [left, right, ignoreWhitespace])
  const visible = showSame ? diff : diff.filter((line) => line.kind !== 'same')
  const additions = diff.filter((line) => line.kind === 'add').length
  const removals = diff.filter((line) => line.kind === 'remove').length
  const copy = async () => { await copyText(asUnifiedText(diff)); setCopied(true); window.setTimeout(() => setCopied(false), 1200) }
  return <div className="diff-panel"><div className="diff-inputs"><label><span>原文本</span><textarea value={left} onChange={(event) => setLeft(event.target.value)} placeholder="粘贴第一份文本…" spellCheck={false} /></label><label><span>新文本</span><textarea value={right} onChange={(event) => setRight(event.target.value)} placeholder="粘贴第二份文本…" spellCheck={false} /></label></div><div className="diff-toolbar"><label><input type="checkbox" checked={ignoreWhitespace} onChange={(event) => setIgnoreWhitespace(event.target.checked)} /> 忽略空白</label><label><input type="checkbox" checked={showSame} onChange={(event) => setShowSame(event.target.checked)} /> 显示相同行</label><span className="diff-count"><i>+{additions}</i><b>-{removals}</b></span><button onClick={copy}>{copied ? '已复制' : '复制差异'}</button></div><div className="diff-result">{visible.length ? visible.map((line, index) => <div className={`diff-line ${line.kind}`} key={`${index}-${line.kind}`}><span>{line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '}</span><code>{line.text || ' '}</code></div>) : <small>输入两份文本后显示差异。</small>}</div></div>
}
