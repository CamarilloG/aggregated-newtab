import { useEffect, useState } from 'react'
import type { MouseEvent } from 'react'
import type { WidgetRenderProps } from '../kit'
import { WEEK_ZH_FULL, WEEK_ZH, widgetSettings, pad2 } from '../kit'
import { localGet, localSet } from '@/lib/localStore'
import { solarToLunar, festivalOf } from './lunar'
import './calendar.css'

/** 本实例私有偏好（走 sync，精简）。 */
interface CalendarSettings {
  /** Tile 是否显示农历。 */
  showLunar: boolean
}
const DEFAULTS: CalendarSettings = { showLunar: true }

/** 每日便签数据：{ 'YYYY-MM-DD': '内容' }，走 localStore。 */
type NotesMap = Record<string, string>
const NOTES_KEY = 'w:calendar:notes'

/** 本地日期 → 'YYYY-MM-DD'（避免 toISOString 的时区偏移）。 */
function dateKey(y: number, m: number, d: number): string {
  return `${y}-${pad2(m + 1)}-${pad2(d)}`
}

/** 日历磁贴（展示信息）：今日大号日期 + 月份 + 星期，可选农历与今日待办数。 */
export function Tile({ instance, config, setSettings, expand }: WidgetRenderProps) {
  const s = widgetSettings(instance, DEFAULTS)
  const now = new Date()
  const size = instance.size ?? 'large'
  // TodoItem 无日期字段，按“全部未完成”计今日待办。
  const undone = config.todos.filter((t) => !t.done).length
  const lunar = solarToLunar(now)
  const fest = festivalOf(now)

  const toggleLunar = (e: MouseEvent) => {
    e.stopPropagation()
    setSettings({ showLunar: !s.showLunar })
  }

  return (
    <div
      className={`tile tile-calendar lg wx-calendar-tile size-${size}`}
      onClick={expand}
      role="button"
    >
      <div className="tile-head" style={{ width: '100%' }}>
        <span>日历</span>
        <span
          className="faint wx-calendar-toggle"
          style={{ fontWeight: 400 }}
          onClick={toggleLunar}
          title="切换农历显示"
        >
          {now.getFullYear()}
        </span>
      </div>
      <div className="cal-month">{now.getMonth() + 1} 月</div>
      <div className="cal-day">{now.getDate()}</div>
      <div className="cal-week">{WEEK_ZH_FULL[now.getDay()]}</div>
      {s.showLunar && (
        <div className="wx-calendar-lunar">
          {fest || `${lunar.monthZh}${lunar.dayZh}`}
        </div>
      )}
      {undone > 0 && (
        <div className="wx-calendar-badge" title={`${undone} 项未完成待办`}>
          {undone} 项待办
        </div>
      )}
    </div>
  )
}

/** 日历详情（详细信息）：可翻月月视图 + 农历/节气 + 每日便签 + 跳转日期。 */
export function Panel(_props: WidgetRenderProps) {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth()) // 0–11
  /** 选中的日（1–31），仅用于当前显示的年月；null 表示未选。 */
  const [selDay, setSelDay] = useState<number | null>(now.getDate())
  const [notes, setNotes] = useState<NotesMap>({})
  const [draft, setDraft] = useState('')
  const [jumpY, setJumpY] = useState(String(now.getFullYear()))
  const [jumpM, setJumpM] = useState(String(now.getMonth() + 1))

  // 载入便签
  useEffect(() => {
    let alive = true
    localGet<NotesMap>(NOTES_KEY, {}).then((n) => {
      if (alive) setNotes(n)
    })
    return () => {
      alive = false
    }
  }, [])

  const firstDay = new Date(year, month, 1).getDay()
  const days = new Date(year, month + 1, 0).getDate()
  const isToday = (d: number) =>
    year === now.getFullYear() && month === now.getMonth() && d === now.getDate()

  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ]

  const goMonth = (delta: number) => {
    const base = new Date(year, month + delta, 1)
    setYear(base.getFullYear())
    setMonth(base.getMonth())
    setSelDay(null)
  }

  const goToday = () => {
    setYear(now.getFullYear())
    setMonth(now.getMonth())
    setSelDay(now.getDate())
    setJumpY(String(now.getFullYear()))
    setJumpM(String(now.getMonth() + 1))
  }

  const doJump = () => {
    const y = parseInt(jumpY, 10)
    const m = parseInt(jumpM, 10)
    if (!Number.isFinite(y) || y < 1900 || y > 2100) return
    if (!Number.isFinite(m) || m < 1 || m > 12) return
    setYear(y)
    setMonth(m - 1)
    setSelDay(null)
  }

  // 选中日期的 key、农历、便签
  const selKey = selDay != null ? dateKey(year, month, selDay) : null
  const selDate = selDay != null ? new Date(year, month, selDay) : null
  const selLunar = selDate ? solarToLunar(selDate) : null
  const selFest = selDate ? festivalOf(selDate) : ''

  // 切换选中日时把草稿同步为该日便签
  useEffect(() => {
    if (selKey) setDraft(notes[selKey] ?? '')
  }, [selKey, notes])

  const saveNote = async () => {
    if (!selKey) return
    const next = { ...notes }
    const v = draft.trim()
    if (v) next[selKey] = v
    else delete next[selKey]
    setNotes(next)
    await localSet(NOTES_KEY, next)
  }

  const hasNote = (d: number) => !!notes[dateKey(year, month, d)]

  return (
    <div className="wx-calendar-panel">
      <div className="cal-nav">
        <button className="set-mini" onClick={() => goMonth(-1)} aria-label="上个月">
          ‹
        </button>
        <b>
          {year} 年 {month + 1} 月
        </b>
        <button className="set-mini" onClick={() => goMonth(1)} aria-label="下个月">
          ›
        </button>
        <button className="set-mini" onClick={goToday}>
          今天
        </button>
      </div>

      <div className="wx-calendar-jump">
        <input
          className="wx-calendar-jinput"
          type="number"
          min={1900}
          max={2100}
          value={jumpY}
          onChange={(e) => setJumpY(e.target.value)}
          aria-label="跳转年份"
        />
        <span className="wx-calendar-jsep">年</span>
        <input
          className="wx-calendar-jinput"
          type="number"
          min={1}
          max={12}
          value={jumpM}
          onChange={(e) => setJumpM(e.target.value)}
          aria-label="跳转月份"
        />
        <span className="wx-calendar-jsep">月</span>
        <button className="set-mini" onClick={doJump}>
          跳转
        </button>
      </div>

      <div className="cal-grid wx-calendar-grid">
        {WEEK_ZH.map((w) => (
          <div key={w} className="cal-cell head">
            {w}
          </div>
        ))}
        {cells.map((d, i) => {
          if (d == null) return <div key={i} className="cal-cell empty" />
          const lunar = solarToLunar(new Date(year, month, d))
          const fest = festivalOf(new Date(year, month, d))
          const sub = fest || (lunar.lDay === 1 ? lunar.monthZh : lunar.dayZh)
          const today = isToday(d)
          const selected = selDay === d
          return (
            <button
              key={i}
              className={`cal-cell wx-calendar-cell${today ? ' today' : ''}${
                selected ? ' wx-calendar-selected' : ''
              }`}
              onClick={() => setSelDay(d)}
            >
              <span className="wx-calendar-solar">{d}</span>
              <span className={`wx-calendar-sub${fest ? ' fest' : ''}`}>{sub}</span>
              {hasNote(d) && <span className="wx-calendar-dot" />}
            </button>
          )
        })}
      </div>

      {selDate && selLunar && (
        <div className="wx-calendar-detail">
          <div className="wx-calendar-detail-head">
            <span className="wx-calendar-detail-date">
              {year} 年 {month + 1} 月 {selDay} 日 · 周{WEEK_ZH[selDate.getDay()]}
            </span>
            <span className="wx-calendar-detail-lunar">
              {selLunar.ganZhi}年 · 属{selLunar.zodiac} · {selLunar.monthZh}
              {selLunar.dayZh}
              {selFest && <span className="wx-calendar-detail-fest"> · {selFest}</span>}
            </span>
          </div>
          <textarea
            className="wx-calendar-note"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="写点当天的便签…"
          />
          <div className="wx-calendar-note-actions">
            <button className="set-btn primary" onClick={saveNote}>
              保存
            </button>
            {selKey && !!notes[selKey] && (
              <button
                className="set-mini danger"
                onClick={() => {
                  setDraft('')
                  const next = { ...notes }
                  delete next[selKey]
                  setNotes(next)
                  void localSet(NOTES_KEY, next)
                }}
              >
                删除
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
