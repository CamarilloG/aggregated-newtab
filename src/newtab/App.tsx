import { useEffect, useState } from 'react'
import './newtab.css'
import { useConfig } from '@/lib/useConfig'
import { TopBar } from './components/TopBar'
import { AISearchBar } from './components/AISearchBar'
import { ShortcutsGrid } from './components/ShortcutsGrid'
import { BiliFeed } from './components/BiliFeed'
import { WidgetsArea } from './components/WidgetsArea'
import { BackgroundLayer, refreshWallpaper } from './components/BackgroundLayer'
import { SettingsModal } from './components/SettingsModal'
import { applyAppearance } from '@/lib/appearance'
import type { FeedSettings } from '@/lib/types'

export function App() {
  const { config, loading, update } = useConfig()
  const [settingsOpen, setSettingsOpen] = useState(false)

  // 应用主题（system 时跟随媒体查询）
  useEffect(() => {
    if (!config) return
    const root = document.documentElement
    if (config.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      const apply = () => root.setAttribute('data-theme', mq.matches ? 'dark' : 'light')
      apply()
      mq.addEventListener('change', apply)
      return () => mq.removeEventListener('change', apply)
    }
    root.setAttribute('data-theme', config.theme)
  }, [config])

  // 打开新标签页即清除"新动态"角标
  useEffect(() => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
      try {
        chrome.runtime.sendMessage({ type: 'bili:seen' })
      } catch {
        /* ignore */
      }
    }
  }, [])

  useEffect(() => {
    if (config) applyAppearance(config.appearance)
  }, [config])

  useEffect(() => {
    if (!config) return
    document.documentElement.setAttribute('data-theme-preset', config.themePresetId)
  }, [config])

  const updateFeeds = (patch: Partial<FeedSettings> | ((prev: FeedSettings) => FeedSettings)) =>
    update((prev) => {
      const nextFeeds = typeof patch === 'function' ? patch(prev.feeds) : { ...prev.feeds, ...patch }
      const biliSource = nextFeeds.platforms.bilibili
      return {
        ...prev,
        feeds: nextFeeds,
        bili: {
          ...prev.bili,
          onlySubscribed: biliSource.onlySubscribed,
          subscribedMids: biliSource.subscriptions.filter((s) => s.enabled).map((s) => s.id),
        },
      }
    })

  if (loading || !config) {
    return (
      <div className="app-bg">
        <div className="layout">
          <div className="empty">加载中…</div>
        </div>
      </div>
    )
  }

  return (
    <div className="app-bg">
      <BackgroundLayer bg={config.background} />
      <div className="layout">
        <TopBar onOpenSettings={() => setSettingsOpen(true)} />

        {/* 顶部一小条：AI 搜索 + 图标快捷入口 */}
        <div className="top-strip">
          <AISearchBar config={config} onUpdate={update} />
          <ShortcutsGrid
            shortcuts={config.shortcuts}
            onChange={(s) => update((prev) => ({ ...prev, shortcuts: s }))}
          />
        </div>

        {/* 主区：动态(最大) | 小组件(其次) */}
        <div className="main-grid">
          <BiliFeed
            bili={config.bili}
            onUpdateBili={(patch) =>
              update((prev) => {
                const nextBili = { ...prev.bili, ...patch }
                const existingSubs = prev.feeds.platforms.bilibili.subscriptions
                const nextBiliSource = {
                  ...prev.feeds.platforms.bilibili,
                  onlySubscribed: nextBili.onlySubscribed,
                  subscriptions: nextBili.subscribedMids.map((mid) => {
                    const existing = existingSubs.find((s) => s.id === mid)
                    return existing ?? { id: mid, label: mid, enabled: true }
                  }),
                }
                return {
                  ...prev,
                  bili: nextBili,
                  feeds: {
                    ...prev.feeds,
                    platforms: { ...prev.feeds.platforms, bilibili: nextBiliSource },
                  },
                }
              })
            }
            feeds={config.feeds}
            onUpdateFeeds={updateFeeds}
          />
          <WidgetsArea config={config} update={update} />
        </div>
      </div>

      {config.background.mode === 'api' && (
        <button className="bg-refresh icon-btn" onClick={refreshWallpaper} title="换背景">
          ⟳
        </button>
      )}
      {settingsOpen && (
        <SettingsModal config={config} onUpdate={update} onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  )
}
