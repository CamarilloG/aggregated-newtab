// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SearchEngine } from '@/lib/types'
import { createEngineSearchUrl, detectBlockedPage, parseSearchResults } from '@/lib/search/adapters'
import { validateSummaryCitations } from '@/lib/search/ai'
import { aggregateFirstPage, appendPageResultsStable, canonicalUrl } from '@/lib/search/ranking'
import { fetchSearchHtml } from '@/lib/search/transport'
import type { EnginePageResult, SearchQuery } from '@/lib/search/types'

const ENGINES: Record<string, SearchEngine> = {
  google: { id: 'google', name: 'Google', urlTemplate: 'https://www.google.com/search?q=%s', enabled: true, priority: 0 },
  bing: { id: 'bing', name: 'Bing', urlTemplate: 'https://www.bing.com/search?q=%s', enabled: true, priority: 1 },
  baidu: { id: 'baidu', name: '百度', urlTemplate: 'https://www.baidu.com/s?wd=%s', enabled: true, priority: 2 },
}

const QUERY: SearchQuery = { id: 'original-1', text: '原始 关键词', kind: 'original' }

function page(engine: SearchEngine, pageNumber: number, results: EnginePageResult['results']): EnginePageResult {
  return { engine, query: QUERY, page: pageNumber, results, hasMore: true, nativeUrl: createEngineSearchUrl(engine, QUERY.text, pageNumber) }
}

describe('search engine adapters', () => {
  it('keeps the original query and applies engine-specific pagination', () => {
    const google = new URL(createEngineSearchUrl(ENGINES.google, QUERY.text, 2))
    const bing = new URL(createEngineSearchUrl(ENGINES.bing, QUERY.text, 2))
    const baidu = new URL(createEngineSearchUrl(ENGINES.baidu, QUERY.text, 2))
    expect(google.searchParams.get('q')).toBe(QUERY.text)
    expect(google.searchParams.get('start')).toBe('10')
    expect(bing.searchParams.get('q')).toBe(QUERY.text)
    expect(bing.searchParams.get('first')).toBe('11')
    expect(baidu.searchParams.get('wd')).toBe(QUERY.text)
    expect(baidu.searchParams.get('pn')).toBe('10')
  })

  it('parses Google, Bing and Baidu result cards', () => {
    const google = parseSearchResults(ENGINES.google, '<div><a href="https://example.com/a"><h3>Google result title</h3></a><div>Useful Google snippet text.</div></div>', 'https://www.google.com/search?q=x')
    const bing = parseSearchResults(ENGINES.bing, '<ol><li class="b_algo"><h2><a href="https://example.com/b">Bing result title</a></h2><div class="b_caption"><p>Useful Bing snippet.</p></div></li></ol>', 'https://www.bing.com/search?q=x')
    const baidu = parseSearchResults(ENGINES.baidu, '<div class="result c-container"><h3><a href="https://example.com/c">百度搜索结果标题</a></h3><div>百度结果摘要内容</div></div>', 'https://www.baidu.com/s?wd=x')
    expect(google[0]?.url).toBe('https://example.com/a')
    expect(bing[0]?.snippet).toContain('Useful Bing snippet')
    expect(baidu[0]?.title).toBe('百度搜索结果标题')
  })

  it('decodes Bing redirect targets', () => {
    const target = 'https://example.com/from-bing'
    const encoded = `a1${btoa(target)}`
    const html = `<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?u=${encodeURIComponent(encoded)}">Redirected result</a></h2><p>Redirect summary</p></li>`
    expect(parseSearchResults(ENGINES.bing, html, 'https://www.bing.com/search?q=x')[0]?.url).toBe(target)
  })

  it('detects captcha and traffic challenge pages', () => {
    expect(detectBlockedPage('<html><body>检测到 unusual traffic，请完成 captcha</body></html>')).toContain('人机验证')
  })
})

describe('request cancellation', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends a background cancel message when the session aborts', async () => {
    const messages: Array<{ type: string; requestId: string }> = []
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'test-extension',
        lastError: undefined,
        sendMessage: (message: { type: string; requestId: string }, callback?: (value: unknown) => void) => {
          messages.push(message)
          if (message.type === 'search:cancel') callback?.({ ok: true })
        },
      },
    })
    const controller = new AbortController()
    const pending = fetchSearchHtml('https://example.com', 'request-1', controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(messages).toContainEqual({ type: 'search:cancel', requestId: 'request-1' })
  })
})

describe('result aggregation', () => {
  it('deduplicates tracking URLs and preserves all engine hits', () => {
    const results = aggregateFirstPage([
      page(ENGINES.google, 1, [{ title: 'Shared result', url: 'https://example.com/doc?utm_source=google', snippet: 'Google summary', rank: 1 }]),
      page(ENGINES.bing, 1, [{ title: 'Shared result', url: 'https://example.com/doc', snippet: 'A longer Bing summary for the same result', rank: 2 }]),
    ])
    expect(results).toHaveLength(1)
    expect(results[0]?.hits).toHaveLength(2)
    expect(results[0]?.snippet).toContain('longer Bing')
    expect(canonicalUrl('https://example.com/doc?utm_source=x#g')).toBe('https://example.com/doc')
  })

  it('appends later pages without reordering existing results', () => {
    const first = aggregateFirstPage([page(ENGINES.google, 1, [
      { title: 'First', url: 'https://example.com/first', snippet: 'First result summary', rank: 1 },
      { title: 'Second', url: 'https://example.com/second', snippet: 'Second result summary', rank: 2 },
    ])])
    const next = appendPageResultsStable(first, [page(ENGINES.google, 2, [
      { title: 'Third', url: 'https://example.com/third', snippet: 'Third result summary', rank: 1 },
    ])])
    expect(next.map((result) => result.title)).toEqual(['First', 'Second', 'Third'])
  })
})

describe('AI citation validation', () => {
  it('keeps valid citations and removes out-of-range citations', () => {
    const validated = validateSummaryCitations('结论 [1]，错误引用 [9]。', 3)
    expect(validated.text).toBe('结论 [1]，错误引用 。')
    expect(validated.invalid).toBe(true)
  })
})
