import type { SearchEngine } from '@/lib/types'
import type { AISettings } from './types'
import { chatStream, resolveModel } from './gateway'

export type SearchStageId = 'planning' | 'searching' | 'ranking' | 'synthesizing'
export type SearchStageState = 'pending' | 'running' | 'done' | 'error'
export type SearchMode = 'news' | 'web'

export interface SearchStage {
  id: SearchStageId
  label: string
  state: SearchStageState
  detail?: string
}

export interface SearchPlan {
  queries: string[]
  engines: SearchEngine[]
  mode: SearchMode
}

export interface AISearchSource {
  id: string
  title: string
  url: string
  displayUrl: string
  snippet: string
  engineName: string
  rank: number
  score: number
  kind: 'result' | 'search-page'
  citationIndex?: number
}

export interface RunAISearchOptions {
  signal?: AbortSignal
  onPlan?: (plan: SearchPlan) => void
  onStage?: (stage: Pick<SearchStage, 'id' | 'state' | 'detail'>) => void
  onSources?: (sources: AISearchSource[]) => void
  onAnswerDelta?: (delta: string) => void
}

const FALLBACK_ENGINES: SearchEngine[] = [
  { id: 'bing', name: 'Bing', urlTemplate: 'https://www.bing.com/search?q=%s' },
  { id: 'google', name: 'Google', urlTemplate: 'https://www.google.com/search?q=%s' },
]

const SEARCH_PAGE_TEXT_LIMIT = 480_000
const SEARCH_TIMEOUT_MS = 8_500
const READ_TIMEOUT_MS = 7_500
const MAX_READ_SOURCES = 6

const NEWS_SOURCES: Array<Pick<AISearchSource, 'title' | 'url' | 'snippet'>> = [
  {
    title: '央视网新闻',
    url: 'https://news.cctv.com/',
    snippet: '央视网新闻首页，覆盖国内、国际、财经、社会等要闻。',
  },
  {
    title: '新华网',
    url: 'https://www.news.cn/',
    snippet: '新华社主办的综合新闻门户，滚动发布国内外重要新闻。',
  },
  {
    title: '中国新闻网',
    url: 'https://www.chinanews.com.cn/',
    snippet: '中国新闻网首页，提供国内、国际、财经、社会新闻。',
  },
  {
    title: '央视网国内新闻',
    url: 'https://news.cctv.com/china/',
    snippet: '央视网国内新闻频道，聚合国内时政和社会新闻。',
  },
]

export const DEFAULT_SEARCH_STAGES: SearchStage[] = [
  { id: 'planning', label: '理解问题', state: 'pending' },
  { id: 'searching', label: '扩展检索', state: 'pending' },
  { id: 'ranking', label: '读取信源', state: 'pending' },
  { id: 'synthesizing', label: '综合回答', state: 'pending' },
]

export function createSearchUrl(engine: SearchEngine, query: string): string {
  return engine.urlTemplate.replace('%s', encodeURIComponent(query))
}

export function pickSearchEngines(engines: SearchEngine[], preferredId?: string): SearchEngine[] {
  const usable = engines.filter((engine) => isUsableSearchEngine(engine))
  const pool = usable.length ? usable : FALLBACK_ENGINES
  const preferred = preferredId ? pool.find((engine) => engine.id === preferredId) : undefined
  const ordered = preferred ? [preferred, ...pool.filter((engine) => engine.id !== preferred.id)] : pool

  return [...ordered].sort((a, b) => enginePriority(a) - enginePriority(b)).slice(0, 3)
}

export function buildSearchQueries(rawQuery: string): string[] {
  const query = rawQuery.replace(/\s+/g, ' ').trim()
  if (!query) return []

  const mode = detectSearchMode(query)
  if (mode === 'news') return buildNewsQueries(query)

  const cjk = /[\u3400-\u9fff]/.test(query)
  const temporal = /(最新|今天|最近|今年|价格|新闻|发布|对比|评测|latest|recent|today|news|price|review|compare)/i.test(query)
  const official = /(官方|文档|api|sdk|规范|标准|配置|documentation|docs|spec|standard)/i.test(query)
  const variants = [
    query,
    temporal
      ? cjk
        ? `${query} 最新 信息 来源`
        : `${query} latest sources`
      : cjk
        ? `${query} 资料 来源`
        : `${query} overview sources`,
    official
      ? cjk
        ? `${query} 官方 文档`
        : `${query} official documentation`
      : cjk
        ? `${query} 可信 来源`
        : `${query} credible sources`,
  ]

  return [...new Set(variants)].slice(0, 3)
}

export async function runAISearch(
  query: string,
  ai: AISettings,
  searchEngines: SearchEngine[],
  preferredEngineId: string | undefined,
  opts: RunAISearchOptions = {},
): Promise<{ sources: AISearchSource[]; plan: SearchPlan }> {
  const signal = opts.signal
  throwIfAborted(signal)

  opts.onStage?.({ id: 'planning', state: 'running' })
  const mode = detectSearchMode(query)
  const plan = {
    queries: buildSearchQueries(query),
    engines: pickSearchEngines(searchEngines, preferredEngineId),
    mode,
  }
  opts.onPlan?.(plan)
  opts.onStage?.({
    id: 'planning',
    state: 'done',
    detail: `${mode === 'news' ? '新闻' : '网页'} · ${plan.queries.length} 个检索式 · ${plan.engines.map((engine) => engine.name).join(' / ')}`,
  })

  opts.onStage?.({ id: 'searching', state: 'running' })
  const rawSources = await collectSources(plan, query, signal)
  const initialSources = rawSources.length ? rankSources(query, rawSources) : []
  opts.onSources?.(initialSources)
  opts.onStage?.({
    id: 'searching',
    state: rawSources.length ? 'done' : 'error',
    detail: rawSources.length ? `找到 ${rawSources.length} 条候选信源` : '没有拿到真实搜索结果',
  })

  opts.onStage?.({ id: 'ranking', state: 'running', detail: '正在读取网页摘要' })
  const enrichedSources = rawSources.length
    ? await enrichSources(query, initialSources, signal, opts.onSources)
    : fallbackSourceEntries(plan, query)
  const sources = rankSources(query, enrichedSources)
  opts.onSources?.(sources)
  opts.onStage?.({
    id: 'ranking',
    state: rawSources.length ? 'done' : 'error',
    detail: rawSources.length ? `保留 ${sources.length} 个可引用信源` : '仅保留搜索入口',
  })

  const realSources = sources.filter((source) => source.kind === 'result' && hasUsefulSnippet(source))
  if (!realSources.length) {
    opts.onStage?.({ id: 'synthesizing', state: 'error', detail: '缺少可用信源' })
    throw new Error('没有拿到可用信源：搜索引擎可能拦截、超时或返回空页面。请稍后重试，或在扩展安装态使用。')
  }

  const target = resolveModel(ai)
  if (!target) {
    opts.onStage?.({ id: 'synthesizing', state: 'error', detail: '未配置可用模型' })
    throw new Error('尚未配置可用模型：请在「设置 → AI 模型」中填写 API Key 并启用默认对话模型。')
  }

  opts.onStage?.({ id: 'synthesizing', state: 'running', detail: target.providerName })
  for await (const delta of chatStream(
    target,
    [
      {
        role: 'system',
        content:
          '你是新标签页内的 AI 搜索助手。你会基于用户问题和已检索到的真实信源摘要作答。要求：中文回答；优先给出直接结论；使用 [1]、[2] 这样的编号引用信源；不能引用“搜索入口”；信源不足时明确说明限制；不要编造未出现在信源中的事实。',
      },
      {
        role: 'user',
        content: buildSynthesisPrompt(query, plan, realSources),
      },
    ],
    { signal, temperature: 0.25, maxTokens: 1400 },
  )) {
    opts.onAnswerDelta?.(delta)
  }
  opts.onStage?.({ id: 'synthesizing', state: 'done', detail: target.providerName })

  return { sources, plan }
}

async function collectSources(
  plan: SearchPlan,
  originalQuery: string,
  signal?: AbortSignal,
): Promise<AISearchSource[]> {
  const seeded = plan.mode === 'news' ? seededNewsSources(originalQuery) : []
  const tasks: Array<Promise<AISearchSource[]>> = []
  for (const engine of plan.engines) {
    for (const query of plan.queries.slice(0, plan.mode === 'news' ? 3 : 2)) {
      tasks.push(searchEngine(engine, query, signal))
    }
  }

  const settled = await Promise.allSettled(tasks)
  return [...seeded, ...settled.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))]
}

async function searchEngine(engine: SearchEngine, query: string, signal?: AbortSignal): Promise<AISearchSource[]> {
  throwIfAborted(signal)
  const url = createSearchUrl(engine, query)
  const html = await fetchRemoteText(url, signal, SEARCH_TIMEOUT_MS)
  throwIfAborted(signal)
  return parseSearchResults(engine, html, url).slice(0, 8)
}

async function enrichSources(
  query: string,
  sources: AISearchSource[],
  signal?: AbortSignal,
  onSources?: (sources: AISearchSource[]) => void,
): Promise<AISearchSource[]> {
  const next = [...sources]
  const readTargets = next.filter((source) => source.kind === 'result').slice(0, MAX_READ_SOURCES)
  await Promise.allSettled(
    readTargets.map(async (source) => {
      const html = await fetchRemoteText(source.url, signal, READ_TIMEOUT_MS)
      const extracted = extractReadableSnippet(html, source.url, query)
      if (extracted) {
        const i = next.findIndex((item) => item.id === source.id)
        if (i >= 0) {
          next[i] = {
            ...next[i],
            snippet: mergeSnippets(extracted, next[i].snippet),
          }
          onSources?.(rankSources(query, next))
        }
      }
    }),
  )
  return next
}

async function fetchRemoteText(url: string, signal: AbortSignal | undefined, timeoutMs: number): Promise<string> {
  return withTimeout(signal, timeoutMs, async (activeSignal) => {
    if (canUseChromeRuntime()) {
      const res = await sendChromeMessage<{ ok: boolean; data?: { text: string }; error?: string }>(
        { type: 'search:html', url },
        activeSignal,
      )
      if (!res?.ok || !res.data) throw new Error(res?.error ?? '搜索请求失败')
      return res.data.text
    }

    const viaDevProxy = await fetchViaDevProxy(url, activeSignal)
    if (viaDevProxy) return viaDevProxy

    const res = await fetch(url, {
      signal: activeSignal,
      headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
    })
    if (!res.ok) throw new Error(`请求失败：HTTP ${res.status}`)
    return (await res.text()).slice(0, SEARCH_PAGE_TEXT_LIMIT)
  })
}

async function fetchViaDevProxy(url: string, signal: AbortSignal): Promise<string | null> {
  if (!/^https?:$/.test(window.location.protocol) || !window.location.hostname) return null
  try {
    const res = await fetch(`/__ai_search_fetch?url=${encodeURIComponent(url)}`, { signal })
    if (res.status === 404) return null
    const json = await res.json()
    if (!json?.ok) throw new Error(json?.error ?? '代理请求失败')
    return String(json.data?.text ?? '')
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    return null
  }
}

function canUseChromeRuntime(): boolean {
  return typeof chrome !== 'undefined' && !!chrome.runtime?.id
}

function sendChromeMessage<T>(message: unknown, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'))
    signal?.addEventListener('abort', onAbort, { once: true })
    chrome.runtime.sendMessage(message, (response: T) => {
      signal?.removeEventListener('abort', onAbort)
      const err = chrome.runtime.lastError
      if (err) reject(new Error(err.message))
      else resolve(response)
    })
  })
}

function parseSearchResults(engine: SearchEngine, html: string, pageUrl: string): AISearchSource[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const id = engine.id.toLowerCase()
  if (id.includes('google')) return parseGoogle(engine, doc, pageUrl)
  if (id.includes('bing')) return parseBing(engine, doc, pageUrl)
  if (id.includes('baidu')) return parseBaidu(engine, doc, pageUrl)
  return parseGeneric(engine, doc, pageUrl)
}

function parseGoogle(engine: SearchEngine, doc: Document, pageUrl: string): AISearchSource[] {
  return Array.from(doc.querySelectorAll('a h3'))
    .map((heading, index) => {
      const anchor = heading.closest('a')
      const container = heading.closest('div')?.parentElement?.parentElement ?? heading.parentElement
      return sourceFromParts(
        engine,
        textOf(heading),
        anchor?.getAttribute('href') ?? '',
        cleanSnippet(textOf(container), textOf(heading)),
        index + 1,
        pageUrl,
      )
    })
    .filter((source): source is AISearchSource => source !== null)
}

function parseBing(engine: SearchEngine, doc: Document, pageUrl: string): AISearchSource[] {
  return Array.from(doc.querySelectorAll('li.b_algo'))
    .map((item, index) => {
      const anchor = item.querySelector('h2 a')
      const title = textOf(anchor)
      const snippet = textOf(item.querySelector('.b_caption p, p'))
      return sourceFromParts(engine, title, anchor?.getAttribute('href') ?? '', snippet, index + 1, pageUrl)
    })
    .filter((source): source is AISearchSource => source !== null)
}

function parseBaidu(engine: SearchEngine, doc: Document, pageUrl: string): AISearchSource[] {
  if (/安全验证|captcha/i.test(textOf(doc.body))) return []
  return Array.from(doc.querySelectorAll('h3 a'))
    .map((anchor, index) => {
      const container = anchor.closest('[class*="result"], [class*="c-container"]') ?? anchor.parentElement
      return sourceFromParts(
        engine,
        textOf(anchor),
        anchor.getAttribute('href') ?? '',
        cleanSnippet(textOf(container), textOf(anchor)),
        index + 1,
        pageUrl,
      )
    })
    .filter((source): source is AISearchSource => source !== null)
}

function parseGeneric(engine: SearchEngine, doc: Document, pageUrl: string): AISearchSource[] {
  return Array.from(doc.querySelectorAll('a[href]'))
    .map((anchor, index) => {
      const title = textOf(anchor)
      const container = anchor.closest('article, section, li, div') ?? anchor.parentElement
      return sourceFromParts(
        engine,
        title,
        anchor.getAttribute('href') ?? '',
        cleanSnippet(textOf(container), title),
        index + 1,
        pageUrl,
      )
    })
    .filter((source): source is AISearchSource => source !== null)
    .slice(0, 12)
}

function sourceFromParts(
  engine: SearchEngine,
  rawTitle: string,
  rawHref: string,
  rawSnippet: string,
  rank: number,
  pageUrl: string,
): AISearchSource | null {
  const title = squeeze(rawTitle, 120)
  const url = normalizeResultUrl(rawHref, pageUrl)
  if (!url || title.length < 4 || isNavigationText(title)) return null
  const displayUrl = displayHost(url)
  return {
    id: `${engine.id}-${hashString(`${title}:${url}`)}`,
    title,
    url,
    displayUrl,
    snippet: squeeze(rawSnippet, 420),
    engineName: engine.name,
    rank,
    score: 0,
    kind: 'result',
  }
}

function normalizeResultUrl(rawHref: string, pageUrl: string): string | null {
  if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return null
  let parsed: URL
  try {
    parsed = new URL(rawHref, pageUrl)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null

  if (parsed.hostname.includes('google.') && parsed.pathname === '/url') {
    const target = parsed.searchParams.get('q') ?? parsed.searchParams.get('url')
    return target ? normalizeResultUrl(target, pageUrl) : null
  }

  if (parsed.hostname.includes('bing.com') && parsed.pathname === '/ck/a') {
    const target = parsed.searchParams.get('u')
    if (target?.startsWith('http')) return normalizeResultUrl(target, pageUrl)
  }

  if (isSearchUtilityUrl(parsed)) return null
  parsed.hash = ''
  return parsed.toString()
}

function isSearchUtilityUrl(url: URL): boolean {
  const path = url.pathname.toLowerCase()
  const host = url.hostname.toLowerCase()
  if (path.includes('/search') || path.includes('/preferences') || path.includes('/settings')) return true
  if (host.includes('accounts.google') || host.includes('support.google')) return true
  return false
}

function seededNewsSources(query: string): AISearchSource[] {
  return NEWS_SOURCES.map((source, index) => ({
    id: `news-seed-${hashString(source.url)}`,
    title: source.title,
    url: source.url,
    displayUrl: displayHost(source.url),
    snippet: source.snippet,
    engineName: '新闻源',
    rank: index + 1,
    score: 120 - index * 5 + (tokenize(query).some((term) => source.title.includes(term)) ? 10 : 0),
    kind: 'result',
  }))
}

function fallbackSourceEntries(plan: SearchPlan, query: string): AISearchSource[] {
  return plan.engines.map((engine, index) => {
    const url = createSearchUrl(engine, query)
    return {
      id: `${engine.id}-search-entry`,
      title: `${engine.name} 搜索：${query}`,
      url,
      displayUrl: displayHost(url),
      snippet: '搜索结果页暂时无法自动解析，可打开此入口查看完整结果。',
      engineName: engine.name,
      rank: index + 1,
      score: 0,
      kind: 'search-page',
    }
  })
}

function rankSources(query: string, sources: AISearchSource[]): AISearchSource[] {
  const terms = tokenize(query)
  const seen = new Map<string, AISearchSource>()

  for (const source of sources) {
    const key = canonicalUrl(source.url)
    const existing = seen.get(key)
    const scored = { ...source, score: Math.max(source.score, sourceScore(source, terms)) }
    if (!existing) {
      seen.set(key, scored)
      continue
    }
    if (!existing.engineName.includes(scored.engineName)) {
      existing.engineName = `${existing.engineName} / ${scored.engineName}`
    }
    existing.score = Math.max(existing.score, scored.score) + 4
    if (scored.snippet.length > existing.snippet.length) existing.snippet = scored.snippet
  }

  return [...seen.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((source, index) => ({ ...source, citationIndex: index + 1 }))
}

function sourceScore(source: AISearchSource, terms: string[]): number {
  const text = `${source.title} ${source.snippet} ${source.displayUrl}`.toLowerCase()
  const termScore = terms.reduce((sum, term) => (text.includes(term.toLowerCase()) ? sum + 12 : sum), 0)
  const freshnessHint = /(202[4-9]|最新|今日|今天|today|latest|recent|news)/i.test(text) ? 10 : 0
  const sourceHint = /(news|cctv|xinhuanet|chinanews|央视|新华|中新网|财经|头条|热榜)/i.test(text) ? 14 : 0
  const kindPenalty = source.kind === 'search-page' ? -60 : 0
  return Math.round(90 - source.rank * 4 + termScore + freshnessHint + sourceHint + kindPenalty)
}

function extractReadableSnippet(html: string, pageUrl: string, query: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  removeNoisyNodes(doc)

  const title = textOf(doc.querySelector('h1')) || textOf(doc.querySelector('title'))
  const desc = textOf(
    doc.querySelector('meta[name="description"], meta[property="og:description"]') as HTMLMetaElement | null,
  )
  const headlines = collectHeadlines(doc, pageUrl)
  const paragraphs = Array.from(doc.querySelectorAll('article p, main p, .content p, .article p, p'))
    .map((p) => textOf(p))
    .filter((text) => isUsefulSentence(text))
    .slice(0, 5)

  const queryLooksNews = detectSearchMode(query) === 'news'
  if (queryLooksNews && headlines.length >= 3) {
    return squeeze(`页面要点：${headlines.slice(0, 10).join('；')}`, 900)
  }

  const parts = [title, desc, ...paragraphs].filter(Boolean)
  if (parts.length) return squeeze(parts.join('。'), 900)
  if (headlines.length) return squeeze(`页面要点：${headlines.slice(0, 8).join('；')}`, 800)
  return ''
}

function collectHeadlines(doc: Document, pageUrl: string): string[] {
  const host = displayHost(pageUrl)
  const candidates = Array.from(
    doc.querySelectorAll('article a[href], main a[href], h1, h2, h3, .title a[href], .tit a[href], a[href]'),
  )
    .map((node) => ({
      text: normalizeHeadline(textOf(node)),
      href: node instanceof HTMLAnchorElement ? node.href : '',
    }))
    .filter((item) => isUsefulHeadline(item.text, item.href, host))
    .sort((a, b) => headlinePriority(b) - headlinePriority(a))
    .map((item) => item.text)

  return unique(candidates).slice(0, 16)
}

function removeNoisyNodes(doc: Document): void {
  doc
    .querySelectorAll('script, style, noscript, svg, canvas, iframe, nav, footer, form, input, button')
    .forEach((node) => node.remove())
}

function mergeSnippets(primary: string, fallback: string): string {
  if (!fallback || primary.includes(fallback) || primary.length > 520) return primary
  return squeeze(`${primary}。搜索摘要：${fallback}`, 900)
}

function hasUsefulSnippet(source: AISearchSource): boolean {
  return source.snippet.length > 28 && !source.snippet.includes('搜索结果页暂时无法自动解析')
}

function buildSynthesisPrompt(query: string, plan: SearchPlan, sources: AISearchSource[]): string {
  const sourceText = sources
    .map(
      (source) =>
        `[${source.citationIndex}] ${source.title}\n来源：${source.displayUrl}（${source.engineName}）\n摘要：${source.snippet || '无摘要'}\n链接：${source.url}`,
    )
    .join('\n\n')

  return [
    `用户问题：${query}`,
    `搜索模式：${plan.mode === 'news' ? '新闻检索' : '网页检索'}`,
    `检索式：${plan.queries.join(' / ')}`,
    `信源：\n${sourceText || '未获得可用信源。'}`,
    '请综合回答。不要把搜索入口当作新闻或事实来源；如果信源只包含新闻首页标题，请说明这是基于新闻首页可见条目的概览。',
  ].join('\n\n')
}

function detectSearchMode(query: string): SearchMode {
  return /(新闻|要闻|头条|热点|热搜|发生了什么|今日|今天|news|headline|headlines|breaking)/i.test(query)
    ? 'news'
    : 'web'
}

function buildNewsQueries(query: string): string[] {
  const date = new Date()
  const dateText = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
  const broad = /^(今天|今日).*(新闻|热点|头条|要闻)|新闻吗|有什么新闻|news today|today.*news/i.test(query)
  const variants = broad
    ? [
        '今日新闻 热点',
        `${dateText} 新闻`,
        '今日要闻 央视 新华网 中国新闻网',
        '今日国际新闻 财经新闻 科技新闻',
      ]
    : [query, `${query} 最新`, `${query} 新闻 来源`, `${dateText} ${query}`]
  return unique(variants).slice(0, 4)
}

function isUsableSearchEngine(engine: SearchEngine): boolean {
  if (!engine.urlTemplate.includes('%s')) return false
  const lower = `${engine.id} ${engine.name} ${engine.urlTemplate}`.toLowerCase()
  if (lower.includes('tavily.com/search')) return false
  return true
}

function enginePriority(engine: SearchEngine): number {
  const id = engine.id.toLowerCase()
  if (id.includes('bing')) return 0
  if (id.includes('google')) return 1
  if (id.includes('baidu')) return 2
  return 3
}

function tokenize(query: string): string[] {
  const latin = query.toLowerCase().match(/[a-z0-9][a-z0-9-]{1,}/g) ?? []
  const cjk = query.match(/[\u3400-\u9fff]{2,}/g) ?? []
  return unique([...latin, ...cjk]).slice(0, 10)
}

function textOf(node: Element | null | undefined): string {
  if (!node) return ''
  if (node instanceof HTMLMetaElement) return (node.content ?? '').replace(/\s+/g, ' ').trim()
  return (node.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function cleanSnippet(text: string, title: string): string {
  return text.replace(title, '').replace(/\s+/g, ' ').trim()
}

function normalizeHeadline(text: string): string {
  return text
    .replace(/['"+]+data\.[a-z]+['"+]+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function headlinePriority(item: { text: string; href: string }): number {
  let score = 0
  if (/\/20\d{2}[-/]\d{2}|20\d{6}|ARTI|VIDE/i.test(item.href)) score += 5
  if (/[。！？?]$/.test(item.text)) score += 1
  if (/^\d+\s/.test(item.text)) score += 2
  if (/(习近平|大会|发布|报告|政策|国际|财经|科技|产业|预警|通报|回应|会见)/.test(item.text)) score += 2
  return score
}

function isUsefulHeadline(text: string, href: string, host: string): boolean {
  if (text.length < 8 || text.length > 90) return false
  if (/^(首页|新闻|视频|图片|直播|专题|滚动|登录|注册|客户端|更多|下载|搜索|邮箱|广告|Previous|Next)$/i.test(text)) return false
  if (/[{}<>]|data\.|function|\$\(/i.test(text)) return false
  if (/(API 开放平台|今日简报|即时写作|今日历|今日解忧|今日热卖|百晓生 AI|榜眼数据|客户端|法人微博|新浪法人微博|Português|English|Français|Español|Русский|日本語|한국어)/i.test(text)) return false
  if (/^(国家国际发展合作署|中国互联网联合辟谣平台|上海企业走出去服务平台|铸牢中华民族共同体意识|中国—东盟商贸资讯平台)$/.test(text)) return false
  if (href && /javascript:|#|mailto:/.test(href)) return false
  if (text.includes(host)) return false
  return /[\u3400-\u9fff]{4,}|[a-zA-Z]{6,}/.test(text)
}

function isUsefulSentence(text: string): boolean {
  if (text.length < 24 || text.length > 380) return false
  if (/[{}<>]|function|\$\(/i.test(text)) return false
  return /[\u3400-\u9fff]{8,}|[a-zA-Z]{20,}/.test(text)
}

function squeeze(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

function displayHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function canonicalUrl(url: string): string {
  try {
    const parsed = new URL(url)
    parsed.hash = ''
    return parsed.toString().replace(/\/$/, '')
  } catch {
    return url
  }
}

function isNavigationText(text: string): boolean {
  return /^(更多|图片|视频|新闻|地图|登录|设置|缓存|翻译|images|videos|news|maps|sign in|settings)$/i.test(text)
}

function hashString(input: string): string {
  let hash = 0
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash).toString(36)
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)]
}

function withTimeout<T>(
  parentSignal: AbortSignal | undefined,
  timeoutMs: number,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const ac = new AbortController()
  const timer = window.setTimeout(() => ac.abort(), timeoutMs)
  const onAbort = () => ac.abort()
  parentSignal?.addEventListener('abort', onAbort, { once: true })
  return run(ac.signal).finally(() => {
    window.clearTimeout(timer)
    parentSignal?.removeEventListener('abort', onAbort)
  })
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}
