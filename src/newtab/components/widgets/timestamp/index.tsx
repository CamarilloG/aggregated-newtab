import { useMemo, useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import './timestamp.css'

type Mode = 'timestamp' | 'date'

function localDateValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function Tile({ expand }: WidgetRenderProps) {
  return <button className="tile tile-timestamp timestamp-tile" onClick={expand}><span className="timestamp-symbol">⏱️</span><span><b>时间戳</b><small>秒 / 毫秒互转</small></span><span className="timestamp-arrow">→</span></button>
}

export function Panel() {
  const [mode, setMode] = useState<Mode>('timestamp')
  const [unit, setUnit] = useState<'s' | 'ms'>('s')
  const [value, setValue] = useState(() => String(Math.floor(Date.now() / 1000)))
  const result = useMemo(() => {
    if (mode === 'timestamp') {
      const numeric = Number(value)
      if (!Number.isFinite(numeric)) return null
      const date = new Date(unit === 's' ? numeric * 1000 : numeric)
      return Number.isNaN(date.getTime()) ? null : { primary: date.toLocaleString(), secondary: date.toISOString() }
    }
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return null
    return { primary: unit === 's' ? String(Math.floor(date.getTime() / 1000)) : String(date.getTime()), secondary: date.toISOString() }
  }, [mode, unit, value])
  const copy = async () => { if (result) await navigator.clipboard?.writeText(result.primary) }
  const now = () => { setMode('timestamp'); setUnit('s'); setValue(String(Math.floor(Date.now() / 1000))) }
  return <div className="timestamp-panel"><div className="timestamp-tabs"><button className={mode === 'timestamp' ? 'active' : ''} onClick={() => setMode('timestamp')}>时间戳 → 日期</button><button className={mode === 'date' ? 'active' : ''} onClick={() => { setMode('date'); setValue(localDateValue(new Date())) }}>日期 → 时间戳</button></div><div className="timestamp-input-row">{mode === 'timestamp' ? <input type="number" value={value} onChange={(e) => setValue(e.target.value)} placeholder="例如 1710000000" /> : <input type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} />}<select value={unit} onChange={(e) => setUnit(e.target.value as 's' | 'ms')}><option value="s">秒</option><option value="ms">毫秒</option></select></div><div className="timestamp-actions"><button onClick={now}>现在</button><button className="primary" onClick={copy} disabled={!result}>复制结果</button></div>{result ? <div className="timestamp-result"><b>{result.primary}</b><small>{result.secondary}</small></div> : <small className="timestamp-error">请输入有效的时间值。</small>}</div>
}
