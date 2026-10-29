import { useMemo, useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import './unit.css'

const units = {
  length: { name: '长度', values: { mm: ['毫米', 0.001], cm: ['厘米', 0.01], m: ['米', 1], km: ['千米', 1000], in: ['英寸', 0.0254], ft: ['英尺', 0.3048] } },
  weight: { name: '重量', values: { g: ['克', 0.001], kg: ['千克', 1], t: ['吨', 1000], oz: ['盎司', 0.0283495], lb: ['磅', 0.453592] } },
  temperature: { name: '温度', values: { c: ['摄氏度', 0], f: ['华氏度', 0], k: ['开尔文', 0] } },
} as const
type Category = keyof typeof units

function convertTemperature(value: number, from: string, to: string) {
  const celsius = from === 'c' ? value : from === 'f' ? (value - 32) * 5 / 9 : value - 273.15
  return to === 'c' ? celsius : to === 'f' ? celsius * 9 / 5 + 32 : celsius + 273.15
}

export function Tile({ expand }: WidgetRenderProps) {
  return <button className="tile tile-unit unit-tile" onClick={expand}><span className="unit-symbol">⇄</span><span><b>单位换算</b><small>长度 · 重量 · 温度</small></span><span className="unit-arrow">→</span></button>
}

export function Panel() {
  const [category, setCategory] = useState<Category>('length')
  const [value, setValue] = useState('1')
  const [from, setFrom] = useState('m')
  const [to, setTo] = useState('cm')
  const current = units[category]
  const result = useMemo(() => {
    const number = Number(value); if (!Number.isFinite(number)) return ''
    if (category === 'temperature') return String(convertTemperature(number, from, to))
    const sourceFactor = current.values[from as keyof typeof current.values]?.[1] ?? 1; const targetFactor = current.values[to as keyof typeof current.values]?.[1] ?? 1
    return String(number * sourceFactor / targetFactor)
  }, [category, current.values, from, to, value])
  const changeCategory = (next: Category) => { const keys = Object.keys(units[next].values); setCategory(next); setFrom(keys[0]); setTo(keys[1] ?? keys[0]) }
  return <div className="unit-panel"><div className="unit-tabs">{(Object.keys(units) as Category[]).map((key) => <button key={key} className={category === key ? 'active' : ''} onClick={() => changeCategory(key)}>{units[key].name}</button>)}</div><div className="unit-row"><input type="number" value={value} onChange={(e) => setValue(e.target.value)} /><select value={from} onChange={(e) => setFrom(e.target.value)}>{Object.entries(current.values).map(([key, item]) => <option key={key} value={key}>{item[0]}</option>)}</select></div><div className="unit-arrow-down">↓</div><div className="unit-row"><output>{result || '—'}</output><select value={to} onChange={(e) => setTo(e.target.value)}>{Object.entries(current.values).map(([key, item]) => <option key={key} value={key}>{item[0]}</option>)}</select></div></div>
}
