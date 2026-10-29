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

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

/** 将外观设置写入根元素 CSS 变量，驱动液态玻璃材质 / 配色 / 布局。 */
export function applyAppearance(a: AppearanceSettings) {
  const root = document.documentElement
  const tint = hexToRgb(a.panelTint)
  const material = a.material ?? 'glass'
  const glass = `linear-gradient(135deg, ${rgba(tint, a.glassOpacity)}, ${rgba(tint, a.glassOpacity * 0.36)})`
  const glassStrong = `linear-gradient(135deg, ${rgba(tint, Math.min(0.92, a.glassOpacity + 0.08))}, ${rgba(tint, Math.min(0.86, a.glassOpacity * 0.72))})`
  const glassHover = `linear-gradient(135deg, ${rgba(tint, a.glassHoverOpacity)}, ${rgba(tint, a.glassHoverOpacity * 0.48)})`
  const glassBorder = rgba(tint, a.borderOpacity)
  const glassShadow = `0 12px 40px rgba(0, 0, 0, ${a.shadowStrength})`
  const glassInset = `inset 0 1px 0 ${rgba(tint, Math.min(0.96, a.borderOpacity + 0.28))}, inset 0 -1px 0 rgba(0, 0, 0, 0.04)`
  const softOffset = Math.round(5 + a.shadowStrength * 8)
  const softBlur = Math.round(14 + a.shadowStrength * 24)
  const softLight = clamp(0.62 + a.glassOpacity * 0.24, 0.62, 0.9)
  const softDark = clamp(0.18 + a.shadowStrength * 0.62, 0.18, 0.58)
  const smallOffset = Math.max(2, Math.round(softOffset * 0.55))
  const softShadow = `-${softOffset}px -${softOffset}px ${softBlur}px rgba(255, 255, 255, ${softLight}), ${softOffset}px ${softOffset}px ${softBlur}px rgba(163, 177, 198, ${softDark})`
  const softSmallShadow = `-${smallOffset}px -${smallOffset}px ${Math.round(softBlur * 0.55)}px rgba(255, 255, 255, ${softLight}), ${smallOffset}px ${smallOffset}px ${Math.round(softBlur * 0.55)}px rgba(163, 177, 198, ${softDark * 0.82})`
  const softInset = `inset -4px -4px 10px rgba(255, 255, 255, ${softLight}), inset 4px 4px 10px rgba(163, 177, 198, ${softDark})`
  const softBg = rgba(tint, clamp(a.glassOpacity, 0.72, 1))
  const softHover = rgba(tint, clamp(a.glassHoverOpacity, 0.78, 1))
  const glassSurface = rgba(tint, a.cardOpacity)
  const glassSurfaceHover = rgba(tint, Math.min(0.95, a.cardOpacity + 0.08))
  const softSurface = rgba(tint, clamp(a.cardOpacity, 0.58, 0.96))
  const softSurfaceHover = rgba(tint, clamp(a.cardOpacity + 0.08, 0.68, 1))

  root.setAttribute('data-material', material)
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
  root.style.setProperty('--glass', glass)
  root.style.setProperty('--glass-strong', glassStrong)
  root.style.setProperty('--glass-hover', glassHover)
  root.style.setProperty('--glass-border', glassBorder)
  root.style.setProperty('--glass-shadow', glassShadow)
  root.style.setProperty('--glass-inset', glassInset)
  root.style.setProperty('--glass-saturation', `${a.saturation}%`)
  root.style.setProperty('--soft-shadow', softShadow)
  root.style.setProperty('--soft-shadow-small', softSmallShadow)
  root.style.setProperty('--soft-inset', softInset)

  if (material === 'soft') {
    root.style.setProperty('--font-body', `"Nunito", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`)
    root.style.setProperty('--font-heading', `"Quicksand", "Nunito", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`)
    root.style.setProperty('--material-bg', softBg)
    root.style.setProperty('--material-bg-strong', softBg)
    root.style.setProperty('--material-hover', softHover)
    root.style.setProperty('--material-border', rgba(tint, clamp(a.borderOpacity, 0.12, 0.32)))
    root.style.setProperty('--material-shadow', 'var(--soft-shadow)')
    root.style.setProperty('--material-inset', '0 0 0 rgba(0, 0, 0, 0)')
    root.style.setProperty('--material-backdrop-filter', 'none')
    root.style.setProperty('--control-bg', softBg)
    root.style.setProperty('--control-hover', softHover)
    root.style.setProperty('--control-border', rgba(tint, clamp(a.borderOpacity, 0.12, 0.3)))
    root.style.setProperty('--control-shadow', 'var(--soft-shadow-small)')
    root.style.setProperty('--control-active-shadow', 'var(--soft-inset)')
    root.style.setProperty('--surface', softSurface)
    root.style.setProperty('--surface-hover', softSurfaceHover)
    root.style.setProperty('--surface-border', rgba(tint, clamp(a.borderOpacity * 0.6, 0.08, 0.24)))
    root.style.setProperty('--card-bg', softSurface)
    root.style.setProperty('--card-hover', softSurfaceHover)
    root.style.setProperty('--card-border', rgba(tint, clamp(a.borderOpacity * 0.6, 0.08, 0.24)))
    root.style.setProperty('--card-shadow', 'var(--soft-shadow-small)')
    root.style.setProperty('--card-hover-shadow', 'var(--soft-shadow)')
    return
  }

  root.style.setProperty('--font-body', `-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Inter", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`)
  root.style.setProperty('--font-heading', 'var(--font-body)')
  root.style.setProperty('--material-bg', 'var(--glass)')
  root.style.setProperty('--material-bg-strong', 'var(--glass-strong)')
  root.style.setProperty('--material-hover', 'var(--glass-hover)')
  root.style.setProperty('--material-border', 'var(--glass-border)')
  root.style.setProperty('--material-shadow', 'var(--glass-shadow)')
  root.style.setProperty('--material-inset', 'var(--glass-inset)')
  root.style.setProperty('--material-backdrop-filter', `blur(var(--blur)) saturate(var(--glass-saturation))`)
  root.style.setProperty('--control-bg', 'var(--glass)')
  root.style.setProperty('--control-hover', 'var(--glass-hover)')
  root.style.setProperty('--control-border', 'var(--glass-border)')
  root.style.setProperty('--control-shadow', 'var(--glass-inset)')
  root.style.setProperty('--control-active-shadow', 'var(--glass-inset)')
  root.style.setProperty('--surface', glassSurface)
  root.style.setProperty('--surface-hover', glassSurfaceHover)
  root.style.setProperty('--surface-border', rgba(tint, Math.max(0.04, a.borderOpacity * 0.45)))
  root.style.setProperty('--card-bg', 'var(--surface)')
  root.style.setProperty('--card-hover', 'var(--surface-hover)')
  root.style.setProperty('--card-border', 'var(--surface-border)')
  root.style.setProperty('--card-shadow', '0 0 0 rgba(0, 0, 0, 0)')
  root.style.setProperty('--card-hover-shadow', '0 0 0 rgba(0, 0, 0, 0)')
}
