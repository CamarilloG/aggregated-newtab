import type { FeedPlatformId } from './types'

export type FeedImplementationStage = 'live' | 'researched'

export interface FeedPlatformMeta {
  id: FeedPlatformId
  label: string
  shortLabel: string
  color: string
  homeUrl: string
  loginUrl: string
  subscriptionLabel: string
  identifierHint: string
  stage: FeedImplementationStage
  strategy: string
  research: string
}

export const FEED_PLATFORM_ORDER: FeedPlatformId[] = [
  'bilibili',
  'douyu',
  'huya',
  'youtube',
  'x',
  'zhihu',
]

export const FEED_PLATFORM_META: Record<FeedPlatformId, FeedPlatformMeta> = {
  bilibili: {
    id: 'bilibili',
    label: '哔哩哔哩',
    shortLabel: 'B站',
    color: '#fb7299',
    homeUrl: 'https://www.bilibili.com',
    loginUrl: 'https://www.bilibili.com',
    subscriptionLabel: 'UP 主 mid',
    identifierHint: '例如 12345678',
    stage: 'live',
    strategy: 'background fetch + credentials: include，读取关注动态与关注列表。',
    research: '现有实现已验证可复用浏览器 B 站登录态；部分风控场景可能需要补 WBI 签名或 Referer。',
  },
  douyu: {
    id: 'douyu',
    label: '斗鱼',
    shortLabel: '斗鱼',
    color: '#ff7a1a',
    homeUrl: 'https://www.douyu.com',
    loginUrl: 'https://www.douyu.com',
    subscriptionLabel: '房间号 / 主播 ID',
    identifierHint: '例如 99999 或主播主页里的 roomId',
    stage: 'researched',
    strategy: '优先复用网页端关注/开播接口；接口变动时退回房间页解析开播状态。',
    research: '斗鱼开放平台偏向第三方业务接入，个人关注流更适合网页登录态下的网页接口适配。',
  },
  huya: {
    id: 'huya',
    label: '虎牙',
    shortLabel: '虎牙',
    color: '#ffb400',
    homeUrl: 'https://www.huya.com',
    loginUrl: 'https://www.huya.com',
    subscriptionLabel: '房间号 / 主播短链',
    identifierHint: '例如 660000 或 huya.com/{profileRoom}',
    stage: 'researched',
    strategy: '优先复用网页端订阅与直播状态接口；必要时按房间页状态兜底。',
    research: '虎牙开放能力主要服务直播业务合作，个人订阅动态需要按网页端登录态接口做轻量适配。',
  },
  youtube: {
    id: 'youtube',
    label: 'YouTube',
    shortLabel: 'YouTube',
    color: '#ff0033',
    homeUrl: 'https://www.youtube.com',
    loginUrl: 'https://www.youtube.com/feed/subscriptions',
    subscriptionLabel: 'Channel ID / @handle',
    identifierHint: '例如 UCxxxx 或 @creator',
    stage: 'researched',
    strategy: '网页登录态可读取订阅页 HTML；官方 Data API 需要 OAuth，不直接等同浏览器登录态。',
    research: '官方 Data API 支持订阅与活动读取，但需要 Google OAuth；扩展网页登录态方案应单独做 HTML/内部数据解析。',
  },
  x: {
    id: 'x',
    label: '推特（X）',
    shortLabel: 'X',
    color: '#1d9bf0',
    homeUrl: 'https://x.com',
    loginUrl: 'https://x.com/home',
    subscriptionLabel: '@handle / 用户 ID',
    identifierHint: '例如 @openai 或 44196397',
    stage: 'researched',
    strategy: '官方 API 需要 OAuth/开发者权限；网页登录态内部接口通常还需要 csrf token，需单独适配。',
    research: 'X 官方 API 的时间线能力不等同于直接复用浏览器 cookie，后续接入需评估权限、csrf 与频率限制。',
  },
  zhihu: {
    id: 'zhihu',
    label: '知乎',
    shortLabel: '知乎',
    color: '#1772f6',
    homeUrl: 'https://www.zhihu.com',
    loginUrl: 'https://www.zhihu.com/follow',
    subscriptionLabel: '用户 token / 专栏 slug',
    identifierHint: '例如 people/{url_token} 或 zhuanlan/{slug}',
    stage: 'researched',
    strategy: '优先复用关注页与用户/专栏页面的网页登录态数据；接口不可用时按订阅标识逐个拉取。',
    research: '知乎缺少面向个人关注动态的稳定公开 API，更适合做网页登录态和页面初始数据解析。',
  },
}

export function isFeedPlatformId(value: unknown): value is FeedPlatformId {
  return typeof value === 'string' && FEED_PLATFORM_ORDER.includes(value as FeedPlatformId)
}
