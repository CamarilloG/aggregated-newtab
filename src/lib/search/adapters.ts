import type { SearchEngine } from '@/lib/types'
import { createRequestId, fetchSearchHtml, SearchFetchError } from './transport'
import type { EnginePageResult, ParsedSearchResult, SearchQuery } from './types'

export function createEngineSearchUrl(engine: SearchEngine, query: string, page = 1): string {
  const url = new URL(engine.urlTemplate.replace('%s', encodeURIComponent(query)))
  const id = engine.id.toLowerCase()
  if (page > 1) {
    if (id.includes('google')) url.searchParams.set('start', String((page - 1) * 10))
    else if (id.includes('bing')) url.searchParams.set('first', String((page - 1) * 10 + 1))
    else if (id.includes('baidu')) url.searchParams.set('pn', String((page - 1) * 10))
  }
  return url.toString()
}

export async function searchEnginePage(
  engine: SearchEngine,
  query: SearchQuery,
  page: number,
  sessionId: string,
  signal?: AbortSignal,
): Promise<EnginePageResult> {
  const nativeUrl = createEngineSearchUrl(engine, query.text, page)
  const html = await fetchSearchHtml(nativeUrl, createRequestId(`${sessionId}-${engine.id}-${query.id}-${page}`), signal)
  const blocked = detectBlockedPage(html)
  if (blocked) throw new SearchFetchError('blocked', blocked)
  const results = parseSearchResults(engine, html, nativeUrl)
  return {
    engine,
    query,
    page,
    results,
    hasMore: isKnownPagedEngine(engine) && results.length >= 5,
    nativeUrl,
  }
}

export function parseSearchResults(engine: SearchEngine, html: string, pageUrl: string): ParsedSearchResult[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const id = engine.id.toLowerCase()
  const parsed = id.includes('google')
    ? parseGoogle(doc, pageUrl)
    : id.includes('bing')
      ? parseBing(doc, pageUrl)
      : id.includes('baidu')
        ? parseBaidu(doc, pageUrl)
        : parseGeneric(doc, pageUrl)
  return dedupeParsed(parsed).slice(0, 20)
}

export function detectBlockedPage(html: string): string | null {
  const text = new DOMParser().parseFromString(html, 'text/html').body?.textContent ?? ''
  if (/captcha|unusual traffic|安全验证|请输入验证码|人机验证|访问过于频繁/i.test(text)) return '搜索引擎要求人机验证'
  if (/sign in to continue|登录后继续|请先登录/i.test(text) && text.length < 12_000) return '搜索引擎要求登录'
  return null
}

function parseGoogle(doc: Document, pageUrl: string): ParsedSearchResult[] {
  return Array.from(doc.querySelectorAll('a h3')).flatMap((heading, index) => {
    const anchor = heading.closest('a')
    const title = textOf(heading)
    const container = heading.closest('[data-snhf], [data-header-feature], div')?.parentElement ?? heading.parentElement
    return buildParsed(title, anchor?.getAttribute('href') ?? '', cleanSnippet(textOf(container), title), index + 1, pageUrl)
  })
}

function parseBing(doc: Document, pageUrl: string): ParsedSearchResult[] {
  return Array.from(doc.querySelectorAll('li.b_algo')).flatMap((item, index) => {
    const anchor = item.querySelector('h2 a')
    return buildParsed(textOf(anchor), anchor?.getAttribute('href') ?? '', textOf(item.querySelector('.b_caption p, p')), index + 1, pageUrl)
  })
}

function parseBaidu(doc: Document, pageUrl: string): ParsedSearchResult[] {
  return Array.from(doc.querySelectorAll('h3 a')).flatMap((anchor, index) => {
    const container = anchor.closest('[class*="result"], [class*="c-container"]') ?? anchor.parentElement
    const title = textOf(anchor)
    return buildParsed(title, anchor.getAttribute('href') ?? '', cleanSnippet(textOf(container), title), index + 1, pageUrl)
  })
}

function parseGeneric(doc: Document, pageUrl: string): ParsedSearchResult[] {
  return Array.from(doc.querySelectorAll('article a[href], main a[href], h2 a[href], h3 a[href]')).flatMap((anchor, index) => {
    const title = textOf(anchor)
    const container = anchor.closest('article, section, li, div') ?? anchor.parentElement
    return buildParsed(title, anchor.getAttribute('href') ?? '', cleanSnippet(textOf(container), title), index + 1, pageUrl)
  })
}

function buildParsed(title: string, href: string, snippet: string, rank: number, pageUrl: string): ParsedSearchResult[] {
  const url = normalizeResultUrl(href, pageUrl)
  const cleanTitle = squeeze(title, 160)
  if (!url || cleanTitle.length < 4 || /^(更多|图片|视频|新闻|地图|登录|设置|more|images|videos|news|maps)$/i.test(cleanTitle)) return []
  return [{ title: cleanTitle, url, snippet: squeeze(snippet, 500), rank }]
}

export function normalizeResultUrl(rawHref: string, pageUrl: string): string | null {
  if (!rawHref || /^(#|javascript:|mailto:)/i.test(rawHref)) return null
  try {
    const parsed = new URL(rawHref, pageUrl)
    if (!/^https?:$/.test(parsed.protocol)) return null
    if (parsed.hostname.includes('google.') && parsed.pathname === '/url') {
      const target = parsed.searchParams.get('q') ?? parsed.searchParams.get('url')
      return target ? normalizeResultUrl(target, pageUrl) : null
    }
    if (parsed.hostname.includes('bing.com') && parsed.pathname === '/ck/a') {
      const target = parsed.searchParams.get('u')
      const decoded = target ? decodeBingTarget(target) : null
      if (decoded) return normalizeResultUrl(decoded, pageUrl)
    }
    if (/\/search|\/preferences|\/settings/.test(parsed.pathname.toLowerCase())) return null
    parsed.hash = ''
    return parsed.toString()
  } catch {
    return null
  }
}

function decodeBingTarget(value: string): string | null {
  if (/^https?:/i.test(value)) return value
  const encoded = value.startsWith('a1') ? value.slice(2) : value
  try {
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
    const decoded = atob(padded)
    return /^https?:/i.test(decoded) ? decoded : null
  } catch {
    return null
  }
}

function isKnownPagedEngine(engine: SearchEngine): boolean {
  return /(google|bing|baidu)/i.test(engine.id)
}

function dedupeParsed(results: ParsedSearchResult[]): ParsedSearchResult[] {
  const seen = new Set<string>()
  return results.filter((result) => {
    const key = canonicalResultUrl(result.url)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function canonicalResultUrl(url: string): string {
  const parsed = new URL(url)
  for (const key of [...parsed.searchParams.keys()]) {
    if (/^utm_/i.test(key) || /^(gclid|fbclid|spm|from)$/i.test(key)) parsed.searchParams.delete(key)
  }
  return parsed.toString().replace(/\/$/, '')
}

function textOf(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function cleanSnippet(text: string, title: string): string {
  return text.replace(title, '').replace(/\s+/g, ' ').trim()
}

function squeeze(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}
