import { useEffect } from 'react'
import { useConfig } from '@/lib/useConfig'
import { applyAppearance } from '@/lib/appearance'
import { SettingsModal } from '@/newtab/components/SettingsModal'

/**
 * 扩展选项页：直接复用新标签页的设置浮窗（内嵌模式）。
 * 这样设置只有一处实现，新标签 ⚙ 与 chrome://extensions 选项入口完全一致。
 */
export function Options() {
  const { config, loading, update } = useConfig()

  useEffect(() => {
    document.documentElement.setAttribute('data-bg', 'gradient')
  }, [])
  useEffect(() => {
    if (config) applyAppearance(config.appearance)
  }, [config])
  useEffect(() => {
    if (config) document.documentElement.setAttribute('data-theme-preset', config.themePresetId)
  }, [config])

  // 主题
  useEffect(() => {
    if (!config) return
    const root = document.documentElement
    if (config.theme === 'system') {
      root.setAttribute('data-theme', window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    } else {
      root.setAttribute('data-theme', config.theme)
    }
  }, [config])

  if (loading || !config) {
    return <div className="options">加载中…</div>
  }

  return (
    <div className="app-bg">
      <SettingsModal config={config} onUpdate={update} onClose={() => {}} inline />
    </div>
  )
}
