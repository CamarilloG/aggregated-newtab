import { useEffect, useRef, useState } from 'react'
import type {
  AppConfig,
  AppearanceSettings,
  BackgroundConfig,
  BackgroundMode,
  FeedPlatformId,
  FeedPlatformSettings,
  MaterialMode,
  ThemeMode,
  ThemePresetId,
} from '@/lib/types'
import type { ModelCapability } from '@/lib/ai/types'
import { localSet } from '@/lib/localStore'
import { WALLPAPER_SOURCES, resolveWallpaper } from '@/lib/wallpaper'
import { geocodeCity } from '@/lib/weather'
import { COMMON_CURRENCIES, currencyLabel } from '@/lib/rate'
import { exportConfig, importConfig } from '@/lib/storage'
import { FEED_PLATFORM_META, FEED_PLATFORM_ORDER } from '@/lib/feedPlatforms'
import { THEME_PRESET_ORDER, THEME_PRESETS, applyThemePreset } from '@/lib/themePresets'

type UpdateConfig = (patch: Partial<AppConfig> | ((prev: AppConfig) => AppConfig)) => Promise<void>

type TabKey = 'appearance' | 'background' | 'search' | 'ai' | 'subscriptions' | 'widgets' | 'shortcuts' | 'data'
const TABS: { key: TabKey; label: string; icon: string }[] = [
  { key: 'appearance', label: '外观', icon: '🎨' },
  { key: 'background', label: '背景', icon: '🖼️' },
  { key: 'search', label: '搜索', icon: '🔎' },
  { key: 'ai', label: 'AI 模型', icon: '🤖' },
  { key: 'subscriptions', label: '订阅源', icon: '📡' },
  { key: 'widgets', label: '组件', icon: '🧩' },
  { key: 'shortcuts', label: '快捷入口', icon: '🔗' },
  { key: 'data', label: '数据', icon: '💾' },
]

const CAPS: ModelCapability[] = ['chat', 'embedding', 'image', 'tts']
const CAP_LABEL: Record<ModelCapability, string> = {
  chat: '对话',
  embedding: '向量',
  image: '生图',
  tts: '语音',
  stt: '识音',
}

function genId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`
}

type FeedInputState = Record<FeedPlatformId, { id: string; label: string }>

function emptyFeedInputs(): FeedInputState {
  return FEED_PLATFORM_ORDER.reduce((acc, id) => {
    acc[id] = { id: '', label: '' }
    return acc
  }, {} as FeedInputState)
}

interface Props {
  config: AppConfig
  onUpdate: UpdateConfig
  onClose: () => void
  /** 内嵌模式（设置页全屏渲染，无遮罩 / 关闭按钮） */
  inline?: boolean
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  suffix = '',
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  suffix?: string
  onChange: (value: number) => void
}) {
  const shown = suffix === '%' && max <= 1 ? Math.round(value * 100) : value
  return (
    <label className="setting-control">
      <span className="setting-label">
        <span>{label}</span>
        <b>
          {shown}
          {suffix}
        </b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="color-field">
      <span>{label}</span>
      <span className="color-input-wrap">
        <i style={{ background: value }} />
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      </span>
    </label>
  )
}

export function SettingsModal({ config, onUpdate, onClose, inline = false }: Props) {
  const [tab, setTab] = useState<TabKey>('appearance')
  const [status, setStatus] = useState('')
  const [cityInput, setCityInput] = useState(config.weather.city ?? '')
  const [scTitle, setScTitle] = useState('')
  const [scUrl, setScUrl] = useState('')
  const [feedInputs, setFeedInputs] = useState<FeedInputState>(() => emptyFeedInputs())
  const bgFileRef = useRef<HTMLInputElement>(null)
  const dataFileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (inline) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, inline])

  const flash = (m: string) => {
    setStatus(m)
    setTimeout(() => setStatus(''), 2200)
  }

  const a = config.appearance
  const updateAppearance = (patch: Partial<AppearanceSettings>) =>
    void onUpdate((prev) => ({ ...prev, appearance: { ...prev.appearance, ...patch } }))
  const updateBg = (patch: Partial<BackgroundConfig>) =>
    void onUpdate((prev) => ({ ...prev, background: { ...prev.background, ...patch } }))
  const setTheme = (theme: ThemeMode) => void onUpdate({ theme })
  const setPreset = (presetId: ThemePresetId) =>
    void onUpdate((prev) => applyThemePreset(prev, presetId))

  // ── 订阅源 ──
  const updateFeedPlatform = (id: FeedPlatformId, patch: Partial<FeedPlatformSettings>) =>
    void onUpdate((prev) => {
      const nextPlatform = { ...prev.feeds.platforms[id], ...patch }
      const base = {
        ...prev,
        feeds: {
          ...prev.feeds,
          platforms: {
            ...prev.feeds.platforms,
            [id]: nextPlatform,
          },
        },
      }
      if (id !== 'bilibili') return base
      return {
        ...base,
        bili: {
          ...prev.bili,
          onlySubscribed: nextPlatform.onlySubscribed,
          subscribedMids: nextPlatform.subscriptions.filter((s) => s.enabled).map((s) => s.id),
        },
      }
    })
  const setActiveFeedPlatform = (id: FeedPlatformId) =>
    void onUpdate((prev) => ({ ...prev, feeds: { ...prev.feeds, activePlatform: id } }))
  const setFeedInput = (id: FeedPlatformId, field: 'id' | 'label', value: string) =>
    setFeedInputs((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }))
  const addFeedSubscription = (id: FeedPlatformId) => {
    const input = feedInputs[id]
    const subId = input.id.trim()
    const label = input.label.trim() || subId
    if (!subId) return flash('请先填写订阅标识')
    const current = config.feeds.platforms[id].subscriptions
    if (current.some((s) => s.id === subId)) return flash('订阅标识已存在')
    updateFeedPlatform(id, { subscriptions: [...current, { id: subId, label, enabled: true }] })
    setFeedInputs((prev) => ({ ...prev, [id]: { id: '', label: '' } }))
    flash('已添加订阅标识')
  }
  const updateFeedSubscription = (id: FeedPlatformId, subId: string, patch: { enabled?: boolean; label?: string }) => {
    const current = config.feeds.platforms[id].subscriptions
    updateFeedPlatform(id, {
      subscriptions: current.map((sub) => (sub.id === subId ? { ...sub, ...patch } : sub)),
    })
  }
  const removeFeedSubscription = (id: FeedPlatformId, subId: string) =>
    updateFeedPlatform(id, {
      subscriptions: config.feeds.platforms[id].subscriptions.filter((sub) => sub.id !== subId),
    })

  // ── AI ──
  const updateProvider = (id: string, patch: Partial<(typeof config.ai.providers)[number]>) =>
    void onUpdate((prev) => ({ ...prev, ai: { ...prev.ai, providers: prev.ai.providers.map((p) => (p.id === id ? { ...p, ...patch } : p)) } }))
  const addProvider = () =>
    void onUpdate((prev) => ({
      ...prev,
      ai: { ...prev.ai, providers: [...prev.ai.providers, { id: genId('p'), name: '新提供方', kind: 'openai-compatible', baseUrl: 'https://', apiKey: '', enabled: true }] },
    }))
  const removeProvider = (id: string) =>
    void onUpdate((prev) => ({
      ...prev,
      ai: { ...prev.ai, providers: prev.ai.providers.filter((p) => p.id !== id), models: prev.ai.models.filter((m) => m.providerId !== id) },
    }))
  const updateModel = (id: string, patch: Partial<(typeof config.ai.models)[number]>) =>
    void onUpdate((prev) => ({ ...prev, ai: { ...prev.ai, models: prev.ai.models.map((m) => (m.id === id ? { ...m, ...patch } : m)) } }))
  const addModel = () => {
    const pid = config.ai.providers[0]?.id
    if (!pid) return flash('请先添加一个提供方')
    void onUpdate((prev) => ({
      ...prev,
      ai: { ...prev.ai, models: [...prev.ai.models, { id: genId('m'), providerId: pid, model: '', label: '新模型', capabilities: ['chat'] }] },
    }))
  }
  const removeModel = (id: string) =>
    void onUpdate((prev) => ({
      ...prev,
      ai: { ...prev.ai, models: prev.ai.models.filter((m) => m.id !== id), defaultChatModelId: prev.ai.defaultChatModelId === id ? undefined : prev.ai.defaultChatModelId },
    }))
  const toggleCap = (id: string, cap: ModelCapability) => {
    const m = config.ai.models.find((x) => x.id === id)
    if (!m) return
    const set = new Set(m.capabilities)
    set.has(cap) ? set.delete(cap) : set.add(cap)
    updateModel(id, { capabilities: [...set] })
  }
  const setDefaultChat = (id: string) => void onUpdate((prev) => ({ ...prev, ai: { ...prev.ai, defaultChatModelId: id } }))

  // ── 搜索 ──
  const updateSearchEngine = (id: string, patch: Partial<(typeof config.searchEngines)[number]>) =>
    void onUpdate((prev) => ({
      ...prev,
      searchMode: id === prev.searchEngineId && patch.enabled === false ? 'aggregate' : prev.searchMode,
      searchEngines: prev.searchEngines.map((engine) => engine.id === id ? { ...engine, ...patch } : engine),
    }))
  const moveSearchEngine = (id: string, direction: -1 | 1) =>
    void onUpdate((prev) => {
      const ordered = [...prev.searchEngines].sort((a, b) => a.priority - b.priority)
      const index = ordered.findIndex((engine) => engine.id === id)
      const target = index + direction
      if (index < 0 || target < 0 || target >= ordered.length) return prev
      ;[ordered[index], ordered[target]] = [ordered[target], ordered[index]]
      return { ...prev, searchEngines: ordered.map((engine, priority) => ({ ...engine, priority })) }
    })

  // ── 背景 ──
  const onUploadBg = (file: File) => {
    if (file.size > 4 * 1024 * 1024) return flash('图片过大（请小于 4MB）')
    const reader = new FileReader()
    reader.onload = async () => {
      await localSet('bgUpload', reader.result as string)
      updateBg({ mode: 'image', imageType: 'upload' })
      flash('已设置自定义背景')
    }
    reader.readAsDataURL(file)
  }
  const reshuffle = async () => {
    try {
      const url = await resolveWallpaper(config.background.apiSourceId)
      await localSet('bgCache', { sourceId: config.background.apiSourceId, url, ts: Date.now(), day: new Date().toISOString().slice(0, 10) })
      flash('已更换（新标签页生效）')
    } catch {
      flash('获取失败：网络或 CORS 限制')
    }
  }

  // ── 天气 / 汇率 ──
  const saveCity = async () => {
    const c = cityInput.trim()
    if (!c) {
      void onUpdate((p) => ({ ...p, weather: {} }))
      return flash('已清除天气城市')
    }
    try {
      const geo = await geocodeCity(c)
      if (!geo) return flash('找不到该城市')
      void onUpdate((p) => ({ ...p, weather: { city: geo.name, lat: geo.lat, lon: geo.lon } }))
      flash(`已设置：${geo.name}`)
    } catch {
      flash('地理编码失败（网络）')
    }
  }
  const locate = () => {
    if (!navigator.geolocation) return flash('浏览器不支持定位')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void onUpdate((p) => ({ ...p, weather: { lat: pos.coords.latitude, lon: pos.coords.longitude, city: '我的位置' } }))
        flash('已用定位设置坐标')
      },
      () => flash('定位失败或被拒绝'),
    )
  }
  const setRateBase = (base: string) =>
    void onUpdate((p) => ({ ...p, rate: { ...p.rate, base, targets: p.rate.targets.filter((t) => t !== base) } }))
  const toggleRateTarget = (code: string) =>
    void onUpdate((p) => {
      const set = new Set(p.rate.targets)
      set.has(code) ? set.delete(code) : set.add(code)
      return { ...p, rate: { ...p.rate, targets: [...set] } }
    })

  // ── 快捷入口 ──
  const addShortcut = () => {
    const t = scTitle.trim()
    let u = scUrl.trim()
    if (!t || !u) return
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`
    void onUpdate((p) => ({ ...p, shortcuts: [...p.shortcuts, { id: genId('s'), title: t, url: u }] }))
    setScTitle('')
    setScUrl('')
    flash('已添加快捷入口')
  }
  const removeShortcut = (id: string) => void onUpdate((p) => ({ ...p, shortcuts: p.shortcuts.filter((s) => s.id !== id) }))

  // ── 数据 ──
  const doExport = async () => {
    const json = await exportConfig()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'aggregated-newtab-config.json'
    link.click()
    URL.revokeObjectURL(url)
    flash('已导出配置')
  }
  const doImport = async (file: File) => {
    try {
      await importConfig(await file.text())
      flash('已导入配置')
    } catch {
      flash('导入失败：JSON 解析错误')
    }
  }
  const resetAppearance = () =>
    void onUpdate((prev) => applyThemePreset(prev, prev.themePresetId))

  const modelLabel = (id?: string) => config.ai.models.find((x) => x.id === id)?.label ?? '未设置'

  const body = (
    <>
      <nav className="settings-tabs">
        {TABS.map((t) => (
          <button key={t.key} className={`settings-tab${tab === t.key ? ' on' : ''}`} onClick={() => setTab(t.key)}>
            <span className="st-ico">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>

      <div className="settings-body">
        {tab === 'appearance' && (
          <>
            <section className="settings-section">
              <div className="settings-section-title">主题预设</div>
              <div className="theme-preset-grid">
                {THEME_PRESET_ORDER.map((presetId) => {
                  const preset = THEME_PRESETS[presetId]
                  const on = config.themePresetId === presetId
                  return (
                    <button
                      key={preset.id}
                      className={`theme-preset-card${on ? ' on' : ''}`}
                      onClick={() => setPreset(preset.id)}
                    >
                      <span className="theme-preset-swatches">
                        {preset.preview.map((color) => (
                          <i key={color} style={{ background: color }} />
                        ))}
                      </span>
                      <span className="theme-preset-copy">
                        <b>{preset.name}</b>
                        <small>{preset.description}</small>
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="set-hint theme-preset-hint">
                切换预设会批量应用外观、明暗模式和背景；下方颜色、透明度、圆角与阴影仍可继续微调。
              </p>
            </section>
            <section className="settings-section">
              <div className="settings-section-title">主题</div>
              <div className="segmented">
                {(['dark', 'light', 'system'] as ThemeMode[]).map((th) => (
                  <button key={th} className={config.theme === th ? 'on' : ''} onClick={() => setTheme(th)}>
                    {th === 'dark' ? '深色' : th === 'light' ? '浅色' : '系统'}
                  </button>
                ))}
              </div>
            </section>
            <section className="settings-section">
              <div className="settings-section-title">颜色</div>
              <div className="color-grid">
                <ColorField label="主色" value={a.accentColor} onChange={(v) => updateAppearance({ accentColor: v })} />
                <ColorField label="辅色" value={a.accentColor2} onChange={(v) => updateAppearance({ accentColor2: v })} />
                <ColorField label="动态色" value={a.biliColor} onChange={(v) => updateAppearance({ biliColor: v })} />
                <ColorField label="直播色" value={a.liveColor} onChange={(v) => updateAppearance({ liveColor: v })} />
                <ColorField label="玻璃底色" value={a.panelTint} onChange={(v) => updateAppearance({ panelTint: v })} />
              </div>
            </section>
            <section className="settings-section">
              <div className="settings-section-title">材质</div>
              <div className="segmented material-segmented">
                {(['glass', 'soft'] as MaterialMode[]).map((mode) => (
                  <button key={mode} className={a.material === mode ? 'on' : ''} onClick={() => updateAppearance({ material: mode })}>
                    {mode === 'glass' ? '玻璃' : '柔软'}
                  </button>
                ))}
              </div>
              <div className="setting-grid">
                <Slider label="透明度" value={a.glassOpacity} min={0.04} max={1} step={0.01} suffix="%" onChange={(v) => updateAppearance({ glassOpacity: v })} />
                <Slider label="悬停亮度" value={a.glassHoverOpacity} min={0.06} max={1} step={0.01} suffix="%" onChange={(v) => updateAppearance({ glassHoverOpacity: v })} />
                <Slider label="卡片透明度" value={a.cardOpacity} min={0} max={0.95} step={0.01} suffix="%" onChange={(v) => updateAppearance({ cardOpacity: v })} />
                <Slider label="边框强度" value={a.borderOpacity} min={0.04} max={0.8} step={0.01} suffix="%" onChange={(v) => updateAppearance({ borderOpacity: v })} />
                <Slider label="玻璃模糊" value={a.glassBlur} min={0} max={48} step={1} suffix="px" onChange={(v) => updateAppearance({ glassBlur: v })} />
                <Slider label="色彩饱和" value={a.saturation} min={80} max={240} step={5} suffix="%" onChange={(v) => updateAppearance({ saturation: v })} />
              </div>
            </section>
            <section className="settings-section">
              <div className="settings-section-title">布局</div>
              <div className="setting-grid">
                <Slider label="圆角" value={a.radius} min={10} max={36} step={1} suffix="px" onChange={(v) => updateAppearance({ radius: v })} />
                <Slider label="阴影" value={a.shadowStrength} min={0} max={0.7} step={0.01} suffix="%" onChange={(v) => updateAppearance({ shadowStrength: v })} />
                <Slider label="搜索宽度" value={a.searchWidth} min={520} max={860} step={10} suffix="px" onChange={(v) => updateAppearance({ searchWidth: v })} />
                <Slider label="内容宽度" value={a.contentWidth} min={1080} max={1500} step={10} suffix="px" onChange={(v) => updateAppearance({ contentWidth: v })} />
              </div>
              <div style={{ marginTop: 12 }}>
                <button className="settings-btn" onClick={resetAppearance}>恢复当前主题默认</button>
              </div>
            </section>
          </>
        )}

        {tab === 'background' && (
          <>
            <section className="settings-section">
              <div className="settings-section-title">背景模式</div>
              <div className="segmented">
                {(['gradient', 'solid', 'image', 'api'] as BackgroundMode[]).map((m) => (
                  <button key={m} className={config.background.mode === m ? 'on' : ''} onClick={() => updateBg({ mode: m })}>
                    {m === 'gradient' ? '渐变' : m === 'solid' ? '纯色' : m === 'image' ? '图片' : '在线'}
                  </button>
                ))}
              </div>

              {config.background.mode === 'solid' && (
                <div className="set-field" style={{ marginTop: 14 }}>
                  <span className="lbl">颜色</span>
                  <input type="color" value={config.background.solidColor} onChange={(e) => updateBg({ solidColor: e.target.value })} style={{ width: 60, height: 38, padding: 4 }} />
                </div>
              )}

              {config.background.mode === 'image' && (
                <div style={{ marginTop: 14 }}>
                  <div className="row">
                    <button className={`set-btn${config.background.imageType === 'url' ? ' primary' : ''}`} onClick={() => updateBg({ imageType: 'url' })}>图片 URL</button>
                    <button className="set-btn" onClick={() => bgFileRef.current?.click()}>上传图片</button>
                    <input ref={bgFileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onUploadBg(f); e.target.value = '' }} />
                  </div>
                  {config.background.imageType === 'url' && (
                    <div className="set-field" style={{ marginTop: 10 }}>
                      <span className="lbl">图片 URL</span>
                      <input value={config.background.imageUrl} onChange={(e) => updateBg({ imageUrl: e.target.value })} placeholder="https://…/wallpaper.jpg" />
                    </div>
                  )}
                  {config.background.imageType === 'upload' && <p className="set-hint">已使用上传图片（存于本地，不随账号同步）。</p>}
                </div>
              )}

              {config.background.mode === 'api' && (
                <div style={{ marginTop: 14 }}>
                  {WALLPAPER_SOURCES.map((s) => (
                    <label key={s.id} className="list-row" style={{ cursor: 'pointer' }}>
                      <input type="radio" name="wp" checked={config.background.apiSourceId === s.id} onChange={() => updateBg({ apiSourceId: s.id })} />
                      <span style={{ flex: 1 }}>{s.name}<span className="faint"> · {s.desc}</span></span>
                    </label>
                  ))}
                  <div className="row" style={{ marginTop: 10 }}>
                    <button className="set-btn" onClick={reshuffle}>换一张</button>
                  </div>
                </div>
              )}
            </section>

            {(config.background.mode === 'image' || config.background.mode === 'api') && (
              <section className="settings-section">
                <div className="settings-section-title">可读性</div>
                <div className="setting-grid">
                  <Slider label="背景压暗" value={config.background.dim} min={0} max={0.7} step={0.02} suffix="%" onChange={(v) => updateBg({ dim: v })} />
                  <Slider label="背景模糊" value={config.background.blur} min={0} max={30} step={1} suffix="px" onChange={(v) => updateBg({ blur: v })} />
                </div>
              </section>
            )}
          </>
        )}

        {tab === 'search' && (
          <>
            <section className="settings-section">
              <div className="settings-section-title">默认检索方式</div>
              <p className="set-hint">综合模式会并行搜索所有启用引擎并合并去重；也可以固定使用一个引擎。</p>
              <div className="row">
                <select
                  value={config.searchMode === 'aggregate' ? 'aggregate' : config.searchEngineId}
                  onChange={(event) => {
                    const value = event.target.value
                    if (value === 'aggregate') void onUpdate({ searchMode: 'aggregate' })
                    else void onUpdate({ searchMode: 'single', searchEngineId: value })
                  }}
                >
                  <option value="aggregate">综合搜索</option>
                  {config.searchEngines.filter((engine) => engine.enabled).map((engine) => (
                    <option value={engine.id} key={engine.id}>{engine.name}</option>
                  ))}
                </select>
                <label className="mini-toggle">
                  <input type="checkbox" checked={config.aiSearchSummaryEnabled} onChange={(event) => void onUpdate({ aiSearchSummaryEnabled: event.target.checked })} />
                  自动 AI 总结
                </label>
              </div>
            </section>
            <section className="settings-section">
              <div className="settings-section-title">搜索引擎</div>
              <p className="set-hint">调整综合搜索的启用范围和结果融合顺序。至少保留一个引擎。</p>
              <div className="search-engine-settings">
                {[...config.searchEngines].sort((a, b) => a.priority - b.priority).map((engine, index, ordered) => {
                  const enabledCount = config.searchEngines.filter((item) => item.enabled).length
                  return (
                    <div className="provider-card" key={engine.id}>
                      <div className="row">
                        <b>{engine.name}</b>
                        <span className="faint grow">{engine.urlTemplate}</span>
                        <button className="set-mini" disabled={index === 0} onClick={() => moveSearchEngine(engine.id, -1)} aria-label={`上移 ${engine.name}`}>↑</button>
                        <button className="set-mini" disabled={index === ordered.length - 1} onClick={() => moveSearchEngine(engine.id, 1)} aria-label={`下移 ${engine.name}`}>↓</button>
                        <label className="mini-toggle">
                          <input
                            type="checkbox"
                            checked={engine.enabled}
                            disabled={engine.enabled && enabledCount === 1}
                            onChange={(event) => updateSearchEngine(engine.id, { enabled: event.target.checked })}
                          />启用
                        </label>
                      </div>
                    </div>
                  )
                })}
              </div>
              <p className="set-hint">搜索需要读取结果页，因此扩展保留全部网站访问权限；后台会拒绝本机、私网和非标准端口地址。</p>
            </section>
          </>
        )}

        {tab === 'ai' && (
          <>
            <section className="settings-section">
              <div className="settings-section-title">提供方</div>
              <p className="set-hint">统一 OpenAI 兼容协议，填 Base URL 与 API Key。Key 仅保存在当前设备，不随浏览器账号同步。</p>
              {config.ai.providers.map((p) => (
                <div className="provider-card" key={p.id}>
                  <div className="row">
                    <input className="grow" value={p.name} onChange={(e) => updateProvider(p.id, { name: e.target.value })} placeholder="提供方名称" />
                    <label className="mini-toggle">
                      <input type="checkbox" checked={p.enabled} onChange={(e) => updateProvider(p.id, { enabled: e.target.checked })} />启用
                    </label>
                    <button className="set-mini danger" onClick={() => removeProvider(p.id)}>删除</button>
                  </div>
                  <div className="set-field">
                    <span className="lbl">Base URL</span>
                    <input value={p.baseUrl} onChange={(e) => updateProvider(p.id, { baseUrl: e.target.value })} placeholder="https://api.example.com/v1" />
                  </div>
                  <div className="set-field">
                    <span className="lbl">API Key</span>
                    <input type="password" value={p.apiKey} onChange={(e) => updateProvider(p.id, { apiKey: e.target.value })} placeholder="sk-..." autoComplete="off" />
                  </div>
                </div>
              ))}
              <button className="set-btn" onClick={addProvider}>+ 添加提供方</button>
            </section>

            <section className="settings-section">
              <div className="settings-section-title">模型</div>
              <p className="set-hint">绑定提供方并标注能力；勾「默认」决定 AI 搜索用哪个对话模型。当前：{modelLabel(config.ai.defaultChatModelId)}</p>
              {config.ai.models.map((m) => (
                <div className="model-card" key={m.id}>
                  <div className="row">
                    <input className="w120" value={m.label} onChange={(e) => updateModel(m.id, { label: e.target.value })} placeholder="显示名" />
                    <input className="grow" value={m.model} onChange={(e) => updateModel(m.id, { model: e.target.value })} placeholder="模型名 如 deepseek-chat" />
                    <select value={m.providerId} onChange={(e) => updateModel(m.id, { providerId: e.target.value })}>
                      {config.ai.providers.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <button className="set-mini danger" onClick={() => removeModel(m.id)}>删除</button>
                  </div>
                  <div className="row" style={{ marginTop: 8 }}>
                    {CAPS.map((c) => (
                      <button key={c} className={`chip-toggle${m.capabilities.includes(c) ? ' on' : ''}`} onClick={() => toggleCap(m.id, c)}>
                        {CAP_LABEL[c]}
                      </button>
                    ))}
                    <label className="mini-toggle" style={{ marginLeft: 'auto' }}>
                      <input type="radio" name="defChat" checked={config.ai.defaultChatModelId === m.id} disabled={!m.capabilities.includes('chat')} onChange={() => setDefaultChat(m.id)} />默认对话
                    </label>
                  </div>
                </div>
              ))}
              <button className="set-btn" onClick={addModel}>+ 添加模型</button>
            </section>
          </>
        )}

        {tab === 'subscriptions' && (
          <>
            <section className="settings-section">
              <div className="settings-section-title">平台动态源</div>
              <p className="set-hint">所有平台均按浏览器网页登录态同步设计；先在这里配置平台差异，后续适配器会直接复用这些订阅标识。</p>
              <div className="feed-settings-list">
                {FEED_PLATFORM_ORDER.map((id) => {
                  const meta = FEED_PLATFORM_META[id]
                  const source = config.feeds.platforms[id]
                  const input = feedInputs[id]
                  const active = config.feeds.activePlatform === id
                  return (
                    <div className="feed-source-card" key={id} style={{ ['--platform-color' as string]: meta.color }}>
                      <div className="feed-source-head">
                        <div>
                          <b>{meta.label}</b>
                          <span>{meta.stage === 'live' ? '已接入真实同步' : '已完成调研建档'}</span>
                        </div>
                        <div className="row compact">
                          <button className={`chip-toggle${source.enabled ? ' on' : ''}`} onClick={() => updateFeedPlatform(id, { enabled: !source.enabled })}>
                            {source.enabled ? '已启用' : '未启用'}
                          </button>
                          <button className={`chip-toggle${active ? ' on' : ''}`} onClick={() => setActiveFeedPlatform(id)}>
                            {active ? '当前展示' : '设为展示'}
                          </button>
                          <button className="set-mini" onClick={() => window.open(meta.loginUrl, '_blank')}>登录</button>
                        </div>
                      </div>

                      <p className="set-hint">{meta.strategy}</p>
                      <div className="feed-param-grid">
                        <label className="set-field">
                          <span className="lbl">同步方式</span>
                          <input value="浏览器登录态" readOnly />
                        </label>
                        <label className="set-field">
                          <span className="lbl">刷新间隔（分钟）</span>
                          <input type="number" min={5} max={240} value={source.refreshMinutes} onChange={(e) => updateFeedPlatform(id, { refreshMinutes: Number(e.target.value) || 30 })} />
                        </label>
                        <label className="set-field">
                          <span className="lbl">最大条数</span>
                          <input type="number" min={5} max={100} value={source.maxItems} onChange={(e) => updateFeedPlatform(id, { maxItems: Number(e.target.value) || 30 })} />
                        </label>
                        <label className="mini-toggle feed-only-sub">
                          <input type="checkbox" checked={source.onlySubscribed} onChange={(e) => updateFeedPlatform(id, { onlySubscribed: e.target.checked })} />
                          仅看订阅清单
                        </label>
                      </div>

                      <div className="feed-sub-editor">
                        <div className="set-field">
                          <span className="lbl">{meta.subscriptionLabel}</span>
                          <input value={input.id} onChange={(e) => setFeedInput(id, 'id', e.target.value)} placeholder={meta.identifierHint} onKeyDown={(e) => e.key === 'Enter' && addFeedSubscription(id)} />
                        </div>
                        <div className="set-field">
                          <span className="lbl">显示名</span>
                          <input value={input.label} onChange={(e) => setFeedInput(id, 'label', e.target.value)} placeholder="可选" onKeyDown={(e) => e.key === 'Enter' && addFeedSubscription(id)} />
                        </div>
                        <button className="set-btn primary" onClick={() => addFeedSubscription(id)}>添加</button>
                      </div>

                      {source.subscriptions.length > 0 ? (
                        <div className="feed-sub-list">
                          {source.subscriptions.map((sub) => (
                            <div className="feed-sub-item" key={sub.id}>
                              <label className="mini-toggle">
                                <input type="checkbox" checked={sub.enabled} onChange={(e) => updateFeedSubscription(id, sub.id, { enabled: e.target.checked })} />
                                <span>{sub.label}</span>
                              </label>
                              <span className="faint url-ellipsis">{sub.id}</span>
                              <button className="set-mini danger" onClick={() => removeFeedSubscription(id, sub.id)}>删除</button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="set-hint">尚未添加订阅标识。{id === 'bilibili' ? '也可以在新标签页“订阅”里从关注 UP 列表勾选。' : '可先手动添加，等待同步适配器接入。'}</p>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          </>
        )}

        {tab === 'widgets' && (
          <>
            <section className="settings-section">
              <div className="settings-section-title">⛅ 天气</div>
              <p className="set-hint">Open-Meteo（免 Key）。设置城市或使用浏览器定位。</p>
              <div className="row">
                <input className="grow" value={cityInput} onChange={(e) => setCityInput(e.target.value)} placeholder="如 北京 / Tokyo" onKeyDown={(e) => e.key === 'Enter' && void saveCity()} />
                <button className="set-btn primary" onClick={() => void saveCity()}>保存</button>
                <button className="set-btn" onClick={locate}>用定位</button>
              </div>
              {config.weather.lat != null && (
                <p className="set-hint" style={{ marginTop: 8 }}>当前：{config.weather.city ?? '坐标'}（{config.weather.lat?.toFixed(2)}, {config.weather.lon?.toFixed(2)}）</p>
              )}
            </section>

            <section className="settings-section">
              <div className="settings-section-title">💱 汇率</div>
              <p className="set-hint">open.er-api.com（免 Key）。基准与目标货币。</p>
              <div className="set-field" style={{ maxWidth: 220 }}>
                <span className="lbl">基准货币</span>
                <select value={config.rate.base} onChange={(e) => setRateBase(e.target.value)}>
                  {COMMON_CURRENCIES.map((c) => (
                    <option key={c} value={c}>{c} · {currencyLabel(c)}</option>
                  ))}
                </select>
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                {COMMON_CURRENCIES.filter((c) => c !== config.rate.base).map((c) => (
                  <button key={c} className={`chip-toggle${config.rate.targets.includes(c) ? ' on' : ''}`} onClick={() => toggleRateTarget(c)}>{c}</button>
                ))}
              </div>
            </section>
            <p className="set-hint">提示：备忘 / 汇率等磁贴可在新标签页小组件区「管理」里启用、排序。</p>
          </>
        )}

        {tab === 'shortcuts' && (
          <section className="settings-section">
            <div className="settings-section-title">快捷入口</div>
            <p className="set-hint">共 {config.shortcuts.length} 个。也可在新标签页点 ✎ 拖拽排序 / 自定义图标。</p>
            {config.shortcuts.map((s) => (
              <div className="list-row" key={s.id}>
                <span style={{ flex: 1 }}>{s.title}</span>
                <span className="faint url-ellipsis">{s.url}</span>
                <button className="set-mini danger" onClick={() => removeShortcut(s.id)}>删除</button>
              </div>
            ))}
            <div className="row" style={{ marginTop: 12 }}>
              <input className="w120" value={scTitle} onChange={(e) => setScTitle(e.target.value)} placeholder="名称" />
              <input className="grow" value={scUrl} onChange={(e) => setScUrl(e.target.value)} placeholder="网址" onKeyDown={(e) => e.key === 'Enter' && addShortcut()} />
              <button className="set-btn primary" onClick={addShortcut}>添加</button>
            </div>
          </section>
        )}

        {tab === 'data' && (
          <section className="settings-section">
            <div className="settings-section-title">数据</div>
            <p className="set-hint">导出全部配置为 JSON 备份，或从备份导入（覆盖当前配置）。</p>
            <div className="row">
              <button className="set-btn primary" onClick={doExport}>导出配置</button>
              <button className="set-btn" onClick={() => dataFileRef.current?.click()}>导入配置</button>
              <input ref={dataFileRef} type="file" accept="application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void doImport(f); e.target.value = '' }} />
            </div>
          </section>
        )}
      </div>
    </>
  )

  const card = (
    <section className={`settings-modal lg lg-strong${inline ? ' inline' : ''}`} role="dialog" aria-modal={!inline} aria-label="设置">
      <header className="settings-head">
        <h2>设置</h2>
        <div className="settings-head-right">
          <span className="settings-status">{status}</span>
          {!inline && (
            <button className="modal-icon" type="button" onClick={onClose} title="关闭">×</button>
          )}
        </div>
      </header>
      <div className="settings-main">{body}</div>
    </section>
  )

  if (inline) return card

  return (
    <div className="settings-scrim" onMouseDown={(e) => e.currentTarget === e.target && onClose()}>
      {card}
    </div>
  )
}
