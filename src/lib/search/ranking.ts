import type { EnginePageResult, SearchSourceType, WebSearchResult } from './types'

const RRF_K = 60

export function aggregateFirstPage(pages: EnginePageResult[], limit = 20): WebSearchResult[] {
  const merged = mergePages([], pages)
  return [...merged.values()].sort((a, b) => b.score - a.score).slice(0, limit)
}

export function appendPageResultsStable(existing: WebSearchResult[], pages: EnginePageResult[]): WebSearchResult[] {
  const merged = mergePages(existing, pages)
  const existingKeys = new Set(existing.map((result) => canonicalUrl(result.url)))
  const preserved = existing.map((result) => merged.get(canonicalUrl(result.url)) ?? result)
  const additions = [...merged.entries()]
    .filter(([key]) => !existingKeys.has(key))
    .map(([, result]) => result)
    .sort((a, b) => b.score - a.score)
  return [...preserved, ...additions]
}

function mergePages(existing: WebSearchResult[], pages: EnginePageResult[]): Map<string, WebSearchResult> {
  const merged = new Map(existing.map((result) => [canonicalUrl(result.url), structuredClone(result)]))
  for (const page of pages) {
    for (const result of page.results) {
      const key = canonicalUrl(result.url)
      const hit = { engineId: page.engine.id, engineName: page.engine.name, rank: result.rank, page: page.page }
      const current = merged.get(key)
      if (current) {
        if (!current.hits.some((item) => item.engineId === hit.engineId && item.page === hit.page)) current.hits.push(hit)
        if (!current.queryIds.includes(page.query.id)) current.queryIds.push(page.query.id)
        if (result.snippet.length > current.snippet.length) current.snippet = result.snippet
        current.score += 1 / (RRF_K + result.rank + (page.page - 1) * 10)
        continue
      }
      merged.set(key, {
        id: `result-${hashString(key)}`,
        title: result.title,
        url: key,
        displayUrl: displayHost(key),
        snippet: result.snippet,
        hits: [hit],
        queryIds: [page.query.id],
        score: 1 / (RRF_K + result.rank + (page.page - 1) * 10),
        sourceType: classifySource(key, result.title, result.snippet),
      })
    }
  }
  return merged
}

export function canonicalUrl(url: string): string {
  try {
    const parsed = new URL(url)
    parsed.hash = ''
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^utm_/i.test(key) || /^(gclid|fbclid|spm|from|ref|source)$/i.test(key)) parsed.searchParams.delete(key)
    }
    return parsed.toString().replace(/\/$/, '')
  } catch {
    return url
  }
}

function classifySource(url: string, title: string, snippet: string): SearchSourceType {
  const host = displayHost(url).toLowerCase()
  const text = `${title} ${snippet}`.toLowerCase()
  if (/\.(gov|gov\.cn|mil|edu)(\.|$)/.test(host) || /(官方|官网|委员会|人民政府|official|documentation)/i.test(text)) return 'official'
  if (/(公告|声明|新闻稿|财报|研究报告|原文|press release|announcement|changelog)/i.test(text)) return 'primary'
  if (/(news|新闻|日报|时报|电视台|通讯社|magazine|journal)/i.test(`${host} ${text}`)) return 'reporting'
  return 'other'
}

function displayHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function hashString(input: string): string {
  let hash = 0
  for (let index = 0; index < input.length; index++) {
    hash = (hash << 5) - hash + input.charCodeAt(index)
    hash |= 0
  }
  return Math.abs(hash).toString(36)
}
