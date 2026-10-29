// MV3 后台服务工作线程。
// 职责：
//  - 作为 B站接口的代理：背景页发起的请求无 CORS 限制，且 credentials:'include'
//    会自动带上浏览器中 bilibili.com 的登录 Cookie（复用浏览器登录态）。
//  - 定时刷新（chrome.alarms）预留。
//
// 类型仅作编译期使用（import type 会被擦除），保证 background 打包为单文件。
import type {
  BiliUpdate,
  BiliUpdateType,
  BiliUpdatesCursor,
  BiliUpdatesPage,
  FeedFetchResult,
  FeedPlatformId,
  FeedPlatformSettings,
  PersonalFeedUpdate,
} from '@/lib/types'

const FEED_ALARM = 'feed-refresh'
const SEARCH_HTML_LIMIT = 480_000
const SEARCH_FETCH_TIMEOUT_MS = 9_000

chrome.runtime.onInstalled.addListener((details) => {
  console.log('[聚合标签页] 已安装/更新：', details.reason)
  chrome.alarms.create(FEED_ALARM, { periodInMinutes: 30 })
  void refreshBadge()
})

chrome.runtime.onStartup.addListener(() => {
  void refreshBadge()
})

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === FEED_ALARM) void refreshBadge()
})

// ── B站接口 ──────────────────────────────────────────────

async function biliFetch<T = any>(url: string): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { Accept: 'application/json, text/plain, */*' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = await res.json()
  if (json?.code !== 0) {
    throw new Error(`B站接口 code=${json?.code} ${json?.message ?? ''}`.trim())
  }
  return json.data as T
}

// ── AI 搜索：搜索页 HTML 代理 ──────────────────────────────

type SearchProxyErrorCode = 'blocked' | 'timeout' | 'http' | 'cancelled' | 'network' | 'unsafe'

class SearchProxyError extends Error {
  constructor(public readonly code: SearchProxyErrorCode, message: string) {
    super(message)
    this.name = 'SearchProxyError'
  }
}

const searchRequests = new Map<string, AbortController>()

function validateSearchUrl(rawUrl: string): URL {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new SearchProxyError('unsafe', '搜索地址格式无效')
  }
  if (!['https:', 'http:'].includes(parsed.protocol)) throw new SearchProxyError('unsafe', '仅支持 HTTP/HTTPS 地址')
  if ((parsed.protocol === 'https:' && parsed.port && parsed.port !== '443') || (parsed.protocol === 'http:' && parsed.port && parsed.port !== '80')) {
    throw new SearchProxyError('unsafe', '搜索代理仅允许标准 Web 端口')
  }
  const host = parsed.hostname.replace(/^\[|]$/g, '').toLowerCase()
  const privateHost = /^(localhost|0\.0\.0\.0|127(?:\.\d+){0,3}|10(?:\.\d+){3}|192\.168(?:\.\d+){2}|169\.254(?:\.\d+){2}|100\.(?:6[4-9]|[78]\d|9\d|1[01]\d|12[0-7])(?:\.\d+){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}|::1|f[cd][0-9a-f:]+|fe80:[0-9a-f:]+)$/i.test(host)
  if (privateHost || host.endsWith('.local') || host.endsWith('.internal')) throw new SearchProxyError('unsafe', '搜索代理拒绝访问本机或私网地址')
  return parsed
}

async function fetchValidatedUrl(url: string, signal: AbortSignal): Promise<Response> {
  let current = validateSearchUrl(url)
  for (let redirectCount = 0; redirectCount <= 5; redirectCount++) {
    let response: Response | undefined
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await fetch(current.toString(), {
          signal,
          redirect: 'manual',
          credentials: 'omit',
          headers: {
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.7',
          },
        })
        if (response.status < 500 || attempt === 1) break
      } catch (error) {
        if (signal.aborted) throw error
        if (attempt === 1) throw new SearchProxyError('network', error instanceof Error ? error.message : '网络请求失败')
      }
    }
    if (!response) throw new SearchProxyError('network', '网络请求失败')
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) throw new SearchProxyError('http', `重定向缺少目标地址：HTTP ${response.status}`)
      current = validateSearchUrl(new URL(location, current).toString())
      continue
    }
    return response
  }
  throw new SearchProxyError('http', '搜索请求重定向次数过多')
}

async function fetchSearchHtml(url: string, requestId: string): Promise<{ url: string; status: number; text: string }> {
  if (!requestId) throw new SearchProxyError('unsafe', '搜索请求缺少 requestId')
  const controller = new AbortController()
  searchRequests.set(requestId, controller)
  const timer = setTimeout(() => controller.abort('timeout'), SEARCH_FETCH_TIMEOUT_MS)
  try {
    const response = await fetchValidatedUrl(url, controller.signal)
    const text = (await response.text()).slice(0, SEARCH_HTML_LIMIT)
    if (!response.ok) throw new SearchProxyError('http', `搜索请求失败：HTTP ${response.status}`)
    if (/captcha|unusual traffic|安全验证|请输入验证码|人机验证|访问过于频繁/i.test(text)) {
      throw new SearchProxyError('blocked', '搜索引擎要求人机验证')
    }
    return { url: response.url || url, status: response.status, text }
  } catch (error) {
    if (error instanceof SearchProxyError) throw error
    if (controller.signal.aborted) {
      const code = controller.signal.reason === 'timeout' ? 'timeout' : 'cancelled'
      throw new SearchProxyError(code, code === 'timeout' ? '搜索请求超时' : '搜索请求已取消')
    }
    throw new SearchProxyError('network', error instanceof Error ? error.message : '网络请求失败')
  } finally {
    clearTimeout(timer)
    searchRequests.delete(requestId)
  }
}

interface BiliNav {
  isLogin: boolean
  uname?: string
  mid?: number
  face?: string
}

async function getNav(): Promise<BiliNav> {
  const d = await biliFetch<any>('https://api.bilibili.com/x/web-interface/nav')
  return { isLogin: !!d?.isLogin, uname: d?.uname, mid: d?.mid, face: d?.face }
}

function fmtCount(n: unknown): string | undefined {
  if (typeof n !== 'number') return undefined
  return n >= 10000 ? `${(n / 10000).toFixed(1)}万` : String(n)
}

function relTime(tsSec: number): string {
  const diff = Date.now() / 1000 - tsSec
  if (diff < 60) return '刚刚'
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`
  const d = new Date(tsSec * 1000)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

function normalizeTs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1_000_000_000_000 ? Math.floor(value / 1000) : Math.floor(value)
  }
  if (typeof value === 'string' && value.trim()) {
    const raw = value.trim()
    if (/^\d+$/.test(raw)) return normalizeTs(Number(raw))
    const parsed = Date.parse(raw)
    if (Number.isFinite(parsed)) return Math.floor(parsed / 1000)
  }
  return 0
}

function dynamicIdSortValue(id: string): bigint {
  return /^\d+$/.test(id) ? BigInt(id) : 0n
}

function normUrl(u: string | undefined): string {
  if (!u) return 'https://www.bilibili.com/'
  if (u.startsWith('//')) return `https:${u}`
  if (u.startsWith('http')) return u
  return `https://www.bilibili.com${u.startsWith('/') ? '' : '/'}${u}`
}

/** 升级为 https（B站图片常返回 http，扩展页为安全上下文会拦截混合内容）。 */
function toHttps(u: string | undefined): string | undefined {
  if (!u) return u
  if (u.startsWith('//')) return `https:${u}`
  if (u.startsWith('http://')) return `https://${u.slice(7)}`
  return u
}

const PLACEHOLDER_DESC = '（暂无文本内容，点击查看）'
const TEXT_FIELDS = ['text', 'orig_text', 'content', 'summary', 'desc', 'title', 'plain_text']
const TEXT_PRIORITY_KEYS = [
  'desc',
  'summary',
  'content',
  'major',
  'opus',
  'additional',
  'orig',
  'modules',
  'module_dynamic',
]
const SKIP_TEXT_KEYS = new Set([
  'avatar',
  'cover',
  'face',
  'icon',
  'jump_url',
  'src',
  'stat',
  'stats',
  'url',
])

function cleanText(s: unknown): string {
  return typeof s === 'string' ? s.replace(/\u200b/g, '').trim() : ''
}

/** 单个节点的文本：兼容 text/content/summary 以及 rich_text_nodes。 */
function nodeText(node: any): string {
  if (!node || typeof node !== 'object') return ''
  for (const field of TEXT_FIELDS) {
    const s = cleanText(node[field])
    if (s) return s
  }
  if (Array.isArray(node.rich_text_nodes)) {
    const s = node.rich_text_nodes
      .map((n: any) => cleanText(n?.text) || cleanText(n?.orig_text))
      .join('')
      .trim()
    if (s) return s
  }
  return ''
}

function prioritizedKeys(node: Record<string, unknown>): string[] {
  const keys = Object.keys(node).filter((k) => !SKIP_TEXT_KEYS.has(k.toLowerCase()))
  return keys.sort((a, b) => {
    const ai = TEXT_PRIORITY_KEYS.indexOf(a)
    const bi = TEXT_PRIORITY_KEYS.indexOf(b)
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
  })
}

/** 在对象子树中深度查找首个文本，不依赖固定路径。 */
function deepText(node: any, depth = 0, key = ''): string {
  if (!node || depth > 9 || SKIP_TEXT_KEYS.has(key.toLowerCase())) return ''
  if (typeof node === 'string') {
    return TEXT_FIELDS.includes(key) ? cleanText(node) : ''
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      const r = deepText(child, depth + 1, key)
      if (r) return r
    }
    return ''
  }
  if (typeof node !== 'object') return ''
  const direct = nodeText(node)
  if (direct) return direct
  for (const k of prioritizedKeys(node)) {
    const r = deepText(node[k], depth + 1, k)
    if (r) return r
  }
  return ''
}

/** 从动态模块提取正文：在 desc / major / additional 子树中深度查找，兼容各种结构。 */
function pickText(dyn: any, item?: any): string {
  const sources = [
    dyn?.desc,
    dyn?.major?.opus?.summary,
    dyn?.major?.opus?.content,
    dyn?.major?.opus?.paragraphs,
    dyn?.major?.draw?.desc,
    dyn?.major?.article?.desc,
    dyn?.additional,
    dyn?.major,
    item?.orig?.modules?.module_dynamic?.desc,
    item?.orig?.modules?.module_dynamic?.major?.opus?.summary,
    item?.orig,
    item?.modules?.module_dynamic,
  ]
  for (const source of sources) {
    const text = cleanText(source) || deepText(source)
    if (text) return text
  }
  return ''
}

/** 从动态模块提取配图（兼容新版 opus.pics / 旧版 draw.items），并升级为 https。 */
function pickImages(dyn: any): string[] {
  const major = dyn?.major
  let urls: string[] = []
  if (major?.opus?.pics?.length) {
    urls = major.opus.pics.map((p: any) => p?.url).filter(Boolean)
  } else if (major?.draw?.items?.length) {
    urls = major.draw.items.map((i: any) => i?.src).filter(Boolean)
  }
  return urls.map((u) => toHttps(u)!).filter(Boolean)
}

/** 把一条 web-dynamic feed item 归一化为 BiliUpdate。 */
function parseItem(item: any): BiliUpdate | null {
  const author = item?.modules?.module_author
  const dyn = item?.modules?.module_dynamic
  const id: string = item?.id_str ?? String(item?.id ?? Math.random())
  const upName: string = author?.name ?? '未知 UP'
  const upMid: string | undefined = author?.mid != null ? String(author.mid) : undefined
  const avatar: string | undefined = toHttps(author?.face)
  const ts = itemTs(item)
  const type: string = item?.type

  if (type === 'DYNAMIC_TYPE_AV') {
    const a = dyn?.major?.archive
    if (!a) return null
    return {
      id,
      type: 'video' as BiliUpdateType,
      upName,
      upMid,
      avatar,
      title: a.title ?? '',
      desc: a.desc || undefined,
      hasCover: true,
      cover: toHttps(normUrl(a.cover)),
      url: normUrl(a.jump_url),
      time: relTime(ts),
      timestamp: ts,
      duration: a.duration_text,
      views: fmtCount(a.stat?.play),
      danmaku: fmtCount(a.stat?.danmaku),
    }
  }

  if (type === 'DYNAMIC_TYPE_LIVE_RCMD' || type === 'DYNAMIC_TYPE_LIVE') {
    let title = '直播中'
    let cover: string | undefined
    let url = 'https://live.bilibili.com/'
    try {
      const content = JSON.parse(dyn?.major?.live_rcmd?.content ?? '{}')
      const info = content?.live_play_info
      if (info) {
        title = info.title ?? title
        cover = info.cover
        if (info.link) url = normUrl(info.link)
      }
    } catch {
      /* ignore */
    }
    if (dyn?.major?.live) {
      const l = dyn.major.live
      title = l.title ?? title
      cover = l.cover ?? cover
      if (l.jump_url) url = normUrl(l.jump_url)
    }
    return { id, type: 'live', upName, upMid, avatar, title, hasCover: true, cover: toHttps(cover), url, time: '正在直播', timestamp: ts, living: true }
  }

  // 其余统一按「动态」处理：文字 / 图文 / 专栏 / 转发 / 未知类型
  const text = pickText(dyn, item)
  const images = pickImages(dyn)
  let desc = text
  if (type === 'DYNAMIC_TYPE_FORWARD' && !desc) desc = '转发了动态'
  if (!desc && !images.length) desc = PLACEHOLDER_DESC

  return {
    id,
    type: 'dynamic',
    upName,
    upMid,
    avatar,
    title: '',
    desc,
    images: images.slice(0, 9),
    hasCover: false,
    url: `https://t.bilibili.com/${id}`,
    time: relTime(ts),
    timestamp: ts,
  }
}

function itemTs(item: any): number {
  const dyn = item?.modules?.module_dynamic
  const candidates = [
    item?.modules?.module_author?.pub_ts,
    item?.modules?.module_author?.ptime,
    item?.modules?.module_author?.pub_time,
    dyn?.major?.archive?.pubdate,
    dyn?.major?.archive?.ctime,
    dyn?.major?.opus?.pub_time,
    dyn?.major?.article?.pub_time,
    dyn?.major?.article?.ctime,
    item?.pub_ts,
    item?.pub_time,
    item?.timestamp,
    item?.ctime,
  ]
  for (const candidate of candidates) {
    const ts = normalizeTs(candidate)
    if (ts > 0) return ts
  }
  return 0
}

function itemId(item: any): string {
  return item?.id_str ?? String(item?.id ?? '')
}

function dedupeAndSortItems(rawItems: any[]): any[] {
  const seen = new Set<string>()
  const out: any[] = []
  for (const item of rawItems) {
    const id = itemId(item)
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(item)
  }
  return out.sort((a, b) => {
    const diff = itemTs(b) - itemTs(a)
    if (diff !== 0) return diff
    const bid = dynamicIdSortValue(itemId(b))
    const aid = dynamicIdSortValue(itemId(a))
    return bid > aid ? 1 : bid < aid ? -1 : 0
  })
}

interface BiliRawPage {
  items: any[]
  offset?: string
  hasMore: boolean
}

function biliHasMore(data: any, items: any[], offset?: string): boolean {
  if (typeof data?.has_more === 'boolean') return data.has_more
  if (typeof data?.has_more === 'number') return data.has_more > 0
  const nextOffset = typeof data?.offset === 'string' ? data.offset : undefined
  return !!nextOffset && nextOffset !== offset && items.length > 0
}

async function fetchAllRawPage(offset?: string): Promise<BiliRawPage> {
  const params = new URLSearchParams({
    timezone_offset: '-480',
    type: 'all',
    page: '1',
    features: 'itemOpusStyle',
  })
  if (offset) params.set('offset', offset)
  const data = await biliFetch<any>(`https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all?${params.toString()}`)
  const items = data?.items ?? []
  return { items, offset: data?.offset, hasMore: biliHasMore(data, items, offset) }
}

async function fetchAllRawItems(): Promise<any[]> {
  return (await fetchAllRawPage()).items
}

async function fetchSpaceRawPage(mid: string, offset?: string): Promise<BiliRawPage> {
  const params = new URLSearchParams({
    host_mid: mid,
    timezone_offset: '-480',
    features: 'itemOpusStyle',
  })
  if (offset) params.set('offset', offset)
  const data = await biliFetch<any>(`https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?${params.toString()}`)
  const items = data?.items ?? []
  return { items, offset: data?.offset, hasMore: biliHasMore(data, items, offset) }
}

async function fetchSpaceRawItems(mid: string): Promise<any[]> {
  return (await fetchSpaceRawPage(mid)).items
}

async function fetchDetailRawItem(id: string): Promise<any | null> {
  const data = await biliFetch<any>(
    `https://api.bilibili.com/x/polymer/web-dynamic/v1/detail?id=${encodeURIComponent(id)}&features=itemOpusStyle`,
  )
  return data?.item ?? data?.card ?? null
}

async function parseItems(rawItems: any[]): Promise<BiliUpdate[]> {
  const parsed = rawItems
    .map((raw) => ({ raw, update: parseItem(raw) }))
    .filter((x): x is { raw: any; update: BiliUpdate } => x.update !== null)

  const missingText = parsed.filter(
    ({ update }) => update.type === 'dynamic' && update.desc === PLACEHOLDER_DESC,
  )
  if (missingText.length) {
    const details = await Promise.allSettled(
      missingText.slice(0, 12).map(({ raw }) => fetchDetailRawItem(itemId(raw))),
    )
    let i = 0
    for (const entry of missingText.slice(0, 12)) {
      const result = details[i++]
      if (result.status !== 'fulfilled' || !result.value) continue
      const detailUpdate = parseItem(result.value)
      if (detailUpdate && detailUpdate.desc !== PLACEHOLDER_DESC) {
        entry.update = { ...entry.update, ...detailUpdate }
      }
    }
  }

  return parsed
    .map(({ update }) => update)
    .sort((a, b) => {
      const diff = (b.timestamp ?? 0) - (a.timestamp ?? 0)
      if (diff !== 0) return diff
      const bid = dynamicIdSortValue(b.id)
      const aid = dynamicIdSortValue(a.id)
      return bid > aid ? 1 : bid < aid ? -1 : 0
    })
}

async function getUpdatesPage(mids: string[] = [], cursor: BiliUpdatesCursor = {}): Promise<BiliUpdatesPage> {
  const uniqueMids = [...new Set(mids.map((mid) => mid.trim()).filter(Boolean))].slice(0, 60)
  if (!uniqueMids.length) {
    const page = await fetchAllRawPage(cursor.offset)
    const rawItems = dedupeAndSortItems(page.items)
    return {
      items: await parseItems(rawItems),
      cursor: page.offset ? { offset: page.offset } : cursor,
      hasMore: page.hasMore,
    }
  }

  const exhausted = new Set(cursor.exhaustedMids ?? [])
  const midOffsets = { ...(cursor.midOffsets ?? {}) }
  const midsToFetch = uniqueMids.filter((mid) => !exhausted.has(mid))
  if (!midsToFetch.length) return { items: [], cursor, hasMore: false }

  const settled = await Promise.allSettled(
    midsToFetch.map(async (mid) => ({ mid, page: await fetchSpaceRawPage(mid, midOffsets[mid]) })),
  )
  const rawItems: any[] = []
  let failed = 0
  for (const result of settled) {
    if (result.status === 'fulfilled') {
      const { mid, page } = result.value
      rawItems.push(...page.items)
      if (page.offset) midOffsets[mid] = page.offset
      if (!page.hasMore || !page.items.length || !page.offset || page.offset === cursor.midOffsets?.[mid]) {
        exhausted.add(mid)
      }
    } else {
      failed++
    }
  }
  if (!rawItems.length && failed) throw new Error(`订阅 UP 动态拉取失败（${failed}/${midsToFetch.length}）`)

  const nextCursor: BiliUpdatesCursor = {
    midOffsets,
    exhaustedMids: [...exhausted].filter((mid) => uniqueMids.includes(mid)),
  }
  return {
    items: await parseItems(dedupeAndSortItems(rawItems)),
    cursor: nextCursor,
    hasMore: nextCursor.exhaustedMids?.length !== uniqueMids.length,
  }
}

async function getUpdates(mids: string[] = []): Promise<BiliUpdate[]> {
  const page = await getUpdatesPage(mids)
  return page.items
}

/** 拉取我的关注列表（最多 5 页 / 250 人，受 B站接口限制）。 */
async function getFollowings(): Promise<Array<{ mid: string; name: string; face?: string }>> {
  const nav = await getNav()
  if (!nav.isLogin || !nav.mid) throw new Error('未登录或无法获取 mid')
  const out: Array<{ mid: string; name: string; face?: string }> = []
  for (let pn = 1; pn <= 5; pn++) {
    const data = await biliFetch<any>(
      `https://api.bilibili.com/x/relation/followings?vmid=${nav.mid}&pn=${pn}&ps=50&order=desc`,
    )
    const list: any[] = data?.list ?? []
    for (const u of list) out.push({ mid: String(u.mid), name: u.uname, face: u.face })
    if (list.length < 50) break
  }
  return out
}

// ── 多平台动态适配器 ─────────────────────────────────────

async function fetchText(url: string, accept = 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8'): Promise<string> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      Accept: accept,
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.text()
}

function enabledSubscriptions(settings: FeedPlatformSettings): Array<{ id: string; label: string }> {
  return settings.subscriptions
    .filter((s) => s.enabled && s.id.trim())
    .map((s) => ({ id: s.id.trim(), label: s.label.trim() || s.id.trim() }))
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function toHttpUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  if (url.startsWith('//')) return `https:${url}`
  if (url.startsWith('/')) return `https://www.youtube.com${url}`
  return url
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractJsonAfter(source: string, marker: string): any | null {
  const markerIndex = source.indexOf(marker)
  if (markerIndex < 0) return null
  const start = source.indexOf('{', markerIndex + marker.length)
  if (start < 0) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < source.length; i++) {
    const ch = source[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, i + 1))
        } catch {
          return null
        }
      }
    }
  }
  return null
}

function walkJson(node: unknown, visit: (obj: Record<string, any>) => void, depth = 0): void {
  if (!node || depth > 32) return
  if (Array.isArray(node)) {
    for (const child of node) walkJson(child, visit, depth + 1)
    return
  }
  if (typeof node !== 'object') return
  const obj = node as Record<string, any>
  visit(obj)
  for (const value of Object.values(obj)) walkJson(value, visit, depth + 1)
}

function ytText(node: any): string {
  if (!node) return ''
  if (typeof node === 'string') return node.trim()
  if (typeof node.simpleText === 'string') return node.simpleText.trim()
  if (Array.isArray(node.runs)) return node.runs.map((r: any) => firstString(r?.text)).join('').trim()
  if (node.accessibility?.accessibilityData?.label) return firstString(node.accessibility.accessibilityData.label)
  return ''
}

function bestThumb(node: any): string | undefined {
  const thumbs = node?.thumbnails
  if (!Array.isArray(thumbs) || !thumbs.length) return undefined
  const best = [...thumbs].sort((a, b) => (b?.width ?? 0) - (a?.width ?? 0))[0]
  return toHttpUrl(best?.url)
}

function parseYouTubeVideo(renderer: any): PersonalFeedUpdate | null {
  const id = firstString(renderer?.videoId, renderer?.navigationEndpoint?.watchEndpoint?.videoId)
  if (!id) return null
  const title = ytText(renderer?.title)
  if (!title) return null
  const author = ytText(renderer?.ownerText) || ytText(renderer?.shortBylineText) || 'YouTube'
  const desc = ytText(renderer?.descriptionSnippet) || ytText(renderer?.detailedMetadataSnippets?.[0]?.snippetText)
  const time = ytText(renderer?.publishedTimeText) || ytText(renderer?.upcomingEventData?.startTimeText) || '刚刚'
  return {
    id: `youtube:${id}`,
    platformId: 'youtube',
    type: 'video',
    authorName: author,
    authorId: firstString(renderer?.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId),
    title,
    desc: desc || undefined,
    cover: bestThumb(renderer?.thumbnail),
    url: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`,
    time,
    duration: ytText(renderer?.lengthText) || undefined,
    stats: ytText(renderer?.viewCountText) || ytText(renderer?.shortViewCountText) || undefined,
  }
}

function parseYouTubeItems(html: string, maxItems: number): PersonalFeedUpdate[] {
  const initialData = extractJsonAfter(html, 'var ytInitialData =') ?? extractJsonAfter(html, 'ytInitialData =')
  if (!initialData) return []
  const items = new Map<string, PersonalFeedUpdate>()
  walkJson(initialData, (obj) => {
    const renderer = obj.videoRenderer ?? obj.gridVideoRenderer ?? obj.compactVideoRenderer
    if (!renderer) return
    const item = parseYouTubeVideo(renderer)
    if (item && !items.has(item.id)) items.set(item.id, item)
  })
  return [...items.values()].slice(0, maxItems)
}

function youtubeChannelUrl(id: string): string {
  if (/^https?:\/\//i.test(id)) return id
  if (id.startsWith('@')) return `https://www.youtube.com/${encodeURIComponent(id)}/videos`
  if (id.startsWith('UC')) return `https://www.youtube.com/channel/${encodeURIComponent(id)}/videos`
  return `https://www.youtube.com/${encodeURIComponent(id)}/videos`
}

async function fetchYouTubeFeed(settings: FeedPlatformSettings): Promise<FeedFetchResult> {
  const subs = enabledSubscriptions(settings)
  const urls = subs.length ? subs.map((s) => youtubeChannelUrl(s.id)) : ['https://www.youtube.com/feed/subscriptions']
  const settled = await Promise.allSettled(urls.slice(0, 12).map((url) => fetchText(url)))
  const items = settled.flatMap((result) =>
    result.status === 'fulfilled' ? parseYouTubeItems(result.value, settings.maxItems) : [],
  )
  const deduped = [...new Map(items.map((item) => [item.id, item])).values()].slice(0, settings.maxItems)
  if (deduped.length) return { status: 'live', items: deduped }
  const html = settled.find((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled')?.value ?? ''
  if (/signin|sign in|登录|登入/i.test(html)) {
    return { status: 'guest', items: [], message: '未检测到 YouTube 登录态，请先在浏览器中登录 YouTube。' }
  }
  return { status: 'unsupported', items: [], message: '已读取 YouTube 页面，但未解析到视频条目；可能是页面结构变化或订阅流为空。' }
}

function roomIdFromInput(input: string): string {
  const m = input.match(/(\d{2,})/)
  return m?.[1] ?? input.trim()
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    if (Number.isFinite(n)) return n
  }
  return undefined
}

function douyuRoomState(room: any): { live: boolean; loop: boolean; label: string } {
  const showStatus = toNumber(room?.show_status)
  const isLive = toNumber(room?.is_live)
  const videoLoop = toNumber(room?.videoLoop)
  const loop = videoLoop === 1

  // `live_url` can be present for replay/loop playback, so do not use it as a live signal.
  const live = !loop && (showStatus === 1 || (showStatus == null && isLive === 1))
  return {
    live,
    loop,
    label: live ? '正在直播' : loop ? '轮播中' : '未开播',
  }
}

async function fetchDouyuFeed(settings: FeedPlatformSettings): Promise<FeedFetchResult> {
  const subs = enabledSubscriptions(settings)
  if (!subs.length) {
    return { status: 'unsupported', items: [], message: '斗鱼需要先在订阅源里添加房间号或主播 ID。' }
  }
  const settled = await Promise.allSettled(
    subs.slice(0, 24).map(async (sub) => {
      const roomId = roomIdFromInput(sub.id)
      const json = JSON.parse(await fetchText(`https://www.douyu.com/betard/${encodeURIComponent(roomId)}`, 'application/json,*/*'))
      const room = json?.room ?? {}
      const state = douyuRoomState(room)
      return {
        id: `douyu:${roomId}`,
        platformId: 'douyu',
        type: 'live',
        authorName: firstString(room?.nickname, room?.owner_name, sub.label, '斗鱼主播'),
        authorId: String(room?.owner_uid ?? roomId),
        avatar: toHttpUrl(firstString(room?.owner_avatar, room?.avatar?.big, room?.avatar_mid)),
        title: firstString(room?.room_name, state.label),
        desc: firstString(room?.show_details, room?.close_notice) || undefined,
        cover: toHttpUrl(firstString(room?.room_pic, room?.coverSrc, room?.room_src)),
        url: `https://www.douyu.com/${encodeURIComponent(roomId)}`,
        time: state.label,
        stats: state.loop ? '轮播' : room?.online ? `${room.online} 在线` : undefined,
        living: state.live,
      } satisfies PersonalFeedUpdate
    }),
  )
  const items = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  return {
    status: items.length ? 'live' : 'error',
    items: items.slice(0, settings.maxItems),
    message: items.length ? undefined : '斗鱼房间状态读取失败，请检查房间号是否正确。',
  }
}

function parseHuyaRoom(html: string): any | null {
  return extractJsonAfter(html, 'var TT_ROOM_DATA =') ?? extractJsonAfter(html, 'TT_ROOM_DATA =')
}

async function fetchHuyaFeed(settings: FeedPlatformSettings): Promise<FeedFetchResult> {
  const subs = enabledSubscriptions(settings)
  if (!subs.length) {
    return { status: 'unsupported', items: [], message: '虎牙需要先在订阅源里添加房间号或主播短链。' }
  }
  const settled = await Promise.allSettled(
    subs.slice(0, 24).map(async (sub) => {
      const roomId = sub.id.replace(/^https?:\/\/(?:www\.)?huya\.com\//i, '').replace(/^\/+/, '')
      const html = await fetchText(`https://www.huya.com/${encodeURIComponent(roomId)}`)
      const room = parseHuyaRoom(html) ?? {}
      const title = firstString(room?.introduction, room?.roomName, stripHtml(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? ''))
      const live = room?.isOn === true || room?.state === 'ON'
      return {
        id: `huya:${roomId}`,
        platformId: 'huya',
        type: 'live',
        authorName: firstString(room?.nick, room?.profileRoomName, sub.label, '虎牙主播'),
        authorId: String(room?.uid ?? room?.profileRoom ?? roomId),
        avatar: toHttpUrl(firstString(room?.avatar180, room?.avatar)),
        title: title || (live ? '正在直播' : '暂未开播'),
        cover: toHttpUrl(firstString(room?.screenshot, room?.previewUrl)),
        url: `https://www.huya.com/${encodeURIComponent(roomId)}`,
        time: live ? '正在直播' : '未开播',
        stats: typeof room?.totalCount === 'number' ? `${room.totalCount} 热度` : undefined,
        living: !!live,
      } satisfies PersonalFeedUpdate
    }),
  )
  const items = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  return {
    status: items.length ? 'live' : 'error',
    items: items.slice(0, settings.maxItems),
    message: items.length ? undefined : '虎牙房间状态读取失败，请检查房间号或短链是否正确。',
  }
}

async function probePageLogin(url: string, platform: 'x' | 'zhihu'): Promise<FeedFetchResult> {
  const html = await fetchText(url)
  const loggedOut =
    platform === 'x'
      ? /login|Log in|Sign in/i.test(html) && !/homeTimeline|screen_name|viewer/i.test(html)
      : /登录|sign in|signin/i.test(html) && !/__INITIAL_STATE__|urlToken|account/i.test(html)
  if (loggedOut) return { status: 'guest', items: [], message: '未检测到浏览器网页登录态，请先登录后重试。' }
  return {
    status: 'unsupported',
    items: [],
    message:
      platform === 'x'
        ? '已能访问 X 页面，但时间线需要 csrf token 与内部接口参数；当前先保留配置与登录态探测。'
        : '已能访问知乎页面，但关注流需要进一步解析页面初始数据；当前先保留配置与登录态探测。',
  }
}

async function getPlatformFeed(platformId: FeedPlatformId, settings: FeedPlatformSettings): Promise<FeedFetchResult> {
  if (!settings.enabled) return { status: 'unsupported', items: [], message: '该平台动态源未启用。' }
  switch (platformId) {
    case 'youtube':
      return fetchYouTubeFeed(settings)
    case 'douyu':
      return fetchDouyuFeed(settings)
    case 'huya':
      return fetchHuyaFeed(settings)
    case 'x':
      return probePageLogin('https://x.com/home', 'x')
    case 'zhihu':
      return probePageLogin('https://www.zhihu.com/follow', 'zhihu')
    case 'bilibili':
      return { status: 'unsupported', items: [], message: 'B 站仍使用现有专用适配器。' }
    default:
      return { status: 'unsupported', items: [], message: '暂不支持的平台。' }
  }
}

// ── 新动态角标提醒 ───────────────────────────────────────

async function readSyncConfig(): Promise<any> {
  if (!chrome.storage?.sync) return {}
  const r = await chrome.storage.sync.get('config')
  return r.config ?? {}
}

async function getSeenTs(): Promise<number> {
  if (!chrome.storage?.local) return 0
  const r = await chrome.storage.local.get('biliSeenTs')
  return typeof r.biliSeenTs === 'number' ? r.biliSeenTs : 0
}

async function setSeenTs(ts: number): Promise<void> {
  await chrome.storage.local?.set({ biliSeenTs: ts })
}

async function setBadge(count: number): Promise<void> {
  if (!chrome.action) return
  await chrome.action.setBadgeText({ text: count > 0 ? (count > 99 ? '99+' : String(count)) : '' })
  await chrome.action.setBadgeBackgroundColor({ color: '#fb7299' })
}

/** 拉取动态，统计自上次查看后的新条目数，更新角标。 */
async function refreshBadge(): Promise<void> {
  try {
    const cfg = await readSyncConfig()
    const bili = cfg?.bili ?? {}
    const mids: string[] =
      bili.onlySubscribed && Array.isArray(bili.subscribedMids) ? bili.subscribedMids : []

    let raw: any[]
    if (mids.length) {
      const settled = await Promise.allSettled(mids.slice(0, 60).map(fetchSpaceRawItems))
      raw = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value.slice(0, 5) : []))
    } else {
      raw = await fetchAllRawItems()
    }

    const items = dedupeAndSortItems(raw)
    const seen = await getSeenTs()
    const count = seen === 0 ? 0 : items.filter((it) => itemTs(it) > seen).length
    if (seen === 0) await setSeenTs(Date.now()) // 首次不打扰，建立基线
    await setBadge(count)
  } catch {
    /* 未登录 / 风控 / 网络问题：静默，不报错 */
  }
}

// ── 消息通道 ─────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const ok = (data: unknown) => sendResponse({ ok: true, data })
  const fail = (e: unknown) =>
    sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e) })

  switch (message?.type) {
    case 'bili:nav':
      getNav().then(ok).catch(fail)
      return true // 异步响应
    case 'bili:updates':
      if (message?.page) {
        getUpdatesPage(Array.isArray(message?.mids) ? message.mids : [], message?.cursor ?? {}).then(ok).catch(fail)
      } else {
        getUpdates(Array.isArray(message?.mids) ? message.mids : []).then(ok).catch(fail)
      }
      return true
    case 'bili:followings':
      getFollowings().then(ok).catch(fail)
      return true
    case 'feed:updates':
      getPlatformFeed(message?.platformId, message?.settings).then(ok).catch(fail)
      return true
    case 'bili:seen':
      // 打开新标签页即视为已查看：清角标 + 重置基线时间
      setSeenTs(Date.now())
        .then(() => setBadge(0))
        .then(() => ok({ ok: true }))
        .catch(fail)
      return true
    case 'search:html':
      if (sender.id !== chrome.runtime.id) {
        sendResponse({ ok: false, code: 'unsafe', error: '拒绝非本扩展发起的搜索请求' })
        return false
      }
      fetchSearchHtml(String(message?.url ?? ''), String(message?.requestId ?? ''))
        .then(ok)
        .catch((error) => sendResponse({
          ok: false,
          code: error instanceof SearchProxyError ? error.code : 'network',
          error: error instanceof Error ? error.message : String(error),
        }))
      return true
    case 'search:cancel': {
      if (sender.id !== chrome.runtime.id) return false
      const requestId = String(message?.requestId ?? '')
      searchRequests.get(requestId)?.abort('cancelled')
      sendResponse({ ok: true, data: { cancelled: true } })
      return false
    }
    case 'ping':
      sendResponse({ type: 'pong', at: Date.now() })
      return false
    default:
      return false
  }
})

export {}
