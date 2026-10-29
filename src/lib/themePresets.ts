import type {
  AppConfig,
  AppearanceSettings,
  BackgroundConfig,
  ThemeMode,
  ThemePresetId,
} from './types'

export interface ThemePreset {
  id: ThemePresetId
  name: string
  description: string
  theme: ThemeMode
  appearance: AppearanceSettings
  background: BackgroundConfig
  preview: string[]
}

export const THEME_PRESET_ORDER: ThemePresetId[] = ['liquid-glass', 'soft-serenity']

export const THEME_PRESETS: Record<ThemePresetId, ThemePreset> = {
  'liquid-glass': {
    id: 'liquid-glass',
    name: 'Liquid Glass',
    description: 'Dark wallpaper, translucent panels, Apple-inspired glass.',
    theme: 'dark',
    appearance: {
      material: 'glass',
      accentColor: '#0a84ff',
      accentColor2: '#5e5ce6',
      biliColor: '#fb7299',
      liveColor: '#ff4d6d',
      panelTint: '#ffffff',
      glassOpacity: 0.14,
      glassHoverOpacity: 0.22,
      cardOpacity: 0.05,
      borderOpacity: 0.2,
      glassBlur: 30,
      radius: 24,
      shadowStrength: 0.4,
      saturation: 180,
      searchWidth: 660,
      contentWidth: 1280,
    },
    background: {
      mode: 'api',
      solidColor: '#0a0e1a',
      imageUrl: '',
      imageType: 'url',
      apiSourceId: 'bing',
      blur: 0,
      dim: 0.3,
    },
    preview: ['#0a0e1a', '#0a84ff', '#5e5ce6', '#fb7299'],
  },
  'soft-serenity': {
    id: 'soft-serenity',
    name: 'Soft Serenity',
    description: 'Light therapeutic palette with soft raised and inset surfaces.',
    theme: 'light',
    appearance: {
      material: 'soft',
      accentColor: '#7c9eb2',
      accentColor2: '#b8a9c9',
      biliColor: '#f0b7a4',
      liveColor: '#e57373',
      panelTint: '#f0f4f8',
      glassOpacity: 0.92,
      glassHoverOpacity: 0.98,
      cardOpacity: 0.72,
      borderOpacity: 0.16,
      glassBlur: 0,
      radius: 24,
      shadowStrength: 0.5,
      saturation: 100,
      searchWidth: 660,
      contentWidth: 1280,
    },
    background: {
      mode: 'solid',
      solidColor: '#f0f4f8',
      imageUrl: '',
      imageType: 'url',
      apiSourceId: 'bing',
      blur: 0,
      dim: 0,
    },
    preview: ['#f0f4f8', '#7c9eb2', '#b8a9c9', '#a8d5ba'],
  },
}

export function getThemePreset(id: ThemePresetId | undefined): ThemePreset {
  return THEME_PRESETS[id ?? 'liquid-glass'] ?? THEME_PRESETS['liquid-glass']
}

export function applyThemePreset(config: AppConfig, presetId: ThemePresetId): AppConfig {
  const preset = getThemePreset(presetId)
  return {
    ...config,
    themePresetId: preset.id,
    theme: preset.theme,
    appearance: { ...config.appearance, ...preset.appearance },
    background: { ...config.background, ...preset.background },
  }
}
