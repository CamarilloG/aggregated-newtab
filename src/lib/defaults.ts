import type { AppConfig, FeedPlatformId, FeedPlatformSettings } from './types'

export const CONFIG_VERSION = 2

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
  appearance: {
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
  searchEngineId: 'bing',
  searchEngines: [
    { id: 'google', name: 'Google', urlTemplate: 'https://www.google.com/search?q=%s' },
    { id: 'bing', name: 'Bing', urlTemplate: 'https://www.bing.com/search?q=%s' },
    { id: 'baidu', name: '百度', urlTemplate: 'https://www.baidu.com/s?wd=%s' },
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
