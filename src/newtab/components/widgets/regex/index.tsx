import { useMemo, useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import './regex.css'

export function Tile({ expand }: WidgetRenderProps) {
  return <button className="tile tile-regex regex-tile" onClick={expand}><span className="regex-symbol">.*</span><span><b>正则测试</b><small>匹配 · 提取 · 验证</small></span><span className="regex-arrow">→</span></button>
}

export function Panel() {
  const [pattern, setPattern] = useState('\\d+')
  const [flags, setFlags] = useState('g')
  const [text, setText] = useState('订单 1001，订单 1002')
  const result = useMemo(() => {
    try {
      const expression = new RegExp(pattern, flags.includes('g') ? flags : `${flags}g`)
      const matches = Array.from(text.matchAll(expression)).map((match) => ({ value: match[0], index: match.index ?? 0, groups: match.groups ?? {} }))
      return { matches, error: '' }
    } catch (error) { return { matches: [], error: error instanceof Error ? error.message : '正则表达式无效' } }
  }, [pattern, flags, text])
  const copy = async () => { await navigator.clipboard?.writeText(JSON.stringify(result.matches, null, 2)) }
  return <div className="regex-panel"><div className="regex-input-row"><label>表达式 <input value={pattern} onChange={(e) => setPattern(e.target.value)} spellCheck={false} /></label><label>Flags <input value={flags} onChange={(e) => setFlags(e.target.value)} spellCheck={false} /></label></div><label className="regex-text-label">测试文本<textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} /></label>{result.error ? <div className="regex-error">{result.error}</div> : <><div className="regex-summary"><b>{result.matches.length} 个匹配</b><button onClick={copy} disabled={!result.matches.length}>复制 JSON</button></div><div className="regex-results">{result.matches.length ? result.matches.map((match, index) => <div key={`${match.index}-${index}`}><b>#{index + 1}</b><code>{match.value}</code><small>位置 {match.index}</small></div>) : <small>暂无匹配结果</small>}</div></>}</div>
}
