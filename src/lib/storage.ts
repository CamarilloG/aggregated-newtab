import type { AppConfig } from './types'
import { DEFAULT_CONFIG } from './defaults'
import { FEED_PLATFORM_ORDER, isFeedPlatformId } from './feedPlatforms'
import { localGet, localSet } from './localStore'

const KEY = 'config'
const AI_SECRETS_KEY = 'aiProviderSecrets'
type AISecrets = Record<string, string>
let cachedSecrets: AISecrets = {}

/**
 * 存储抽象：优先使用 chrome.storage.sync（随浏览器账号同步），
 * 在普通网页环境（如 `npm run dev` 调试）下回退到 localStorage，
 * 这样页面在扩展外也能正常加载，便于开发。
 */
const hasChromeSync = typeof chrome !== 'undefined' && !!chrome.storage?.sync

function mergeFeeds(partial: Partial<AppConfig> | null | undefined): AppConfig['feeds'] {
  const current = partial?.feeds
  const defaults = structuredClone(DEFAULT_CONFIG.feeds)
  const activePlatform = isFeedPlatformId(current?.activePlatform)
    ? current.activePlatform
    : defaults.activePlatform

  for (const id of FEED_PLATFORM_ORDER) {
    const existing = current?.platforms?.[id]
    defaults.platforms[id] = {
      ...defaults.platforms[id],
      ...existing,
      subscriptions: existing?.subscriptions ?? defaults.platforms[id].subscriptions,
    }
  }

  const legacyMids = partial?.bili?.subscribedMids ?? []
  if (!defaults.platforms.bilibili.subscriptions.length && legacyMids.length) {
    defaults.platforms.bilibili.subscriptions = legacyMids.map((mid) => ({
      id: mid,
      label: mid,
      enabled: true,
    }))
  }
  defaults.platforms.bilibili.onlySubscribed =
    current?.platforms?.bilibili?.onlySubscribed ?? partial?.bili?.onlySubscribed ?? defaults.platforms.bilibili.onlySubscribed

  return { ...defaults, activePlatform }
}

function mergeSearchEngines(partial: Partial<AppConfig> | null | undefined): AppConfig['searchEngines'] {
  const current = partial?.searchEngines ?? []
  const existingIds = new Set(current.map((engine) => engine.id))
  const missingDefaults = DEFAULT_CONFIG.searchEngines.filter((engine) => !existingIds.has(engine.id))
  return [...current, ...missingDefaults]
    .map((engine, index) => ({
      ...engine,
      enabled: engine.enabled ?? true,
      priority: Number.isFinite(engine.priority) ? engine.priority : index,
    }))
    .sort((a, b) => a.priority - b.priority)
}

function collectSecrets(config: AppConfig): AISecrets {
  return Object.fromEntries(config.ai.providers.map((provider) => [provider.id, provider.apiKey.trim()]).filter(([, key]) => key))
}

function stripSecrets(config: AppConfig): AppConfig {
  return {
    ...config,
    ai: {
      ...config.ai,
      providers: config.ai.providers.map((provider) => ({ ...provider, apiKey: '' })),
    },
  }
}

function mergeSecrets(config: AppConfig, secrets: AISecrets): AppConfig {
  return {
    ...config,
    ai: {
      ...config.ai,
      providers: config.ai.providers.map((provider) => ({ ...provider, apiKey: secrets[provider.id] ?? provider.apiKey })),
    },
  }
}

/** 合并组件实例：保留已存配置（顺序/启用/尺寸），追加新增的组件类型，剔除已下线类型。 */
function mergeWidgets(partial: Partial<AppConfig> | null | undefined): AppConfig['widgets'] {
  const current = partial?.widgets
  if (!current) return structuredClone(DEFAULT_CONFIG.widgets)
  const knownTypes = new Set(DEFAULT_CONFIG.widgets.map((w) => w.type))
  const cleaned = current.filter((w) => knownTypes.has(w.type))
  const have = new Set(cleaned.map((w) => w.type))
  const missing = DEFAULT_CONFIG.widgets.filter((w) => !have.has(w.type))
  return [...cleaned, ...missing]
}

function withDefaults(partial: Partial<AppConfig> | null | undefined): AppConfig {
  if (!partial) return structuredClone(DEFAULT_CONFIG)
  // 浅层合并 + 关键子结构兜底，保证版本升级后新增字段不为 undefined
  return {
    ...DEFAULT_CONFIG,
    ...partial,
    version: DEFAULT_CONFIG.version,
    appearance: { ...DEFAULT_CONFIG.appearance, ...partial.appearance },
    background: { ...DEFAULT_CONFIG.background, ...partial.background },
    searchEngines: mergeSearchEngines(partial),
    shortcuts: partial.shortcuts ?? DEFAULT_CONFIG.shortcuts,
    widgets: mergeWidgets(partial),
    todos: partial.todos ?? DEFAULT_CONFIG.todos,
    memo: partial.memo ?? DEFAULT_CONFIG.memo,
    weather: { ...DEFAULT_CONFIG.weather, ...partial.weather },
    rate: { ...DEFAULT_CONFIG.rate, ...partial.rate },
    countdown: { ...DEFAULT_CONFIG.countdown, ...partial.countdown },
    bili: { ...DEFAULT_CONFIG.bili, ...partial.bili },
    feeds: mergeFeeds(partial),
    ai: {
      ...DEFAULT_CONFIG.ai,
      ...partial.ai,
      providers: partial.ai?.providers ?? DEFAULT_CONFIG.ai.providers,
      models: partial.ai?.models ?? DEFAULT_CONFIG.ai.models,
    },
  }
}

export async function getConfig(): Promise<AppConfig> {
  cachedSecrets = await localGet<AISecrets>(AI_SECRETS_KEY, {})
  if (hasChromeSync) {
    const res = await chrome.storage.sync.get(KEY)
    const config = withDefaults(res[KEY] as Partial<AppConfig> | undefined)
    const legacySecrets = collectSecrets(config)
    if (Object.keys(legacySecrets).length) {
      cachedSecrets = { ...legacySecrets, ...cachedSecrets }
      await localSet(AI_SECRETS_KEY, cachedSecrets)
      await chrome.storage.sync.set({ [KEY]: stripSecrets(config) })
    }
    return mergeSecrets(config, cachedSecrets)
  }
  try {
    const raw = localStorage.getItem(KEY)
    const config = withDefaults(raw ? (JSON.parse(raw) as Partial<AppConfig>) : null)
    const legacySecrets = collectSecrets(config)
    if (Object.keys(legacySecrets).length) {
      cachedSecrets = { ...legacySecrets, ...cachedSecrets }
      await localSet(AI_SECRETS_KEY, cachedSecrets)
      localStorage.setItem(KEY, JSON.stringify(stripSecrets(config)))
    }
    return mergeSecrets(config, cachedSecrets)
  } catch {
    return mergeSecrets(structuredClone(DEFAULT_CONFIG), cachedSecrets)
  }
}

/**
 * 记录本页面刚写入的配置快照（序列化）。chrome.storage.onChanged 会把本页面
 * 自己的写入也回声回来；若不去重，订阅方每次自写都会用 withDefaults 重建整个
 * config（所有子对象换新引用），触发无关组件（如 B站动态）重新拉取。这里在写入
 * 前登记快照，收到相同回声时跳过，避免自写引发的重渲染 / 重拉取。
 */
const pendingSelfWrites = new Set<string>()

export async function setConfig(config: AppConfig): Promise<void> {
  cachedSecrets = collectSecrets(config)
  await localSet(AI_SECRETS_KEY, cachedSecrets)
  const persisted = stripSecrets(config)
  const raw = JSON.stringify(persisted)
  if (hasChromeSync) {
    // 登记为“自写回声”待消费；若集合异常增大（如写入值未变、onChanged 未触发）则清空兜底。
    if (pendingSelfWrites.size > 32) pendingSelfWrites.clear()
    pendingSelfWrites.add(raw)
    await chrome.storage.sync.set({ [KEY]: persisted })
    return
  }
  // localStorage 的 'storage' 事件不会在同一标签页触发，无需去重。
  localStorage.setItem(KEY, raw)
}

/** 局部更新：读取-合并-写回。 */
export async function patchConfig(patch: Partial<AppConfig>): Promise<AppConfig> {
  const current = await getConfig()
  const next = { ...current, ...patch }
  await setConfig(next)
  return next
}

type Unsubscribe = () => void

/** 订阅配置变化（跨页面：新标签页 ⇄ 设置页 实时同步）。 */
export function subscribe(listener: (config: AppConfig) => void): Unsubscribe {
  if (hasChromeSync) {
    const handler = (
      changes: { [k: string]: chrome.storage.StorageChange },
      area: string,
    ) => {
      if (area === 'sync' && changes[KEY]) {
        const nv = changes[KEY].newValue as Partial<AppConfig> | undefined
        // 跳过本页面自己写入的回声（避免自写触发整config重建 → 无关组件重拉取）。
        const raw = JSON.stringify(nv)
        if (pendingSelfWrites.has(raw)) {
          pendingSelfWrites.delete(raw)
          return
        }
        listener(mergeSecrets(withDefaults(nv), cachedSecrets))
      }
    }
    chrome.storage.onChanged.addListener(handler)
    return () => chrome.storage.onChanged.removeListener(handler)
  }
  const handler = (e: StorageEvent) => {
    if (e.key === KEY) listener(mergeSecrets(withDefaults(e.newValue ? JSON.parse(e.newValue) : null), cachedSecrets))
  }
  window.addEventListener('storage', handler)
  return () => window.removeEventListener('storage', handler)
}

/** 导出配置为格式化 JSON 字符串（备份 / 迁移）。 */
export async function exportConfig(): Promise<string> {
  return JSON.stringify(stripSecrets(await getConfig()), null, 2)
}

/** 从 JSON 字符串导入配置。 */
export async function importConfig(json: string): Promise<AppConfig> {
  const parsed = JSON.parse(json) as Partial<AppConfig>
  const next = withDefaults(parsed)
  await setConfig(next)
  return next
}
