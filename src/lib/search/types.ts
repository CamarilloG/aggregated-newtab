import type { SearchEngine } from '@/lib/types'

export type SearchQueryKind = 'original' | 'expanded'
export type EngineSearchStatus = 'idle' | 'loading' | 'success' | 'blocked' | 'timeout' | 'error' | 'exhausted'
export type SearchSourceType = 'official' | 'primary' | 'reporting' | 'other'

export interface SearchQuery {
  id: string
  text: string
  kind: SearchQueryKind
  reason?: string
}

export interface EngineHit {
  engineId: string
  engineName: string
  rank: number
  page: number
}

export interface WebSearchResult {
  id: string
  title: string
  url: string
  displayUrl: string
  snippet: string
  hits: EngineHit[]
  queryIds: string[]
  score: number
  publishedAt?: string
  sourceType: SearchSourceType
}

export interface EngineSearchState {
  id: string
  engineId: string
  engineName: string
  queryId: string
  page: number
  status: EngineSearchStatus
  resultCount: number
  error?: string
  hasMore: boolean
  nativeUrl: string
}

export interface SearchSuggestion {
  id: string
  query: string
  reason: string
}

export interface SearchResultGroup {
  query: SearchQuery
  results: WebSearchResult[]
  states: EngineSearchState[]
}

export interface SearchSession {
  id: string
  originalQuery: SearchQuery
  engines: SearchEngine[]
  originalResults: WebSearchResult[]
  expandedGroups: SearchResultGroup[]
  engineStates: EngineSearchState[]
  suggestions: SearchSuggestion[]
  summary: string
  summaryStatus: 'idle' | 'loading' | 'done' | 'error'
  summaryStale: boolean
  invalidCitation: boolean
}

export interface ParsedSearchResult {
  title: string
  url: string
  snippet: string
  rank: number
}

export interface EnginePageResult {
  engine: SearchEngine
  query: SearchQuery
  page: number
  results: ParsedSearchResult[]
  hasMore: boolean
  nativeUrl: string
}
