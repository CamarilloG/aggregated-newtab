import type { AISettings } from './ai/types'

export type ThemeMode = 'dark' | 'light' | 'system'
export type ThemePresetId = 'liquid-glass' | 'soft-serenity'
export type MaterialMode = 'glass' | 'soft'

/** 新标签页整体视觉外观 */
export interface AppearanceSettings {
  material: MaterialMode
  accentColor: string
  accentColor2: string
  biliColor: string
  liveColor: string
  panelTint: string
  glassOpacity: number
  glassHoverOpacity: number
  cardOpacity: number
  borderOpacity: number
  glassBlur: number
  radius: number
  shadowStrength: number
  saturation: number
  searchWidth: number
  contentWidth: number
}

/** 网站快捷入口 */
export interface Shortcut {
  id: string
  title: string
  url: string
  /** emoji 或图标 URL；为空时用 favicon 兜底 */
  icon?: string
  group?: string
}

/** 待办项 */
export interface TodoItem {
  id: string
  text: string
  done: boolean
}

/** 天气设置：有坐标用坐标，否则用城市名地理编码；都没有则提示设置 */
export interface WeatherSettings {
  city?: string
  lat?: number
  lon?: number
}

/** 汇率设置 */
export interface RateSettings {
  base: string
  targets: string[]
}

export type WidgetType =
  | 'clock'
  | 'weather'
  | 'todo'
  | 'memo'
  | 'rate'
  | 'calendar'
  | 'countdown'
  | 'hitokoto'
  | 'pomodoro'
  | 'habit'
  | 'toolbox'
  | 'qrcode'
  | 'color'
  | 'timestamp'
  | 'regex'
  | 'data'
  | 'crop'
  | 'hash'
  | 'markdown'
  | 'unit'
  | 'diff'

/** 组件尺寸：小=正方形(1×1)，中=矩形(2×1)，大=双倍(2×2) */
export type WidgetSize = 'small' | 'medium' | 'large'

/** 小功能组件实例 */
export interface WidgetInstance {
  id: string
  type: WidgetType
  enabled: boolean
  size?: WidgetSize
  settings?: Record<string, unknown>
}

/** 倒计时设置 */
export interface CountdownSettings {
  title: string
  /** 目标日期，YYYY-MM-DD */
  date: string
}

/** B站动态更新类型 */
export type BiliUpdateType = 'video' | 'live' | 'dynamic'
export type BiliFeedTab = 'all' | BiliUpdateType | 'subs'

/** 订阅的 UP 主 */
export interface BiliUp {
  mid: string
  name: string
}

/**
 * 一条 B站动态更新（视频 / 直播 / 动态）。
 * 真实数据将由 background 调用 B站接口后归一化为此结构；当前前端用 mock 填充。
 */
export interface BiliUpdate {
  id: string
  type: BiliUpdateType
  upName: string
  /** UP 主 mid，用于订阅筛选 */
  upMid?: string
  /** 头像 URL；缺省时用首字渐变兜底 */
  avatar?: string
  title: string
  desc?: string
  /** 图文动态的配图 URL 列表 */
  images?: string[]
  /** 是否有封面缩略图（视频/直播通常有） */
  hasCover?: boolean
  /** 真实封面图 URL（缺省时用渐变占位） */
  cover?: string
  url: string
  /** 展示用相对时间，如「12 分钟前」 */
  time: string
  /** 秒级发布时间，用于跨 UP 主稳定排序。 */
  timestamp?: number
  duration?: string
  views?: string
  danmaku?: string
  living?: boolean
}

/** B站动态分页游标：全部关注用 offset；按订阅 UP 拉取时每个 UP 独立保存 offset。 */
export interface BiliUpdatesCursor {
  offset?: string
  midOffsets?: Record<string, string>
  exhaustedMids?: string[]
}

export interface BiliUpdatesPage {
  items: BiliUpdate[]
  cursor?: BiliUpdatesCursor
  hasMore: boolean
}

/** B站关注的 UP 主（来自关注列表） */
export interface BiliFollowing {
  mid: string
  name: string
  face?: string
}

/** B站相关设置 */
export interface BiliSettings {
  /** 已订阅（勾选推送）的 UP 主 mid */
  subscribedMids: string[]
  /** 动态流范围：true=仅看订阅，false=全部关注。由顶部开关控制 */
  onlySubscribed: boolean
  /** 动态区当前分类 tab，跨新标签页持久化 */
  activeTab: BiliFeedTab
}

/** 个人动态数据源平台 */
export type FeedPlatformId = 'bilibili' | 'douyu' | 'huya' | 'youtube' | 'x' | 'zhihu'

/** 当前按用户要求统一复用浏览器网页登录态。 */
export type FeedSyncMode = 'browser'

/** 每个平台手动维护的订阅标识，例如 B 站 mid、YouTube Channel ID、X handle。 */
export interface FeedSubscription {
  id: string
  label: string
  enabled: boolean
  note?: string
}

export interface FeedPlatformSettings {
  enabled: boolean
  syncMode: FeedSyncMode
  /** true=只看该平台订阅清单；false=平台适配器可读取全部关注流时显示全部关注。 */
  onlySubscribed: boolean
  refreshMinutes: number
  maxItems: number
  subscriptions: FeedSubscription[]
}

/** 多平台个人动态配置。B 站真实拉取仍兼容旧的 bili 字段。 */
export interface FeedSettings {
  activePlatform: FeedPlatformId
  platforms: Record<FeedPlatformId, FeedPlatformSettings>
}

export type PersonalFeedUpdateType = 'video' | 'live' | 'post' | 'article'
export type FeedSyncStatus = 'live' | 'guest' | 'error' | 'unsupported'

/** 多平台动态归一化结果。 */
export interface PersonalFeedUpdate {
  id: string
  platformId: FeedPlatformId
  type: PersonalFeedUpdateType
  authorName: string
  authorId?: string
  avatar?: string
  title: string
  desc?: string
  images?: string[]
  cover?: string
  url: string
  time: string
  duration?: string
  stats?: string
  living?: boolean
}

export interface FeedFetchResult {
  status: FeedSyncStatus
  items: PersonalFeedUpdate[]
  message?: string
  accountName?: string
}

/** 搜索引擎，urlTemplate 中用 %s 占位查询词 */
export interface SearchEngine {
  id: string
  name: string
  urlTemplate: string
  enabled: boolean
  priority: number
}

export type SearchModePreference = 'aggregate' | 'single'

/** 背景模式 */
export type BackgroundMode = 'gradient' | 'solid' | 'image' | 'api'

export interface BackgroundConfig {
  mode: BackgroundMode
  /** 纯色模式的颜色 */
  solidColor: string
  /** 自定义图片：远程 URL（上传的图片数据存 chrome.storage.local，不放这里） */
  imageUrl: string
  imageType: 'url' | 'upload'
  /** 在线壁纸源 id（见 lib/wallpaper.ts） */
  apiSourceId: string
  /** 可读性：背景模糊(px) 与压暗(0-0.7)，让玻璃面板上的文字更清晰 */
  blur: number
  dim: number
}

/** 全量应用配置：单对象持久化到 chrome.storage */
export interface AppConfig {
  version: number
  theme: ThemeMode
  themePresetId: ThemePresetId
  appearance: AppearanceSettings
  background: BackgroundConfig
  searchEngineId: string
  searchMode: SearchModePreference
  aiSearchSummaryEnabled: boolean
  searchEngines: SearchEngine[]
  shortcuts: Shortcut[]
  widgets: WidgetInstance[]
  todos: TodoItem[]
  memo: string
  weather: WeatherSettings
  rate: RateSettings
  countdown: CountdownSettings
  bili: BiliSettings
  feeds: FeedSettings
  ai: AISettings
}
