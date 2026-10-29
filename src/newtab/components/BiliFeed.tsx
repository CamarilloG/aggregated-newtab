import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  BiliFeedTab,
  BiliFollowing,
  BiliSettings,
  BiliUpdate,
  BiliUpdateType,
  BiliUpdatesCursor,
  FeedPlatformId,
  FeedPlatformSettings,
  FeedSettings,
  FeedFetchResult,
  PersonalFeedUpdate,
  PersonalFeedUpdateType,
} from '@/lib/types'
import { biliAvailable, getBiliFollowings, getBiliNav, getBiliUpdatesPage } from '@/lib/bili/client'
import { FEED_PLATFORM_META, FEED_PLATFORM_ORDER } from '@/lib/feedPlatforms'
import { feedAvailable, getPlatformFeed } from '@/lib/feeds/client'

/** 由名称生成稳定色相，用于头像 / 封面占位渐变。 */
function hueOf(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360
  return h
}
function coverStyle(seed: string): React.CSSProperties {
  const h = hueOf(seed)
  return { background: `linear-gradient(135deg, hsl(${h} 70% 52%), hsl(${(h + 50) % 360} 65% 42%))` }
}
function avatarStyle(seed: string): React.CSSProperties {
  const h = hueOf(seed)
  return { background: `linear-gradient(135deg, hsl(${h} 65% 55%), hsl(${(h + 40) % 360} 60% 45%))` }
}

const TYPE_LABEL: Record<BiliUpdateType, string> = { video: '视频', live: '直播', dynamic: '动态' }
const GENERIC_TYPE_LABEL: Record<PersonalFeedUpdateType, string> = {
  video: '视频',
  live: '直播',
  post: '动态',
  article: '文章',
}

const TABS: { key: BiliFeedTab; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'video', label: '视频' },
  { key: 'live', label: '直播' },
  { key: 'dynamic', label: '动态' },
  { key: 'subs', label: '订阅' },
]

function sortBiliUpdates(items: BiliUpdate[]): BiliUpdate[] {
  return [...items].sort((a, b) => {
    const diff = (b.timestamp ?? 0) - (a.timestamp ?? 0)
    if (diff !== 0) return diff
    return b.id.localeCompare(a.id, undefined, { numeric: true })
  })
}

function mergeBiliUpdates(prev: BiliUpdate[], next: BiliUpdate[]): BiliUpdate[] {
  const map = new Map<string, BiliUpdate>()
  for (const item of prev) map.set(item.id, item)
  for (const item of next) map.set(item.id, item)
  return sortBiliUpdates([...map.values()])
}

function PlatformSwitcher({
  active,
  platforms,
  onSelect,
}: {
  active: FeedPlatformId
  platforms: FeedSettings['platforms']
  onSelect: (id: FeedPlatformId) => void
}) {
  return (
    <div className="feed-platforms" role="tablist" aria-label="动态平台">
      {FEED_PLATFORM_ORDER.map((id) => {
        const meta = FEED_PLATFORM_META[id]
        const settings = platforms[id]
        const enabled = settings.enabled || id === 'bilibili'
        return (
          <button
            key={id}
            className={`feed-platform${active === id ? ' on' : ''}${enabled ? '' : ' muted'}`}
            onClick={() => onSelect(id)}
            style={{ ['--platform-color' as string]: meta.color }}
            role="tab"
            aria-selected={active === id}
            title={settings.enabled ? `${meta.label} 已启用` : `${meta.label} 未启用`}
          >
            <span className="dot" />
            {meta.shortLabel}
          </button>
        )
      })}
    </div>
  )
}

function GenericPlatformFeed({
  platformId,
  settings,
  feeds,
  onUpdateFeeds,
}: {
  platformId: FeedPlatformId
  settings: FeedPlatformSettings
  feeds: FeedSettings
  onUpdateFeeds: (patch: Partial<FeedSettings> | ((prev: FeedSettings) => FeedSettings)) => void
}) {
  const meta = FEED_PLATFORM_META[platformId]
  const enabledSubs = settings.subscriptions.filter((s) => s.enabled)
  const available = feedAvailable()
  const [result, setResult] = useState<FeedFetchResult>({ status: 'unsupported', items: [] })
  const [status, setStatus] = useState<FeedFetchResult['status'] | 'loading' | 'unavailable'>('loading')
  const [errMsg, setErrMsg] = useState('')
  const updatePlatform = (patch: Partial<FeedPlatformSettings>) =>
    onUpdateFeeds((prev) => ({
      ...prev,
      platforms: {
        ...prev.platforms,
        [platformId]: { ...prev.platforms[platformId], ...patch },
      },
    }))
  const load = useCallback(async () => {
    if (!available) {
      setStatus('unavailable')
      setResult({ status: 'unsupported', items: [] })
      return
    }
    setStatus('loading')
    setErrMsg('')
    try {
      const next = await getPlatformFeed(platformId, settings)
      setResult(next)
      setStatus(next.status)
    } catch (e) {
      setResult({ status: 'error', items: [] })
      setErrMsg(e instanceof Error ? e.message : String(e))
      setStatus('error')
    }
  }, [available, platformId, settings])

  useEffect(() => {
    void load()
  }, [load])

  const message = result.message || errMsg
  const items = result.items

  return (
    <section className="feed lg">
      <div className="feed-head">
        <span className="title">
          个人动态
          <span className="platform-pill" style={{ ['--platform-color' as string]: meta.color }}>
            {meta.shortLabel}
          </span>
        </span>
        <div className="feed-controls">
          <div className="scope">
            <button className={settings.enabled ? 'on' : ''} onClick={() => updatePlatform({ enabled: true })}>
              启用
            </button>
            <button className={!settings.enabled ? 'on' : ''} onClick={() => updatePlatform({ enabled: false })}>
              暂停
            </button>
          </div>
          <button className="chip" onClick={() => window.open(meta.loginUrl, '_blank')}>
            登录
          </button>
          <button className="chip refresh-chip" onClick={() => void load()} title="刷新动态">
            ↻
          </button>
        </div>
      </div>

      <PlatformSwitcher
        active={platformId}
        platforms={feeds.platforms}
        onSelect={(id) => onUpdateFeeds({ activePlatform: id })}
      />

      {status === 'loading' ? (
        <div className="empty">加载{meta.shortLabel}动态中…</div>
      ) : status === 'live' && items.length > 0 ? (
        <div className="feed-list">
          {items.map((u) => (
            <GenericCard key={u.id} u={u} />
          ))}
        </div>
      ) : (
        <div className="feed-empty platform-empty">
          <div className="fe-title">
            {status === 'guest'
              ? `未登录${meta.shortLabel}`
              : status === 'error'
                ? `${meta.shortLabel}同步失败`
                : status === 'unavailable'
                  ? '扩展环境不可用'
                  : `${meta.label}等待更多订阅数据`}
          </div>
          <div className="fe-desc">
            {message ||
              `已支持该平台独立配置；当前启用订阅 ${enabledSubs.length} 个。请先添加订阅标识，或稍后补充网页端适配器。`}
          </div>
          <div className="fe-actions">
            <button className="fe-btn primary" onClick={() => window.open(meta.loginUrl, '_blank')}>
              打开{meta.shortLabel}
            </button>
            <button className="fe-btn" onClick={() => void load()}>
              重试
            </button>
            <button className="fe-btn" onClick={() => onUpdateFeeds({ activePlatform: 'bilibili' })}>
              回到 B 站
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function Avatar({ name, face }: { name: string; face?: string }) {
  const [failed, setFailed] = useState(false)
  if (face && !failed) {
    return <img className="avatar-img" src={face} alt="" onError={() => setFailed(true)} />
  }
  return (
    <span className="avatar" style={avatarStyle(name)}>
      {name.slice(0, 1)}
    </span>
  )
}

function DynImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return <img className="dyn-img" src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
}

function Card({ u }: { u: BiliUpdate }) {
  const [coverFailed, setCoverFailed] = useState(false)
  return (
    <a className="bili-card" href={u.url} target="_blank" rel="noreferrer">
      {u.hasCover && (
        <div className="thumb" style={coverStyle(u.id)}>
          {u.cover && !coverFailed && (
            <img className="cover-img" src={u.cover} alt="" onError={() => setCoverFailed(true)} />
          )}
          {u.living && <span className="live">直播中</span>}
          {u.duration && <span className="dur">{u.duration}</span>}
          <span className="play">▶</span>
        </div>
      )}
      <div className="meta">
        <div className="row1">
          <Avatar name={u.upName} face={u.avatar} />
          <span className="up">{u.upName}</span>
          <span className={`badge ${u.type}`}>{TYPE_LABEL[u.type]}</span>
          <span className="time">{u.time}</span>
        </div>
        {u.title && <div className="title">{u.title}</div>}
        {/* 文字优先 */}
        {u.desc && <div className={`desc${u.type === 'dynamic' ? ' dyn' : ''}`}>{u.desc}</div>}
        {/* 配图下置并排，最多九张 */}
        {u.images && u.images.length > 0 && (
          <div className="dyn-images">
            {u.images.map((src, i) => (
              <DynImage key={i} src={src} />
            ))}
          </div>
        )}
        {(u.views || u.danmaku) && (
          <div className="stats">
            {u.views && <span>▶ {u.views}</span>}
            {u.danmaku && <span>💬 {u.danmaku}</span>}
          </div>
        )}
      </div>
    </a>
  )
}

function GenericCard({ u }: { u: PersonalFeedUpdate }) {
  const [coverFailed, setCoverFailed] = useState(false)
  const badgeClass = u.type === 'post' || u.type === 'article' ? 'dynamic' : u.type
  const badgeLabel =
    u.type === 'live' && !u.living
      ? u.time.includes('轮播')
        ? '轮播'
        : '未开播'
      : GENERIC_TYPE_LABEL[u.type]
  return (
    <a className="bili-card" href={u.url} target="_blank" rel="noreferrer">
      {u.cover && (
        <div className="thumb" style={coverStyle(u.id)}>
          {!coverFailed && (
            <img className="cover-img" src={u.cover} alt="" onError={() => setCoverFailed(true)} />
          )}
          {u.living && <span className="live">直播中</span>}
          {u.duration && <span className="dur">{u.duration}</span>}
          <span className="play">›</span>
        </div>
      )}
      <div className="meta">
        <div className="row1">
          <Avatar name={u.authorName} face={u.avatar} />
          <span className="up">{u.authorName}</span>
          <span className={`badge ${badgeClass}`}>{badgeLabel}</span>
          <span className="time">{u.time}</span>
        </div>
        {u.title && <div className="title">{u.title}</div>}
        {u.desc && <div className={`desc${u.type === 'post' || u.type === 'article' ? ' dyn' : ''}`}>{u.desc}</div>}
        {u.images && u.images.length > 0 && (
          <div className="dyn-images">
            {u.images.map((src, i) => (
              <DynImage key={i} src={src} />
            ))}
          </div>
        )}
        {u.stats && <div className="stats"><span>{u.stats}</span></div>}
      </div>
    </a>
  )
}

type Status = 'loading' | 'live' | 'guest' | 'error' | 'unavailable'

function EmptyState({
  status,
  errMsg,
  onRetry,
}: {
  status: Status
  errMsg: string
  onRetry: () => void
}) {
  if (status === 'loading') return <div className="empty">加载中…</div>

  if (status === 'unavailable') {
    return (
      <div className="feed-empty">
        <div className="fe-ico">🔌</div>
        <div className="fe-title">尚未接入 B站</div>
        <div className="fe-desc">
          请将本项目作为浏览器扩展加载（chrome://extensions → 开发者模式 → 加载已解压 → 选 dist），
          并在浏览器中登录 B站后使用。
        </div>
      </div>
    )
  }

  if (status === 'guest') {
    return (
      <div className="feed-empty">
        <div className="fe-ico">📺</div>
        <div className="fe-title">未登录 B站</div>
        <div className="fe-desc">登录后即可在此查看你的关注动态：视频、直播与图文动态。</div>
        <div className="fe-actions">
          <button
            className="fe-btn primary"
            onClick={() => window.open('https://www.bilibili.com', '_blank')}
          >
            去 B站登录
          </button>
          <button className="fe-btn" onClick={onRetry}>
            我已登录，刷新
          </button>
        </div>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="feed-empty">
        <div className="fe-ico">⚠️</div>
        <div className="fe-title">接口暂时受限</div>
        <div className="fe-desc">{errMsg || '请稍后重试，或检查 B站登录状态。'}</div>
        <div className="fe-actions">
          <button className="fe-btn" onClick={onRetry}>
            重试
          </button>
        </div>
      </div>
    )
  }

  // live 但无内容
  return (
    <div className="feed-empty">
      <div className="fe-ico">🎐</div>
      <div className="fe-title">暂无动态更新</div>
      <div className="fe-actions">
        <button className="fe-btn" onClick={onRetry}>
          刷新
        </button>
      </div>
    </div>
  )
}

interface SubManagerProps {
  ups: BiliFollowing[]
  loading: boolean
  err: string
  available: boolean
  subscribed: Set<string>
  onToggle: (mid: string) => void
  onClear: () => void
}
function SubManager({ ups, loading, err, available, subscribed, onToggle, onClear }: SubManagerProps) {
  const [q, setQ] = useState('')
  const filtered = useMemo(
    () => (q ? ups.filter((u) => u.name.toLowerCase().includes(q.toLowerCase())) : ups),
    [ups, q],
  )

  if (!available) {
    return (
      <div className="feed-empty">
        <div className="fe-ico">🔌</div>
        <div className="fe-title">尚未接入 B站</div>
        <div className="fe-desc">接入并登录后，这里会列出你的关注 UP，供你勾选订阅。</div>
      </div>
    )
  }

  return (
    <div className="sub-manager">
      <div className="sub-bar">
        <input
          className="sub-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜索关注的 UP…"
        />
        <span className="sub-count">已订阅 {subscribed.size}</span>
        {subscribed.size > 0 && (
          <button className="chip" onClick={onClear}>
            清空
          </button>
        )}
      </div>
      <p className="sub-hint">勾选要在动态流中推送的 UP；未勾选任何人时显示全部关注的更新。</p>
      {loading ? (
        <div className="empty">加载关注列表…</div>
      ) : err ? (
        <div className="empty">{err}</div>
      ) : filtered.length === 0 ? (
        <div className="empty">没有匹配的 UP</div>
      ) : (
        <div className="sub-list">
          {filtered.map((u) => {
            const on = subscribed.has(u.mid)
            return (
              <label key={u.mid} className="sub-item">
                <Avatar name={u.name} face={u.face} />
                <span className="sub-name">{u.name}</span>
                <span className={`sub-toggle${on ? ' on' : ''}`} onClick={() => onToggle(u.mid)}>
                  {on ? '已订阅' : '订阅'}
                </span>
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface Props {
  bili: BiliSettings
  onUpdateBili: (patch: Partial<BiliSettings>) => void
  feeds: FeedSettings
  onUpdateFeeds: (patch: Partial<FeedSettings> | ((prev: FeedSettings) => FeedSettings)) => void
}

/** B站动态主区：复用浏览器登录态拉取真实动态 + 订阅筛选。未接入时提示去接入。 */
export function BiliFeed(props: Props) {
  const activePlatform = props.feeds.activePlatform
  if (activePlatform !== 'bilibili') {
    return (
      <GenericPlatformFeed
        platformId={activePlatform}
        settings={props.feeds.platforms[activePlatform]}
        feeds={props.feeds}
        onUpdateFeeds={props.onUpdateFeeds}
      />
    )
  }

  return <BiliPlatformFeed {...props} />
}

function BiliPlatformFeed({ bili, onUpdateBili, feeds, onUpdateFeeds }: Props) {
  const subscribedMids = bili.subscribedMids
  const onlySubscribed = bili.onlySubscribed
  const tab = bili.activeTab
  const onSetSubscribed = (mids: string[]) => onUpdateBili({ subscribedMids: mids })

  const [items, setItems] = useState<BiliUpdate[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [errMsg, setErrMsg] = useState('')
  const [cursor, setCursor] = useState<BiliUpdatesCursor | undefined>()
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadMoreErr, setLoadMoreErr] = useState('')
  const loadSeq = useRef(0)
  const loadMoreRef = useRef<HTMLDivElement>(null)

  // 订阅管理：关注列表
  const [ups, setUps] = useState<BiliFollowing[]>([])
  const [upsLoaded, setUpsLoaded] = useState(false)
  const [upsLoading, setUpsLoading] = useState(false)
  const [upsErr, setUpsErr] = useState('')

  const available = biliAvailable()
  // 用内容 key（而非数组引用）驱动，避免 config 重建时数组换新引用触发无谓重拉。
  const subKey = subscribedMids.join(',')
  const subSet = useMemo(() => new Set(subKey ? subKey.split(',') : []), [subKey])
  const feedVisible = tab !== 'subs'

  const load = useCallback(async () => {
    const seq = ++loadSeq.current
    if (!available) {
      setStatus('unavailable')
      setItems([])
      setCursor(undefined)
      setHasMore(false)
      return
    }
    setStatus('loading')
    setErrMsg('')
    setLoadMoreErr('')
    setCursor(undefined)
    setHasMore(false)
    try {
      const nav = await getBiliNav()
      if (!nav.isLogin) {
        setStatus('guest')
        setItems([])
        setCursor(undefined)
        setHasMore(false)
        return
      }
      const mids = subKey ? subKey.split(',') : []
      if (onlySubscribed && mids.length === 0) {
        if (seq !== loadSeq.current) return
        setItems([])
        setCursor(undefined)
        setHasMore(false)
        setStatus('live')
        return
      }

      const page = await getBiliUpdatesPage(onlySubscribed ? mids : undefined)
      if (seq !== loadSeq.current) return
      setItems(sortBiliUpdates(page.items))
      setCursor(page.cursor)
      setHasMore(page.hasMore)
      setStatus('live')
    } catch (e) {
      if (seq !== loadSeq.current) return
      setErrMsg(e instanceof Error ? e.message : String(e))
      setItems([])
      setCursor(undefined)
      setHasMore(false)
      setStatus('error')
    }
  }, [available, onlySubscribed, subKey])

  useEffect(() => {
    if (!feedVisible) return
    void load()
  }, [feedVisible, load])

  const loadMore = useCallback(async () => {
    if (!available || !feedVisible || status !== 'live' || loadingMore || !hasMore) return
    const mids = subKey ? subKey.split(',') : []
    if (onlySubscribed && mids.length === 0) return
    const seq = loadSeq.current
    setLoadingMore(true)
    setLoadMoreErr('')
    try {
      const page = await getBiliUpdatesPage(onlySubscribed ? mids : undefined, cursor)
      if (seq !== loadSeq.current) return
      setItems((prev) => mergeBiliUpdates(prev, page.items))
      setCursor(page.cursor)
      setHasMore(page.hasMore)
    } catch (e) {
      if (seq !== loadSeq.current) return
      setLoadMoreErr(e instanceof Error ? e.message : String(e))
    } finally {
      if (seq === loadSeq.current) setLoadingMore(false)
    }
  }, [available, cursor, feedVisible, hasMore, loadingMore, onlySubscribed, status, subKey])

  useEffect(() => {
    if (!feedVisible || status !== 'live' || !hasMore) return
    const target = loadMoreRef.current
    if (!target) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore()
      },
      { root: null, rootMargin: '700px 0px', threshold: 0.01 },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [feedVisible, hasMore, loadMore, status, tab])

  // 兜底来源：动态流中出现过的 UP（关注列表接口失败时用）
  const derivedUps = useMemo<BiliFollowing[]>(() => {
    const map = new Map<string, BiliFollowing>()
    for (const u of items) {
      if (u.upMid && !map.has(u.upMid)) map.set(u.upMid, { mid: u.upMid, name: u.upName, face: u.avatar })
    }
    return [...map.values()]
  }, [items])

  // 首次进入「订阅」tab 时拉取关注列表
  useEffect(() => {
    if (tab !== 'subs' || upsLoaded || !available) return
    setUpsLoaded(true)
    setUpsLoading(true)
    setUpsErr('')
    getBiliFollowings()
      .then((list) => setUps(list.length ? list : derivedUps))
      .catch((e) => {
        setUps(derivedUps)
        setUpsErr(`关注列表拉取失败（${e instanceof Error ? e.message : e}），已用动态流中的 UP 兜底。`)
      })
      .finally(() => setUpsLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  const toggleSub = (mid: string) => {
    const next = new Set(subSet)
    if (next.has(mid)) next.delete(mid)
    else next.add(mid)
    onSetSubscribed([...next])
  }

  const setTab = (nextTab: BiliFeedTab) => onUpdateBili({ activeTab: nextTab })

  const list = useMemo(() => {
    let l = items
    if (onlySubscribed && subSet.size > 0) l = l.filter((u) => u.upMid && subSet.has(u.upMid))
    if (tab !== 'all' && tab !== 'subs') l = l.filter((u) => u.type === tab)
    return sortBiliUpdates(l)
  }, [items, tab, subSet, onlySubscribed])

  return (
    <section className="feed lg">
      <div className="feed-head">
        <span className="title">
          个人动态
          <span className="platform-pill" style={{ ['--platform-color' as string]: FEED_PLATFORM_META.bilibili.color }}>
            B站
          </span>
        </span>

        <div className="feed-controls">
          {status === 'live' && tab !== 'subs' && (
            <div className="scope">
              <button
                className={!onlySubscribed ? 'on' : ''}
                onClick={() => onUpdateBili({ onlySubscribed: false })}
              >
                全部关注
              </button>
              <button
                className={onlySubscribed ? 'on' : ''}
                onClick={() => onUpdateBili({ onlySubscribed: true })}
              >
                仅订阅{subSet.size ? ` ${subSet.size}` : ''}
              </button>
            </div>
          )}

          <div className="chips">
            {TABS.map((t) => (
              <button
                key={t.key}
                className={`chip${tab === t.key ? ' active' : ''}${t.key === 'subs' ? ' subs' : ''}`}
                onClick={() => setTab(t.key)}
              >
                {t.key === 'subs' ? '⚙ 订阅' : t.label}
              </button>
            ))}
          </div>
          {status === 'live' && (
            <button className="chip refresh-chip" onClick={() => void load()} title="刷新动态">
              ⟳
            </button>
          )}
        </div>
      </div>

      <PlatformSwitcher
        active="bilibili"
        platforms={feeds.platforms}
        onSelect={(id) => onUpdateFeeds({ activePlatform: id })}
      />

      {tab === 'subs' ? (
        <SubManager
          ups={ups}
          loading={upsLoading}
          err={upsErr}
          available={available}
          subscribed={subSet}
          onToggle={toggleSub}
          onClear={() => onSetSubscribed([])}
        />
      ) : status === 'live' ? (
        onlySubscribed && subSet.size === 0 ? (
          <div className="feed-empty">
            <div className="fe-ico">⭐</div>
            <div className="fe-title">尚未订阅任何 UP</div>
            <div className="fe-desc">切到「全部关注」查看所有动态，或去勾选要订阅的 UP。</div>
            <div className="fe-actions">
              <button className="fe-btn primary" onClick={() => setTab('subs')}>
                去订阅
              </button>
              <button className="fe-btn" onClick={() => onUpdateBili({ onlySubscribed: false })}>
                看全部关注
              </button>
            </div>
          </div>
        ) : list.length === 0 ? (
          <div className="feed-empty" ref={hasMore ? loadMoreRef : undefined}>
            <div className="fe-title">
              {hasMore ? '继续查找此类更新…' : onlySubscribed ? '订阅的 UP 暂无此类更新' : '该分类暂无更新'}
            </div>
            {loadingMore && <div className="fe-desc">正在向后加载更多动态</div>}
            {loadMoreErr && (
              <div className="fe-actions">
                <button className="fe-btn" onClick={() => void loadMore()}>
                  重试继续加载
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="feed-list">
            {list.map((u) => (
              <Card key={u.id} u={u} />
            ))}
            <div className="feed-load-more" ref={loadMoreRef}>
              {loadingMore ? (
                <span>继续加载中…</span>
              ) : loadMoreErr ? (
                <button className="load-more-btn" onClick={() => void loadMore()}>
                  加载失败，点此重试
                </button>
              ) : hasMore ? (
                <span>下滑继续加载</span>
              ) : (
                <span>已加载到底</span>
              )}
            </div>
          </div>
        )
      ) : (
        <EmptyState status={status} errMsg={errMsg} onRetry={() => void load()} />
      )}
    </section>
  )
}
