import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { widgetSettings, type WidgetRenderProps } from '../kit'
import { localGet, localSet } from '@/lib/localStore'
import './hitokoto.css'

/** 一言分类：与 hitokoto.cn 的 c= 参数对应。 */
const CATEGORIES: { key: string; label: string }[] = [
  { key: 'a', label: '动画' },
  { key: 'b', label: '漫画' },
  { key: 'c', label: '游戏' },
  { key: 'd', label: '文学' },
  { key: 'e', label: '原创' },
  { key: 'f', label: '网络' },
  { key: 'g', label: '其他' },
  { key: 'h', label: '影视' },
  { key: 'i', label: '诗词' },
  { key: 'j', label: '网易云' },
  { key: 'k', label: '哲学' },
  { key: 'l', label: '抖机灵' },
]
const CAT_LABEL: Record<string, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c.key, c.label]),
)

/** 自动换一句可选间隔（秒），0 = 关闭。 */
const INTERVALS: { value: number; label: string }[] = [
  { value: 0, label: '关闭' },
  { value: 30, label: '30 秒' },
  { value: 60, label: '1 分钟' },
  { value: 300, label: '5 分钟' },
  { value: 900, label: '15 分钟' },
]

interface Settings {
  /** 选中的分类 key 列表；空数组 = 全部（不带 c= 参数）。 */
  cats: string[]
  /** 自动换一句间隔（秒），0 = 关闭。 */
  auto: number
}
const DEFAULTS: Settings = { cats: [], auto: 0 }

/** 一条句子记录（用于历史/收藏，含展示与出处信息）。 */
interface Quote {
  id: string
  text: string
  from: string
  fromWho: string
  type: string
  ts: number
}

const FAV_KEY = 'w:hitokoto:favorites'
const HIST_KEY = 'w:hitokoto:history'
const MAX_ITEMS = 50

/** 组合出处显示：优先“出处 · 作者”，否则取其一。 */
function sourceOf(q: Quote): string {
  const a = q.from?.trim()
  const b = q.fromWho?.trim()
  if (a && b) return `${a} · ${b}`
  return a || b || ''
}

/** 拼装复制/分享文本。 */
function shareText(q: Quote): string {
  const src = sourceOf(q)
  return src ? `${q.text} —— ${src}` : q.text
}

/** 复制到剪贴板，navigator.clipboard 失败时降级到 execCommand。 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch {
      return false
    }
  }
}

/** 按分类拉取一句。cats 为空则不带 c= 参数。 */
async function fetchQuote(cats: string[]): Promise<Quote> {
  const qs = cats.map((c) => `c=${encodeURIComponent(c)}`).join('&')
  const url = `https://v1.hitokoto.cn/${qs ? `?${qs}` : ''}`
  const r = await fetch(url)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const d = await r.json()
  return {
    id: String(d.uuid || `${d.hitokoto}-${Date.now()}`),
    text: String(d.hitokoto ?? ''),
    from: String(d.from ?? ''),
    fromWho: String(d.from_who ?? ''),
    type: String(d.type ?? ''),
    ts: Date.now(),
  }
}

/**
 * 一言的共享状态钩子：当前句子、历史、收藏、加载与换一句逻辑。
 * Tile 与 Panel 各自独立使用，通过 localStore 事件保持大体同步。
 */
function useHitokoto(props: WidgetRenderProps) {
  const s = widgetSettings(props.instance, DEFAULTS)
  const cats = Array.isArray(s.cats) ? s.cats : []
  const auto = typeof s.auto === 'number' ? s.auto : 0

  const [quote, setQuote] = useState<Quote | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState(false)
  const [history, setHistory] = useState<Quote[]>([])
  const [favorites, setFavorites] = useState<Quote[]>([])
  const catsRef = useRef(cats)
  catsRef.current = cats

  // 初次挂载：读取本地历史 / 收藏。
  useEffect(() => {
    let alive = true
    Promise.all([
      localGet<Quote[]>(HIST_KEY, []),
      localGet<Quote[]>(FAV_KEY, []),
    ]).then(([h, f]) => {
      if (!alive) return
      setHistory(Array.isArray(h) ? h : [])
      setFavorites(Array.isArray(f) ? f : [])
      // 用最近一条历史作为初始展示，避免每次挂载都必联网。
      if (Array.isArray(h) && h.length > 0) setQuote(h[0])
    })
    return () => {
      alive = false
    }
  }, [])

  const pushHistory = useCallback((q: Quote) => {
    setHistory((prev) => {
      const next = [q, ...prev.filter((x) => x.id !== q.id)].slice(0, MAX_ITEMS)
      void localSet(HIST_KEY, next)
      return next
    })
  }, [])

  const load = useCallback(async () => {
    setErr(false)
    setLoading(true)
    try {
      const q = await fetchQuote(catsRef.current)
      setQuote(q)
      pushHistory(q)
    } catch {
      setErr(true)
    } finally {
      setLoading(false)
    }
  }, [pushHistory])

  // 首次若无历史缓存则联网拉一句。
  const bootedRef = useRef(false)
  useEffect(() => {
    if (bootedRef.current) return
    bootedRef.current = true
    localGet<Quote[]>(HIST_KEY, []).then((h) => {
      if (!Array.isArray(h) || h.length === 0) void load()
    })
  }, [load])

  // 自动换一句。
  useEffect(() => {
    if (!auto) return
    const t = window.setInterval(() => void load(), auto * 1000)
    return () => window.clearInterval(t)
  }, [auto, load])

  const isFav = useCallback(
    (q: Quote | null) => !!q && favorites.some((x) => x.id === q.id),
    [favorites],
  )

  const toggleFav = useCallback((q: Quote) => {
    setFavorites((prev) => {
      const exists = prev.some((x) => x.id === q.id)
      const next = exists
        ? prev.filter((x) => x.id !== q.id)
        : [q, ...prev].slice(0, MAX_ITEMS)
      void localSet(FAV_KEY, next)
      return next
    })
  }, [])

  const removeFav = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = prev.filter((x) => x.id !== id)
      void localSet(FAV_KEY, next)
      return next
    })
  }, [])

  const clearHistory = useCallback(() => {
    setHistory([])
    void localSet(HIST_KEY, [])
  }, [])

  const setCats = useCallback(
    (next: string[]) => props.setSettings({ cats: next }),
    [props],
  )
  const setAuto = useCallback(
    (next: number) => props.setSettings({ auto: next }),
    [props],
  )

  // 分类变化后自动换一句（用最新 cats）。
  const catsKey = cats.join(',')
  const prevCatsKey = useRef<string | null>(null)
  useEffect(() => {
    if (prevCatsKey.current === null) {
      prevCatsKey.current = catsKey
      return
    }
    if (prevCatsKey.current !== catsKey) {
      prevCatsKey.current = catsKey
      void load()
    }
  }, [catsKey, load])

  return {
    cats,
    auto,
    quote,
    loading,
    err,
    history,
    favorites,
    load,
    setCats,
    setAuto,
    isFav,
    toggleFav,
    removeFav,
    clearHistory,
    setQuote,
  }
}

/** 短暂提示（复制成功等）。 */
function useFlash(): [string, (msg: string) => void] {
  const [msg, setMsg] = useState('')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const flash = useCallback((m: string) => {
    setMsg(m)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMsg(''), 1600)
  }, [])
  return [msg, flash]
}

/** 一言磁贴（展示信息）：句子 + 出处 + 换一句 + 复制，可自动换一句。 */
export function Tile(props: WidgetRenderProps) {
  const hk = useHitokoto(props)
  const [flash, doFlash] = useFlash()

  const catLabel = useMemo(
    () => hk.cats.map((c) => CAT_LABEL[c]).filter(Boolean).join('/'),
    [hk.cats],
  )

  const onCopy = async () => {
    if (!hk.quote) return
    doFlash((await copyText(shareText(hk.quote))) ? '已复制' : '复制失败')
  }

  const q = hk.quote
  const fav = hk.isFav(q)
  const size = props.instance.size ?? 'small'

  return (
    <div className={`tile tile-hitokoto lg wx-hitokoto-${size}`}>
      <div className="tile-head">
        <span>
          一言
          {catLabel && <span className="wx-hitokoto-tag">{catLabel}</span>}
          {hk.auto > 0 && <span className="wx-hitokoto-auto" title="自动换一句已开启">⟳</span>}
        </span>
        <span className="wx-hitokoto-actions">
          {q && (
            <button
              className={`tile-mini${fav ? ' wx-hitokoto-on' : ''}`}
              onClick={() => hk.toggleFav(q)}
              title={fav ? '取消收藏' : '收藏'}
            >
              {fav ? '★' : '☆'}
            </button>
          )}
          <button className="tile-mini" onClick={onCopy} title="复制" disabled={!q}>
            ⧉
          </button>
          <button
            className="tile-mini"
            onClick={() => void hk.load()}
            title="换一句"
            disabled={hk.loading}
          >
            ↻
          </button>
        </span>
      </div>

      {hk.err && !q ? (
        <div className="faint wx-hitokoto-note">获取失败，点 ↻ 重试</div>
      ) : q ? (
        <>
          <div className="hk-text wx-hitokoto-text">{q.text}</div>
          {sourceOf(q) && <div className="faint hk-from">— {sourceOf(q)}</div>}
        </>
      ) : (
        <div className="faint wx-hitokoto-note">{hk.loading ? '加载中…' : '点 ↻ 获取一句'}</div>
      )}

      {flash && <div className="wx-hitokoto-flash">{flash}</div>}
    </div>
  )
}

/** 一言详情（详细信息）：分类多选、历史、收藏、自动换一句间隔。 */
export function Panel(props: WidgetRenderProps) {
  const hk = useHitokoto(props)
  const [flash, doFlash] = useFlash()
  const [tab, setTab] = useState<'history' | 'favorites'>('history')

  const toggleCat = (key: string) => {
    const set = new Set(hk.cats)
    if (set.has(key)) set.delete(key)
    else set.add(key)
    hk.setCats(Array.from(set))
  }

  const copy = async (q: Quote) => {
    doFlash((await copyText(shareText(q))) ? '已复制' : '复制失败')
  }

  const q = hk.quote
  const list = tab === 'history' ? hk.history : hk.favorites

  return (
    <div className="wx-hitokoto-panel">
      {/* 当前句子 */}
      <div className="wx-hitokoto-current">
        {q ? (
          <>
            <div className="wx-hitokoto-current-text">{q.text}</div>
            {sourceOf(q) && <div className="faint wx-hitokoto-current-from">— {sourceOf(q)}</div>}
          </>
        ) : (
          <div className="faint wx-hitokoto-note">
            {hk.err ? '获取失败，点“换一句”重试' : hk.loading ? '加载中…' : '点“换一句”获取'}
          </div>
        )}
        <div className="wx-hitokoto-current-actions">
          <button className="set-btn set-mini" onClick={() => void hk.load()} disabled={hk.loading}>
            换一句
          </button>
          {q && (
            <>
              <button className="set-btn set-mini" onClick={() => void copy(q)}>
                复制
              </button>
              <button
                className={`set-btn set-mini${hk.isFav(q) ? ' wx-hitokoto-on' : ''}`}
                onClick={() => hk.toggleFav(q)}
              >
                {hk.isFav(q) ? '★ 已收藏' : '☆ 收藏'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* 分类多选 */}
      <div className="wx-hitokoto-section">
        <div className="wx-hitokoto-section-head">
          <span className="we-muted">分类（多选，切换即换一句）</span>
          {hk.cats.length > 0 && (
            <button className="wx-hitokoto-link" onClick={() => hk.setCats([])}>
              清空
            </button>
          )}
        </div>
        <div className="wx-hitokoto-cats">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              className={`chip-toggle${hk.cats.includes(c.key) ? ' on' : ''}`}
              onClick={() => toggleCat(c.key)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* 自动换一句间隔 */}
      <div className="wx-hitokoto-section">
        <div className="wx-hitokoto-section-head">
          <span className="we-muted">自动换一句</span>
        </div>
        <div className="wx-hitokoto-cats">
          {INTERVALS.map((iv) => (
            <button
              key={iv.value}
              className={`chip-toggle${hk.auto === iv.value ? ' on' : ''}`}
              onClick={() => hk.setAuto(iv.value)}
            >
              {iv.label}
            </button>
          ))}
        </div>
      </div>

      {/* 历史 / 收藏 */}
      <div className="wx-hitokoto-section">
        <div className="wx-hitokoto-section-head">
          <span className="wx-hitokoto-tabs">
            <button
              className={`wx-hitokoto-tab${tab === 'history' ? ' on' : ''}`}
              onClick={() => setTab('history')}
            >
              历史 {hk.history.length > 0 && `(${hk.history.length})`}
            </button>
            <button
              className={`wx-hitokoto-tab${tab === 'favorites' ? ' on' : ''}`}
              onClick={() => setTab('favorites')}
            >
              收藏 {hk.favorites.length > 0 && `(${hk.favorites.length})`}
            </button>
          </span>
          {tab === 'history' && hk.history.length > 0 && (
            <button className="wx-hitokoto-link" onClick={hk.clearHistory}>
              清空历史
            </button>
          )}
        </div>

        <div className="wx-hitokoto-list">
          {list.length === 0 ? (
            <div className="faint wx-hitokoto-note">
              {tab === 'history' ? '暂无历史' : '暂无收藏，点句子旁的 ☆ 收藏'}
            </div>
          ) : (
            list.map((item) => (
              <div key={`${item.id}-${item.ts}`} className="wx-hitokoto-item">
                <div className="wx-hitokoto-item-main" onClick={() => hk.setQuote(item)}>
                  <div className="wx-hitokoto-item-text">{item.text}</div>
                  {sourceOf(item) && (
                    <div className="faint wx-hitokoto-item-from">— {sourceOf(item)}</div>
                  )}
                </div>
                <div className="wx-hitokoto-item-actions">
                  <button
                    className="tile-mini"
                    title="复制"
                    onClick={() => void copy(item)}
                  >
                    ⧉
                  </button>
                  {tab === 'favorites' ? (
                    <button
                      className="tile-mini"
                      title="删除收藏"
                      onClick={() => hk.removeFav(item.id)}
                    >
                      ✕
                    </button>
                  ) : (
                    <button
                      className={`tile-mini${hk.isFav(item) ? ' wx-hitokoto-on' : ''}`}
                      title={hk.isFav(item) ? '取消收藏' : '收藏'}
                      onClick={() => hk.toggleFav(item)}
                    >
                      {hk.isFav(item) ? '★' : '☆'}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {flash && <div className="wx-hitokoto-flash">{flash}</div>}
    </div>
  )
}
