import { useMemo, useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import './color.css'

function hexToRgb(hex: string) {
  const value = hex.replace('#', '')
  const full = value.length === 3 ? value.split('').map((item) => item + item).join('') : value
  if (!/^[\da-f]{6}$/i.test(full)) return null
  return { r: Number.parseInt(full.slice(0, 2), 16), g: Number.parseInt(full.slice(2, 4), 16), b: Number.parseInt(full.slice(4, 6), 16) }
}

function rgbToHsl({ r, g, b }: { r: number; g: number; b: number }) {
  const red = r / 255; const green = g / 255; const blue = b / 255
  const max = Math.max(red, green, blue); const min = Math.min(red, green, blue); const lightness = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l: Math.round(lightness * 100) }
  const delta = max - min; const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min)
  let hue = max === red ? (green - blue) / delta + (green < blue ? 6 : 0) : max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4
  hue /= 6
  return { h: Math.round(hue * 360), s: Math.round(saturation * 100), l: Math.round(lightness * 100) }
}

export function Tile({ expand }: WidgetRenderProps) {
  return <button className="tile tile-color color-tile" onClick={expand}><span className="color-swatch" /><span><b>颜色转换</b><small>HEX · RGB · HSL</small></span><span className="color-arrow">→</span></button>
}

export function Panel() {
  const [hex, setHex] = useState('#5E5CE6')
  const rgb = useMemo(() => hexToRgb(hex), [hex]); const hsl = rgb ? rgbToHsl(rgb) : null
  const copy = async (value: string) => { await navigator.clipboard?.writeText(value); }
  return <div className="color-panel"><div className="color-preview" style={{ background: rgb ? hex : '#777' }}><input type="color" value={rgb ? `#${hex.replace('#', '')}` : '#777777'} onChange={(e) => setHex(e.target.value.toUpperCase())} /></div><label className="color-input-label">HEX <input value={hex} onChange={(e) => setHex(e.target.value)} onBlur={() => { if (rgb) setHex(`#${hex.replace('#', '').toUpperCase()}`) }} placeholder="#5E5CE6" /></label>{rgb && hsl ? <div className="color-values"><button onClick={() => copy(`rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`)}><b>RGB</b><span>{rgb.r}, {rgb.g}, {rgb.b}</span></button><button onClick={() => copy(`hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`)}><b>HSL</b><span>{hsl.h}°, {hsl.s}%, {hsl.l}%</span></button><button onClick={() => copy(hex.toUpperCase())}><b>CSS HEX</b><span>{hex.toUpperCase()}</span></button></div> : <small className="color-error">请输入有效的 3 位或 6 位 HEX 颜色。</small>}</div>
}
