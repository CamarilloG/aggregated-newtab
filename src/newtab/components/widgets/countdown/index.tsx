import { useMemo, useState } from 'react'
import type { CountdownSettings } from '@/lib/types'
import type { WidgetRenderProps } from '../kit'
import { pad2, useNow } from '../kit'
import {
  COLOR_CHOICES,
  EMOJI_CHOICES,
  type CountdownEvent,
  daysUntilDate,
  newId,
  progressPercent,
  remaining,
  toCountdownSettings,
  useCountdownEvents,
} from './events'
import './countdown.css'

/** 保留旧签名并继续导出：距目标日期整天数。 */
export function daysUntil(date: string): number {
  return daysUntilDate(date)
}

/** 挑出「主事件」：与 config.countdown 的 title+date 匹配的事件，否则取列表第一条。 */
function pickPrimary(events: CountdownEvent[], c: CountdownSettings): CountdownEvent | undefined {
  if (events.length === 0) return undefined
  const matched = events.find((e) => e.date === c.date && e.title === (c.title || e.title))
  return matched ?? events[0]
}

/** 按“最近优先”排序：未来事件按剩余升序在前，过去事件按刚过去在后。 */
function sortByNearest(events: CountdownEvent[]): CountdownEvent[] {
  const now = Date.now()
  return [...events].sort((a, b) => {
    const da = new Date(`${a.date}T00:00:00`).getTime() - now
    const db = new Date(`${b.date}T00:00:00`).getTime() - now
    const fa = da >= 0
    const fb = db >= 0
    if (fa && fb) return da - db // 都未来：近的在前
    if (!fa && !fb) return db - da // 都过去：刚过去的在前
    return fa ? -1 : 1 // 未来优先于过去
  })
}

/** 进度环 SVG。size=直径。 */
function Ring({ percent, color, size = 96, stroke = 8 }: { percent: number; color: string; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const off = c * (1 - Math.max(0, Math.min(100, percent)) / 100)
  return (
    <svg className="wx-countdown-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle
        className="wx-countdown-ring-track"
        cx={size / 2}
        cy={size / 2}
        r={r}
        strokeWidth={stroke}
        fill="none"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        strokeWidth={stroke}
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={off}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset .6s ease' }}
      />
    </svg>
  )
}

/** 倒计时磁贴（展示信息）：主事件大号天数 + 进度环。适配小/中/大尺寸。 */
export function Tile({ config, instance }: WidgetRenderProps) {
  const now = useNow(1000)
  const { events } = useCountdownEvents(config.countdown)
  const size = instance.size ?? 'large'
  const primary = pickPrimary(events, config.countdown) ?? {
    id: 'seed',
    title: config.countdown.title,
    date: config.countdown.date,
    emoji: '🎯',
    color: COLOR_CHOICES[0],
  }
  const color = primary.color || COLOR_CHOICES[0]
  const rem = remaining(primary.date, now.getTime())
  const valid = !Number.isNaN(rem.ms) && !!primary.date
  const near = valid && !rem.past && rem.days < 2
  const pct = valid ? progressPercent(primary, now.getTime()) : 0
  const ringSize = size === 'small' ? 74 : size === 'medium' ? 84 : 96
  const ringStroke = size === 'small' ? 6 : 8

  return (
    <div className={`tile tile-countdown lg wx-countdown-tile wx-countdown-${size}`}>
      <div className="tile-head" style={{ width: '100%' }}>
        <span>{primary.emoji ? `${primary.emoji} ` : ''}倒计时</span>
        {valid ? <span className="faint">{Math.round(pct)}%</span> : null}
      </div>

      <div className="wx-countdown-tile-body">
        <div className="wx-countdown-ring-wrap">
          <Ring percent={pct} color={color} size={ringSize} stroke={ringStroke} />
          <div className="wx-countdown-ring-center">
            {valid ? (
              near ? (
                <div className="wx-countdown-hms">
                  {rem.days > 0 ? <span className="wx-countdown-hms-d">{rem.days}天</span> : null}
                  <span>
                    {pad2(rem.hours)}:{pad2(rem.minutes)}:{pad2(rem.seconds)}
                  </span>
                </div>
              ) : (
                <div className="wx-countdown-big" style={{ color }}>
                  {rem.days}
                </div>
              )
            ) : (
              <div className="wx-countdown-big">—</div>
            )}
            {valid && !near ? <div className="faint wx-countdown-unit">天</div> : null}
          </div>
        </div>

        <div className="wx-countdown-tile-meta">
          <div className="cd-title wx-countdown-tile-title">{primary.title || '目标'}</div>
          <div className="faint wx-countdown-tile-sub">
            {!valid
              ? '未设置日期'
              : rem.past
                ? `已过 ${rem.days} 天 · ${primary.date}`
                : rem.days === 0 && !near
                  ? `就是今天 · ${primary.date}`
                  : near
                    ? `临近 · ${primary.date}`
                    : `${primary.date}`}
          </div>
        </div>
      </div>
    </div>
  )
}

interface DraftFields {
  title: string
  date: string
  emoji: string
  color: string
}

const emptyDraft = (): DraftFields => ({ title: '', date: '', emoji: EMOJI_CHOICES[0], color: COLOR_CHOICES[0] })

/** 倒计时详情（应用级）：多事件增删改、置顶主事件、正/倒计时。 */
export function Panel({ config, update }: WidgetRenderProps) {
  const now = useNow(1000)
  const { events, ready, setEvents } = useCountdownEvents(config.countdown)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<DraftFields>(emptyDraft)
  const [adding, setAdding] = useState(false)

  const primary = pickPrimary(events, config.countdown)
  const sorted = useMemo(() => sortByNearest(events), [events])

  const writePrimary = (ev: CountdownEvent | undefined) =>
    update((p) => ({ ...p, countdown: ev ? toCountdownSettings(ev) : p.countdown }))

  /** 保存后：若被改的是当前主事件，同步回写 config.countdown。 */
  const commitEvents = (next: CountdownEvent[], primaryId?: string) => {
    setEvents(next)
    if (primaryId) {
      const p = next.find((e) => e.id === primaryId)
      const cur = pickPrimary(next, config.countdown)
      if (p && cur && p.id === cur.id) writePrimary(p)
    }
  }

  const startAdd = () => {
    setAdding(true)
    setEditingId(null)
    setDraft(emptyDraft())
  }

  const startEdit = (ev: CountdownEvent) => {
    setEditingId(ev.id)
    setAdding(false)
    setDraft({ title: ev.title, date: ev.date, emoji: ev.emoji || EMOJI_CHOICES[0], color: ev.color || COLOR_CHOICES[0] })
  }

  const cancelEdit = () => {
    setAdding(false)
    setEditingId(null)
    setDraft(emptyDraft())
  }

  const saveDraft = () => {
    if (!draft.date) return
    if (adding) {
      const ev: CountdownEvent = {
        id: newId(),
        title: draft.title.trim() || '目标',
        date: draft.date,
        emoji: draft.emoji,
        color: draft.color,
      }
      const next = [...events, ev]
      setEvents(next)
      // 若原来没有任何事件，新建的自动成为主事件并回写 config.countdown。
      if (events.length === 0) writePrimary(ev)
    } else if (editingId) {
      const next = events.map((e) =>
        e.id === editingId
          ? { ...e, title: draft.title.trim() || '目标', date: draft.date, emoji: draft.emoji, color: draft.color }
          : e,
      )
      commitEvents(next, editingId)
    }
    cancelEdit()
  }

  const removeEvent = (id: string) => {
    const next = events.filter((e) => e.id !== id)
    setEvents(next)
    // 若删掉的是主事件，主事件顺延到排序后的第一条。
    if (primary && primary.id === id) {
      const np = pickPrimary(next, config.countdown)
      writePrimary(np)
    }
    if (editingId === id) cancelEdit()
  }

  const makePrimary = (ev: CountdownEvent) => writePrimary(ev)

  const headline = primary
  const hRem = headline ? remaining(headline.date, now.getTime()) : null

  return (
    <div className="wx-countdown-panel">
      {/* 顶部主事件概览 */}
      <div className="we-center wx-countdown-hero">
        {headline && hRem && !Number.isNaN(hRem.ms) ? (
          <>
            <Ring percent={progressPercent(headline, now.getTime())} color={headline.color || COLOR_CHOICES[0]} size={120} stroke={9} />
            <div className="wx-countdown-hero-overlay">
              <div className="we-clock" style={{ color: headline.color || undefined }}>
                {!hRem.past && hRem.days < 2
                  ? `${pad2(hRem.hours)}:${pad2(hRem.minutes)}:${pad2(hRem.seconds)}`
                  : hRem.days}
              </div>
              <div className="we-clock-date">
                {headline.emoji ? `${headline.emoji} ` : ''}
                {headline.title}
                {hRem.past ? ' · 已过' : !hRem.past && hRem.days < 2 ? ' · 临近' : ' · 天'}
              </div>
            </div>
          </>
        ) : (
          <div className="we-clock-date">尚无事件，点击下方「+ 新建事件」</div>
        )}
      </div>

      {/* 工具条 */}
      <div className="wx-countdown-toolbar">
        <span className="faint">{events.length} 个事件 · 最近优先</span>
        {!adding && !editingId ? (
          <button className="set-btn set-mini" onClick={startAdd}>
            + 新建事件
          </button>
        ) : null}
      </div>

      {/* 编辑/新增表单 */}
      {(adding || editingId) && (
        <div className="wx-countdown-form">
          <div className="set-field">
            <span className="lbl">标题</span>
            <input
              value={draft.title}
              onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
              placeholder="例如 生日 / 考试 / 纪念日"
            />
          </div>
          <div className="set-field">
            <span className="lbl">日期</span>
            <input type="date" value={draft.date} onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))} />
          </div>
          <div className="set-field wx-countdown-picker">
            <span className="lbl">图标</span>
            <div className="wx-countdown-emoji-row">
              {EMOJI_CHOICES.map((em) => (
                <button
                  key={em}
                  className={`wx-countdown-emoji ${draft.emoji === em ? 'is-on' : ''}`}
                  onClick={() => setDraft((d) => ({ ...d, emoji: em }))}
                  type="button"
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
          <div className="set-field wx-countdown-picker">
            <span className="lbl">颜色</span>
            <div className="wx-countdown-color-row">
              {COLOR_CHOICES.map((col) => (
                <button
                  key={col}
                  className={`wx-countdown-color ${draft.color === col ? 'is-on' : ''}`}
                  style={{ background: col }}
                  onClick={() => setDraft((d) => ({ ...d, color: col }))}
                  type="button"
                  aria-label={col}
                />
              ))}
            </div>
          </div>
          <div className="wx-countdown-form-actions">
            <button className="set-btn set-mini" onClick={cancelEdit} type="button">
              取消
            </button>
            <button className="set-btn set-mini wx-countdown-primary-btn" onClick={saveDraft} disabled={!draft.date} type="button">
              {adding ? '添加' : '保存'}
            </button>
          </div>
        </div>
      )}

      {/* 事件列表 */}
      <div className="wx-countdown-list">
        {!ready ? (
          <div className="faint" style={{ padding: '12px 2px' }}>
            加载中…
          </div>
        ) : sorted.length === 0 ? (
          <div className="faint" style={{ padding: '12px 2px' }}>
            还没有事件。
          </div>
        ) : (
          sorted.map((ev) => {
            const rem = remaining(ev.date, now.getTime())
            const near = !rem.past && rem.days < 2
            const isPrimary = primary?.id === ev.id
            const color = ev.color || COLOR_CHOICES[0]
            return (
              <div key={ev.id} className={`wx-countdown-item ${isPrimary ? 'is-primary' : ''}`}>
                <span className="wx-countdown-dot" style={{ background: color }} />
                <div className="wx-countdown-item-main">
                  <div className="wx-countdown-item-title">
                    {ev.emoji ? `${ev.emoji} ` : ''}
                    {ev.title}
                    {isPrimary ? <span className="wx-countdown-badge">主</span> : null}
                  </div>
                  <div className="faint wx-countdown-item-sub">{ev.date}</div>
                </div>
                <div className="wx-countdown-item-count" style={{ color: rem.past ? undefined : color }}>
                  {rem.past ? (
                    <>
                      <b>{rem.days}</b>
                      <span className="faint"> 天前</span>
                    </>
                  ) : near ? (
                    <span className="wx-countdown-hms-inline">
                      {rem.days > 0 ? `${rem.days}天 ` : ''}
                      {pad2(rem.hours)}:{pad2(rem.minutes)}:{pad2(rem.seconds)}
                    </span>
                  ) : rem.days === 0 ? (
                    <b>今天</b>
                  ) : (
                    <>
                      <b>{rem.days}</b>
                      <span className="faint"> 天后</span>
                    </>
                  )}
                </div>
                <div className="wx-countdown-item-actions">
                  {!isPrimary ? (
                    <button className="wx-countdown-iconbtn" title="设为主事件" onClick={() => makePrimary(ev)} type="button">
                      ☆
                    </button>
                  ) : (
                    <span className="wx-countdown-iconbtn is-on" title="当前主事件">
                      ★
                    </span>
                  )}
                  <button className="wx-countdown-iconbtn" title="编辑" onClick={() => startEdit(ev)} type="button">
                    ✎
                  </button>
                  <button className="wx-countdown-iconbtn" title="删除" onClick={() => removeEvent(ev.id)} type="button">
                    ✕
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
