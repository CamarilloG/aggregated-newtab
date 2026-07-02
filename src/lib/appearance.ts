import type { AppearanceSettings } from './types'

function hexToRgb(hex: string): [number, number, number] {
  const raw = hex.replace('#', '')
  const full = raw.length === 3 ? raw.split('').map((c) => `${c}${c}`).join('') : raw
  const n = Number.parseInt(full, 16)
  if (Number.isNaN(n)) return [255, 255, 255]
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rgba(rgb: [number, number, number], alpha: number) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, alpha))})`
}

/** 将外观设置写入根元素 CSS 变量，驱动液态玻璃材质 / 配色 / 布局。 */
export function applyAppearance(a: AppearanceSettings) {
  const root = document.documentElement
  const tint = hexToRgb(a.panelTint)
  root.style.setProperty('--accent', a.accentColor)
  root.style.setProperty('--accent-2', a.accentColor2)
  root.style.setProperty('--bili', a.biliColor)
  root.style.setProperty('--live', a.liveColor)
  root.style.setProperty('--ok', '#30d158')
  root.style.setProperty('--blur', `${a.glassBlur}px`)
  root.style.setProperty('--radius', `${a.radius}px`)
  root.style.setProperty('--radius-sm', `${Math.max(8, Math.round(a.radius * 0.67))}px`)
  root.style.setProperty('--radius-lg', `${a.radius + 6}px`)
  root.style.setProperty('--content-width', `${a.contentWidth}px`)
  root.style.setProperty('--search-width', `${a.searchWidth}px`)
  root.style.setProperty('--glass', `linear-gradient(135deg, ${rgba(tint, a.glassOpacity)}, ${rgba(tint, a.glassOpacity * 0.36)})`)
  root.style.setProperty('--glass-strong', `linear-gradient(135deg, ${rgba(tint, Math.min(0.92, a.glassOpacity + 0.08))}, ${rgba(tint, Math.min(0.86, a.glassOpacity * 0.72))})`)
  root.style.setProperty('--glass-hover', `linear-gradient(135deg, ${rgba(tint, a.glassHoverOpacity)}, ${rgba(tint, a.glassHoverOpacity * 0.48)})`)
  root.style.setProperty('--glass-border', rgba(tint, a.borderOpacity))
  root.style.setProperty('--glass-shadow', `0 12px 40px rgba(0, 0, 0, ${a.shadowStrength})`)
  root.style.setProperty('--glass-inset', `inset 0 1px 0 ${rgba(tint, Math.min(0.96, a.borderOpacity + 0.28))}, inset 0 -1px 0 rgba(0, 0, 0, 0.04)`)
  root.style.setProperty('--glass-saturation', `${a.saturation}%`)
  root.style.setProperty('--surface', rgba(tint, a.cardOpacity))
  root.style.setProperty('--surface-hover', rgba(tint, Math.min(0.95, a.cardOpacity + 0.08)))
  root.style.setProperty('--surface-border', rgba(tint, Math.max(0.04, a.borderOpacity * 0.45)))
}
