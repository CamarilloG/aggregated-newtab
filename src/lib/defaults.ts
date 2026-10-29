import type { AppConfig, FeedPlatformId, FeedPlatformSettings } from './types'
import { THEME_PRESETS } from './themePresets'

export const CONFIG_VERSION = 5

const defaultFeedPlatform = (overrides: Partial<FeedPlatformSettings> = {}): FeedPlatformSettings => ({
  enabled: true,
  syncMode: 'browser',
  onlySubscribed: false,
  refreshMinutes: 30,
  maxItems: 30,
  subscriptions: [],
  ...overrides,
})

const FEED_PLATFORM_DEFAULTS: Record<FeedPlatformId, FeedPlatformSettings> = {
  bilibili: defaultFeedPlatform(),
  douyu: defaultFeedPlatform({ enabled: false, onlySubscribed: true }),
  huya: defaultFeedPlatform({ enabled: false, onlySubscribed: true }),
  youtube: defaultFeedPlatform({ enabled: false, onlySubscribed: true }),
  x: defaultFeedPlatform({ enabled: false, onlySubscribed: true }),
  zhihu: defaultFeedPlatform({ enabled: false, onlySubscribed: true }),
}

/** 默认配置：首次安装或读取失败时使用。 */
export const DEFAULT_CONFIG: AppConfig = {
  version: CONFIG_VERSION,
  theme: 'dark',
  themePresetId: 'liquid-glass',
  appearance: { ...THEME_PRESETS['liquid-glass'].appearance },
  background: { ...THEME_PRESETS['liquid-glass'].background },
  searchEngineId: 'bing',
  searchMode: 'aggregate',
  aiSearchSummaryEnabled: true,
  searchEngines: [
    { id: 'google', name: 'Google', urlTemplate: 'https://www.google.com/search?q=%s', enabled: true, priority: 1 },
    { id: 'bing', name: 'Bing', urlTemplate: 'https://www.bing.com/search?q=%s', enabled: true, priority: 0 },
    { id: 'baidu', name: '百度', urlTemplate: 'https://www.baidu.com/s?wd=%s', enabled: true, priority: 2 },
  ],
  shortcuts: [
    { id: 'github', title: 'GitHub', url: 'https://github.com' },
    { id: 'bilibili', title: '哔哩哔哩', url: 'https://www.bilibili.com' },
    { id: 'youtube', title: 'YouTube', url: 'https://www.youtube.com' },
    { id: 'zhihu', title: '知乎', url: 'https://www.zhihu.com' },
    { id: 'gmail', title: 'Gmail', url: 'https://mail.google.com' },
    { id: 'chatgpt', title: 'ChatGPT', url: 'https://chat.openai.com' },
  ],
  widgets: [
    { id: 'clock', type: 'clock', enabled: true, size: 'medium' },
    { id: 'weather', type: 'weather', enabled: true, size: 'small' },
    { id: 'todo', type: 'todo', enabled: true, size: 'large' },
    { id: 'memo', type: 'memo', enabled: false, size: 'medium' },
    { id: 'rate', type: 'rate', enabled: false, size: 'medium' },
    { id: 'calendar', type: 'calendar', enabled: false, size: 'small' },
    { id: 'countdown', type: 'countdown', enabled: false, size: 'small' },
    { id: 'hitokoto', type: 'hitokoto', enabled: false, size: 'medium' },
    { id: 'pomodoro', type: 'pomodoro', enabled: false, size: 'small' },
    { id: 'habit', type: 'habit', enabled: false, size: 'medium' },
      { id: 'toolbox', type: 'toolbox', enabled: true, size: 'large' },
      { id: 'qrcode', type: 'qrcode', enabled: false, size: 'medium' },
      { id: 'color', type: 'color', enabled: false, size: 'medium' },
      { id: 'timestamp', type: 'timestamp', enabled: false, size: 'medium' },
      { id: 'regex', type: 'regex', enabled: false, size: 'large' },
      { id: 'data', type: 'data', enabled: false, size: 'large' },
      { id: 'crop', type: 'crop', enabled: false, size: 'large' },
      { id: 'hash', type: 'hash', enabled: false, size: 'medium' },
      { id: 'markdown', type: 'markdown', enabled: false, size: 'large' },
      { id: 'unit', type: 'unit', enabled: false, size: 'medium' },
      { id: 'diff', type: 'diff', enabled: false, size: 'large' },
  ],
  todos: [],
  memo: '',
  weather: {},
  rate: { base: 'CNY', targets: ['USD', 'JPY', 'EUR', 'HKD'] },
  countdown: { title: '新年', date: '2027-01-01' },
  bili: {
    subscribedMids: [],
    onlySubscribed: false,
    activeTab: 'all',
  },
  feeds: {
    activePlatform: 'bilibili',
    platforms: FEED_PLATFORM_DEFAULTS,
  },
  ai: {
    providers: [
      {
        id: 'deepseek',
        name: 'DeepSeek',
        kind: 'openai-compatible',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: '',
        enabled: true,
      },
      {
        id: 'openrouter',
        name: 'OpenRouter',
        kind: 'openai-compatible',
        baseUrl: 'https://openrouter.ai/api/v1',
        apiKey: '',
        enabled: false,
      },
    ],
    models: [
      { id: 'deepseek-chat', providerId: 'deepseek', model: 'deepseek-chat', label: 'DeepSeek Chat', capabilities: ['chat'] },
    ],
    defaultChatModelId: 'deepseek-chat',
  },
}
