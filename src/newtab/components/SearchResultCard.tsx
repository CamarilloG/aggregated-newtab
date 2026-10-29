import type { ReactNode } from 'react'
import type { WebSearchResult } from '@/lib/search/types'

interface SearchResultCardProps {
  result: WebSearchResult
  citationIndex?: number
  queryLabel: string
}

const SOURCE_LABELS = { official: '官方', primary: '一手', reporting: '媒体', other: '网页' } as const

export function SearchResultCard({ result, citationIndex, queryLabel }: SearchResultCardProps) {
  return (
    <article className="web-result-card" id={`search-result-${result.id}`}>
      <div className="web-result-meta">
        <span>{result.displayUrl}</span>
        <em className={`source-type ${result.sourceType}`}>{SOURCE_LABELS[result.sourceType]}</em>
        {citationIndex && <mark>AI 引用 [{citationIndex}]</mark>}
      </div>
      <h3>
        <a href={result.url} target="_blank" rel="noreferrer">{result.title}</a>
      </h3>
      <p>{result.snippet || '该结果没有可解析的摘要，可打开网页查看完整内容。'}</p>
      <footer>
        <span>{queryLabel}</span>
        {result.hits.map((hit) => (
          <span key={`${hit.engineId}-${hit.page}`}>
            {hit.engineName} · 第 {hit.page} 页 #{hit.rank}
          </span>
        ))}
        <a href={result.url} target="_blank" rel="noreferrer">打开网页 ↗</a>
      </footer>
    </article>
  )
}

export function renderSummaryWithCitations(text: string, results: WebSearchResult[]): ReactNode[] {
  return text.split(/(\[\d+])/g).map((part, index) => {
    const match = part.match(/^\[(\d+)]$/)
    if (!match) return part
    const citationIndex = Number(match[1])
    const result = results[citationIndex - 1]
    if (!result) return null
    return (
      <a
        className="summary-citation"
        href={`#search-result-${result.id}`}
        key={`${part}-${index}`}
        title={result.title}
      >
        {part}
      </a>
    )
  })
}
