import { useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import './data.css'

const sample = '{\n  "name": "toolbox",\n  "enabled": true\n}'

export function Tile({ expand }: WidgetRenderProps) {
  return <button className="tile tile-data data-tile" onClick={expand}><span className="data-symbol">{ }</span><span><b>数据格式化</b><small>JSON ↔ YAML</small></span><span className="data-arrow">→</span></button>
}

export function Panel() {
  const [source, setSource] = useState(sample)
  const [from, setFrom] = useState<'json' | 'yaml'>('json')
  const [to, setTo] = useState<'json' | 'yaml'>('yaml')
  const [result, setResult] = useState('')
  const [message, setMessage] = useState('输入数据后转换，所有处理均在本地完成。')
  const convert = async () => {
    try {
      const { dump, load } = await import('js-yaml')
      const value = from === 'json' ? JSON.parse(source) : load(source)
      const output = to === 'json' ? JSON.stringify(value, null, 2) : dump(value, { noRefs: true, lineWidth: -1 })
      setResult(output); setMessage('转换完成。')
    } catch { setMessage(`无法解析 ${from.toUpperCase()}，请检查语法。`); setResult('') }
  }
  const copy = async () => { if (result) { await navigator.clipboard?.writeText(result); setMessage('结果已复制。') } }
  return <div className="data-panel"><div className="data-toolbar"><label>输入 <select value={from} onChange={(e) => setFrom(e.target.value as 'json' | 'yaml')}><option value="json">JSON</option><option value="yaml">YAML</option></select></label><span>→</span><label>输出 <select value={to} onChange={(e) => setTo(e.target.value as 'json' | 'yaml')}><option value="yaml">YAML</option><option value="json">JSON</option></select></label></div><textarea className="data-source" value={source} onChange={(e) => setSource(e.target.value)} rows={8} spellCheck={false} /><div className="data-actions"><button className="primary" onClick={convert}>转换格式</button><button onClick={copy} disabled={!result}>复制结果</button></div><textarea className="data-result" value={result} readOnly rows={8} placeholder="转换结果会显示在这里" spellCheck={false} /><small className="data-message">{message}</small></div>
}
