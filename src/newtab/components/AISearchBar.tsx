import { useMemo, useRef, useState } from 'react'
import type { AppConfig } from '@/lib/types'
import {
  DEFAULT_SEARCH_STAGES,
  runAISearch,
  type AISearchSource,
  type SearchPlan,
  type SearchStage,
} from '@/lib/ai/search'
import { resolveModel } from '@/lib/ai/gateway'

function SearchIcon() {
  return (
    <svg
      className="search-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="m21 21-4.35-4.35m1.35-5.65a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  )
}

function resetStages(): SearchStage[] {
  return DEFAULT_SEARCH_STAGES.map((stage) => ({ ...stage }))
}

function emptyPlan(): SearchPlan {
  return { queries: [], engines: [], mode: 'web' }
}

function stageGlyph(state: SearchStage['state']): string {
  if (state === 'done') return '✓'
  if (state === 'error') return '!'
  if (state === 'running') return '•'
  return ''
}

export function AISearchBar({ config }: { config: AppConfig }) {
  const [q, setQ] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [answer, setAnswer] = useState('')
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [plan, setPlan] = useState<SearchPlan>(() => emptyPlan())
  const [stages, setStages] = useState<SearchStage[]>(() => resetStages())
  const [sources, setSources] = useState<AISearchSource[]>([])
  const abortRef = useRef<AbortController | null>(null)

  const model = useMemo(() => resolveModel(config.ai), [config.ai])

  const updateStage = (patch: Pick<SearchStage, 'id' | 'state' | 'detail'>) => {
    setStages((prev) =>
      prev.map((stage) =>
        stage.id === patch.id
          ? { ...stage, state: patch.state, detail: patch.detail ?? stage.detail }
          : stage,
      ),
    )
  }

  const ask = async (e: React.FormEvent) => {
    e.preventDefault()
    const query = q.trim()
    if (!query || busy) return

    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    setOpen(true)
    setBusy(true)
    setActiveQuery(query)
    setAnswer('')
    setErr('')
    setSources([])
    setPlan(emptyPlan())
    setStages(resetStages())

    try {
      await runAISearch(query, config.ai, config.searchEngines, config.searchEngineId, {
        signal: ac.signal,
        onPlan: setPlan,
        onStage: updateStage,
        onSources: setSources,
        onAnswerDelta: (delta) => setAnswer((prev) => prev + delta),
      })
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        setErr(e instanceof Error ? e.message : '请求失败')
      }
    } finally {
      if (abortRef.current === ac) {
        abortRef.current = null
        setBusy(false)
      }
    }
  }

  const close = () => {
    abortRef.current?.abort()
    abortRef.current = null
    setBusy(false)
    setOpen(false)
  }

  return (
    <div className={`search-wrap${open ? ' expanded' : ''}`}>
      <form className="ai-search lg" onSubmit={ask}>
        <span className="spark">✦</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="问 AI 任何问题…"
          autoFocus
        />
        <button className="ask" type="submit" disabled={busy} title="AI 搜索">
          {busy ? <span className="ask-spinner" /> : <SearchIcon />}
        </button>
      </form>

      {open && (
        <section className="ai-search-space lg lg-strong" aria-live="polite">
          <header className="search-space-head">
            <div className="search-space-title">
              <span>AI 搜索空间</span>
              <h2>{activeQuery}</h2>
            </div>
            <div className="search-space-actions">
              {model && <span className="model-chip">{model.providerName}</span>}
              <button className="mini" onClick={close}>
                {busy ? '停止' : '收起'}
              </button>
            </div>
          </header>

          <div className="search-progress">
            {stages.map((stage) => (
              <div className={`search-step ${stage.state}`} key={stage.id}>
                <span className="step-dot">{stageGlyph(stage.state)}</span>
                <div>
                  <b>{stage.label}</b>
                  <small>{stage.detail ?? '等待中'}</small>
                </div>
              </div>
            ))}
          </div>

          {(plan.queries.length > 0 || plan.engines.length > 0) && (
            <div className="search-meta-row">
              <div className="query-chips">
                {plan.queries.map((query) => (
                  <span key={query}>{query}</span>
                ))}
              </div>
              <div className="engine-chips">
                {plan.engines.map((engine) => (
                  <span key={engine.id}>{engine.name}</span>
                ))}
              </div>
            </div>
          )}

          <div className="search-workbench">
            <article className="search-answer-panel">
              <div className="panel-label">综合回答</div>
              {err && <div className="ans-err">{err}</div>}
              <div className="ans-body">
                {answer || (busy ? '正在扩展搜索空间、读取信源…' : '本次搜索没有生成回答。')}
              </div>
            </article>

            <aside className="source-rail">
              <div className="source-rail-head">
                <b>信源</b>
                <span>{sources.length ? `${sources.length} 个` : '等待中'}</span>
              </div>
              <div className="source-list">
                {sources.length ? (
                  sources.map((source, index) => (
                    <a
                      className={`source-card ${source.kind}`}
                      key={source.id}
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <span className="source-index">{source.citationIndex ?? index + 1}</span>
                      <div className="source-main">
                        <strong>{source.title}</strong>
                        <p>{source.snippet}</p>
                        <div className="source-foot">
                          <span>{source.displayUrl}</span>
                          <i>{source.engineName}</i>
                        </div>
                      </div>
                    </a>
                  ))
                ) : (
                  <div className="source-empty">搜索开始后会在这里汇总可追溯信源。</div>
                )}
              </div>
            </aside>
          </div>
        </section>
      )}
    </div>
  )
}
