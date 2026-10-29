import { useMemo, useRef, useState } from 'react'
import type { AppConfig, SearchEngine } from '@/lib/types'
import { resolveModel } from '@/lib/ai/gateway'
import { createEngineSearchUrl, searchEnginePage } from '@/lib/search/adapters'
import { generateSearchSuggestions, streamSearchSummary, validateSummaryCitations } from '@/lib/search/ai'
import { aggregateFirstPage, appendPageResultsStable } from '@/lib/search/ranking'
import { SearchFetchError } from '@/lib/search/transport'
import type {
  EnginePageResult,
  EngineSearchState,
  SearchQuery,
  SearchResultGroup,
  SearchSuggestion,
  WebSearchResult,
} from '@/lib/search/types'
import { renderSummaryWithCitations, SearchResultCard } from './SearchResultCard'

type UpdateConfig = (patch: Partial<AppConfig> | ((prev: AppConfig) => AppConfig)) => Promise<void>

interface AISearchBarProps {
  config: AppConfig
  onUpdate: UpdateConfig
}

const SEARCH_ICON = (
  <svg className="search-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="m21 21-4.35-4.35m1.35-5.65a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
  </svg>
)

function queryId(kind: 'original' | 'expanded'): string {
  return `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function stateId(engineId: string, queryIdValue: string): string {
  return `${queryIdValue}:${engineId}`
}

function errorState(error: unknown): Pick<EngineSearchState, 'status' | 'error'> {
  if (error instanceof DOMException && error.name === 'AbortError') return { status: 'error', error: '已取消' }
  if (error instanceof SearchFetchError) {
    if (error.code === 'blocked') return { status: 'blocked', error: error.message }
    if (error.code === 'timeout') return { status: 'timeout', error: error.message }
    return { status: 'error', error: error.message }
  }
  return { status: 'error', error: error instanceof Error ? error.message : '请求失败' }
}

function initialEngineStates(engines: SearchEngine[], query: SearchQuery, page = 1): EngineSearchState[] {
  return engines.map((engine) => ({
    id: stateId(engine.id, query.id),
    engineId: engine.id,
    engineName: engine.name,
    queryId: query.id,
    page,
    status: 'loading',
    resultCount: 0,
    hasMore: false,
    nativeUrl: createEngineSearchUrl(engine, query.text, page),
  }))
}

export function AISearchBar({ config, onUpdate }: AISearchBarProps) {
  const [input, setInput] = useState('')
  const [activeQuery, setActiveQuery] = useState<SearchQuery | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [results, setResults] = useState<WebSearchResult[]>([])
  const [engineStates, setEngineStates] = useState<EngineSearchState[]>([])
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([])
  const [expandedGroups, setExpandedGroups] = useState<SearchResultGroup[]>([])
  const [summary, setSummary] = useState('')
  const [summaryStatus, setSummaryStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [summaryError, setSummaryError] = useState('')
  const [summaryOpen, setSummaryOpen] = useState(true)
  const [summaryStale, setSummaryStale] = useState(false)
  const [invalidCitation, setInvalidCitation] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const firstPagesRef = useRef<EnginePageResult[]>([])

  const enabledEngines = useMemo(
    () => config.searchEngines.filter((engine) => engine.enabled).sort((a, b) => a.priority - b.priority),
    [config.searchEngines],
  )
  const selection = config.searchMode === 'aggregate' || !enabledEngines.some((engine) => engine.id === config.searchEngineId)
    ? 'aggregate'
    : config.searchEngineId
  const activeEngines = useMemo(
    () => selection === 'aggregate' ? enabledEngines : enabledEngines.filter((engine) => engine.id === selection),
    [enabledEngines, selection],
  )
  const model = useMemo(() => resolveModel(config.ai), [config.ai])
  const aiAvailable = config.aiSearchSummaryEnabled && !!model
  const canLoadMore = engineStates.some((state) => state.hasMore && !['loading', 'blocked', 'timeout'].includes(state.status))

  const updateState = (id: string, patch: Partial<EngineSearchState>) => {
    setEngineStates((previous) => previous.map((state) => state.id === id ? { ...state, ...patch } : state))
  }

  const setSelection = (value: string) => {
    if (value === 'aggregate') void onUpdate({ searchMode: 'aggregate' })
    else void onUpdate({ searchMode: 'single', searchEngineId: value })
  }

  const generateSummary = async (query: string, sourceResults: WebSearchResult[], signal?: AbortSignal) => {
    if (!config.aiSearchSummaryEnabled || !resolveModel(config.ai) || !sourceResults.length) return
    setSummary('')
    setSummaryError('')
    setInvalidCitation(false)
    setSummaryStale(false)
    setSummaryStatus('loading')
    setSummaryOpen(true)
    let buffer = ''
    try {
      await streamSearchSummary(query, sourceResults, config.ai, signal, (delta) => {
        buffer += delta
        setSummary(buffer)
      })
      const validated = validateSummaryCitations(buffer, Math.min(12, sourceResults.length))
      setSummary(validated.text)
      setInvalidCitation(validated.invalid)
      setSummaryStatus('done')
    } catch (summaryFailure) {
      if (summaryFailure instanceof DOMException && summaryFailure.name === 'AbortError') return
      setSummaryError(summaryFailure instanceof Error ? summaryFailure.message : 'AI 总结失败')
      setSummaryStatus('error')
    }
  }

  const submitSearch = async (event: React.FormEvent) => {
    event.preventDefault()
    const text = input.trim()
    if (!text || busy) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const originalQuery: SearchQuery = { id: queryId('original'), text, kind: 'original' }
    const engines = activeEngines
    setOpen(true)
    setBusy(true)
    setError('')
    setActiveQuery(originalQuery)
    setResults([])
    setExpandedGroups([])
    setSuggestions([])
    setSummary('')
    setSummaryStatus('idle')
    setSummaryError('')
    setSummaryStale(false)
    setInvalidCitation(false)
    firstPagesRef.current = []
    setEngineStates(initialEngineStates(engines, originalQuery))

    if (!engines.length) {
      setError('没有启用的搜索引擎，请到设置中启用至少一个引擎。')
      setBusy(false)
      return
    }

    if (aiAvailable) {
      void generateSearchSuggestions(text, config.ai, controller.signal).then((items) => {
        if (!controller.signal.aborted) setSuggestions(items)
      })
    }

    const tasks = engines.map(async (engine) => {
      const id = stateId(engine.id, originalQuery.id)
      try {
        const page = await searchEnginePage(engine, originalQuery, 1, originalQuery.id, controller.signal)
        firstPagesRef.current = [...firstPagesRef.current, page]
        setResults(aggregateFirstPage(firstPagesRef.current, 20))
        updateState(id, {
          status: page.hasMore ? 'success' : 'exhausted',
          resultCount: page.results.length,
          hasMore: page.hasMore,
          nativeUrl: page.nativeUrl,
        })
      } catch (failure) {
        if (!controller.signal.aborted) updateState(id, { ...errorState(failure), hasMore: false })
      }
    })

    await Promise.allSettled(tasks)
    if (controller.signal.aborted) return
    const finalResults = aggregateFirstPage(firstPagesRef.current, 20)
    setResults(finalResults)
    setBusy(false)
    if (!finalResults.length) setError('没有解析到网页结果。可查看各引擎状态，或直接打开原生搜索页。')
    else if (aiAvailable) await generateSummary(text, finalResults, controller.signal)
  }

  const loadMore = async () => {
    if (!activeQuery || loadingMore) return
    const controller = abortRef.current
    if (!controller || controller.signal.aborted) return
    const targets = engineStates.filter((state) => state.queryId === activeQuery.id && state.hasMore)
    if (!targets.length) return
    setLoadingMore(true)
    const pages: EnginePageResult[] = []
    await Promise.allSettled(targets.map(async (state) => {
      const engine = activeEngines.find((item) => item.id === state.engineId)
      if (!engine) return
      const nextPage = state.page + 1
      updateState(state.id, { status: 'loading' })
      try {
        const page = await searchEnginePage(engine, activeQuery, nextPage, activeQuery.id, controller.signal)
        pages.push(page)
        updateState(state.id, {
          page: nextPage,
          status: page.hasMore ? 'success' : 'exhausted',
          resultCount: state.resultCount + page.results.length,
          hasMore: page.hasMore,
          nativeUrl: page.nativeUrl,
        })
      } catch (failure) {
        updateState(state.id, { ...errorState(failure), hasMore: false })
      }
    }))
    if (pages.length) {
      setResults((previous) => appendPageResultsStable(previous, pages))
      if (summaryStatus === 'done') setSummaryStale(true)
    }
    setLoadingMore(false)
  }

  const runExpandedSearch = async (suggestion: SearchSuggestion) => {
    if (!activeQuery || expandedGroups.some((group) => group.query.text === suggestion.query)) return
    const controller = abortRef.current
    if (!controller || controller.signal.aborted) return
    const query: SearchQuery = { id: queryId('expanded'), text: suggestion.query, kind: 'expanded', reason: suggestion.reason }
    const states = initialEngineStates(activeEngines, query)
    setExpandedGroups((groups) => [...groups, { query, results: [], states }])
    const pages: EnginePageResult[] = []
    await Promise.allSettled(activeEngines.map(async (engine) => {
      const id = stateId(engine.id, query.id)
      try {
        const page = await searchEnginePage(engine, query, 1, activeQuery.id, controller.signal)
        pages.push(page)
        setExpandedGroups((groups) => groups.map((group) => group.query.id === query.id ? {
          ...group,
          results: aggregateFirstPage(pages, 20).filter((candidate) => !results.some((result) => result.url === candidate.url)),
          states: group.states.map((state) => state.id === id ? {
            ...state,
            status: page.hasMore ? 'success' : 'exhausted',
            resultCount: page.results.length,
            hasMore: false,
          } : state),
        } : group))
      } catch (failure) {
        setExpandedGroups((groups) => groups.map((group) => group.query.id === query.id ? {
          ...group,
          states: group.states.map((state) => state.id === id ? { ...state, ...errorState(failure) } : state),
        } : group))
      }
    }))
    if (summaryStatus === 'done') setSummaryStale(true)
  }

  const stopOrClose = () => {
    if (busy || summaryStatus === 'loading' || loadingMore) {
      abortRef.current?.abort()
      setBusy(false)
      setLoadingMore(false)
      if (summaryStatus === 'loading') setSummaryStatus('idle')
      return
    }
    setOpen(false)
  }

  const summaryResults = [...results, ...expandedGroups.flatMap((group) => group.results)]
  const citedResultIds = new Set(
    [...summary.matchAll(/\[(\d+)]/g)]
      .map((match) => summaryResults[Number(match[1]) - 1]?.id)
      .filter((id): id is string => !!id),
  )
  const visibleResults = selection === 'aggregate'
    ? results
    : results.filter((result) => result.hits.some((hit) => hit.engineId === selection))

  return (
    <div className={`search-wrap result-first-search${open ? ' expanded' : ''}`}>
      <form className="ai-search lg" onSubmit={submitSearch}>
        <span className="spark">⌕</span>
        <select className="search-engine-select" value={selection} onChange={(event) => setSelection(event.target.value)} aria-label="搜索范围">
          <option value="aggregate">综合</option>
          {enabledEngines.map((engine) => <option value={engine.id} key={engine.id}>{engine.name}</option>)}
        </select>
        <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="搜索网页…" autoFocus />
        <label className="search-ai-toggle" title={model ? '自动生成 AI 总结' : '配置模型后可用'}>
          <input
            type="checkbox"
            checked={config.aiSearchSummaryEnabled}
            disabled={!model}
            onChange={(event) => void onUpdate({ aiSearchSummaryEnabled: event.target.checked })}
          />
          AI
        </label>
        <button className="ask" type="submit" disabled={busy} title="搜索">
          {busy ? <span className="ask-spinner" /> : SEARCH_ICON}
        </button>
      </form>

      {open && activeQuery && (
        <section className="ai-search-space web-search-space lg lg-strong" aria-live="polite">
          <header className="search-space-head">
            <div className="search-space-title"><span>网页搜索</span><h2>{activeQuery.text}</h2></div>
            <button className="mini" type="button" onClick={stopOrClose}>
              {busy || summaryStatus === 'loading' || loadingMore ? '停止' : '收起'}
            </button>
          </header>

          <div className="engine-status-grid">
            {engineStates.map((state) => (
              <div className={`engine-status ${state.status}`} key={state.id}>
                <div><b>{state.engineName}</b><span>{state.status === 'loading' ? '搜索中…' : `${state.resultCount} 条`}</span></div>
                {state.error && <small>{state.error}</small>}
                <a href={createEngineSearchUrl(enabledEngines.find((engine) => engine.id === state.engineId) ?? activeEngines[0], activeQuery.text)} target="_blank" rel="noreferrer">打开原生结果 ↗</a>
              </div>
            ))}
          </div>

          {error && <div className="ans-err web-search-error">{error}</div>}

          {aiAvailable && (summaryStatus !== 'idle' || summary) && (
            <article className={`search-summary-card${summaryStale ? ' stale' : ''}`}>
              <header>
                <div><b>AI 总结</b>{model && <span>{model.providerName}</span>}{summaryStale && <em>结果已更新</em>}</div>
                <div>
                  {summaryStale && <button type="button" onClick={() => void generateSummary(activeQuery.text, summaryResults, abortRef.current?.signal)}>重新总结</button>}
                  <button type="button" onClick={() => setSummaryOpen((value) => !value)}>{summaryOpen ? '折叠' : '展开'}</button>
                </div>
              </header>
              {summaryOpen && (
                <div className="search-summary-body">
                  {summaryStatus === 'loading' && !summary && <span>正在阅读当前可见结果…</span>}
                  {summary && renderSummaryWithCitations(summary, summaryResults.slice(0, 12))}
                  {summaryError && <span className="ans-err">{summaryError}</span>}
                  {invalidCitation && <small>部分 AI 引用无法与当前结果匹配，已移除无效编号。</small>}
                </div>
              )}
            </article>
          )}

          {suggestions.length > 0 && (
            <section className="search-suggestions" aria-label="AI 补充搜索建议">
              <b>可选的补充搜索</b>
              <div>{suggestions.map((suggestion) => (
                <button type="button" key={suggestion.id} onClick={() => void runExpandedSearch(suggestion)} disabled={expandedGroups.some((group) => group.query.text === suggestion.query)}>
                  <span>{suggestion.query}</span><small>{suggestion.reason}</small>
                </button>
              ))}</div>
            </section>
          )}

          <main className="web-results-area">
            <div className="web-results-head"><b>网页结果</b><span>{visibleResults.length} 条 · 原始关键词</span></div>
            {visibleResults.length > 0 ? visibleResults.map((result) => {
              const candidateIndex = summaryResults.slice(0, 12).findIndex((item) => item.id === result.id) + 1
              const citationIndex = citedResultIds.has(result.id) ? candidateIndex : 0
              return <SearchResultCard key={result.id} result={result} citationIndex={citationIndex || undefined} queryLabel="原始关键词" />
            }) : <div className="source-empty">{busy ? '正在等待搜索引擎返回网页结果…' : '没有可显示的网页结果。'}</div>}
            {canLoadMore && <button className="web-load-more" type="button" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? '正在加载…' : '加载更多结果'}</button>}
          </main>

          {expandedGroups.map((group) => (
            <section className="expanded-result-group" key={group.query.id}>
              <header><b>补充搜索：{group.query.text}</b><span>{group.query.reason}</span></header>
              {group.results.length ? group.results.map((result) => (
                <SearchResultCard key={result.id} result={result} queryLabel={`AI 建议：${group.query.text}`} />
              )) : <div className="source-empty">正在检索这个补充方向，或暂时没有新的独立结果。</div>}
            </section>
          ))}
        </section>
      )}
    </div>
  )
}
