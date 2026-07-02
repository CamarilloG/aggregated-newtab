import { useMemo, useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import { useNow, widgetSettings, WEEK_ZH, WEEK_ZH_FULL } from '../kit'
import './clock.css'

/** 时钟组件的私有偏好（走 sync，需精简）。 */
interface ClockSettings {
  /** 24 小时制；false 为 12 小时制。 */
  hour24: boolean
  /** 是否显示秒。 */
  showSeconds: boolean
  /** 附加时区（IANA 名），实时走时。控制在合理条数。 */
  zones: string[]
}

const DEFAULTS: ClockSettings = {
  hour24: true,
  showSeconds: false,
  zones: [],
}

/** 附加时区最多条数（精简 sync 配额）。 */
const MAX_ZONES = 8

/** 常用时区预设：value 为 IANA 名（空串代表跟随本地），label 为中文简称。 */
const ZONE_PRESETS: { value: string; label: string }[] = [
  { value: '', label: '本地' },
  { value: 'UTC', label: 'UTC' },
  { value: 'Asia/Shanghai', label: '北京' },
  { value: 'Asia/Tokyo', label: '东京' },
  { value: 'Asia/Dubai', label: '迪拜' },
  { value: 'Asia/Singapore', label: '新加坡' },
  { value: 'Asia/Kolkata', label: '新德里' },
  { value: 'Europe/London', label: '伦敦' },
  { value: 'Europe/Paris', label: '巴黎' },
  { value: 'Europe/Moscow', label: '莫斯科' },
  { value: 'America/New_York', label: '纽约' },
  { value: 'America/Los_Angeles', label: '洛杉矶' },
  { value: 'America/Sao_Paulo', label: '圣保罗' },
  { value: 'Australia/Sydney', label: '悉尼' },
]

/** IANA 名 → 中文简称；未知则截取城市段。 */
function zoneLabel(zone: string): string {
  const hit = ZONE_PRESETS.find((z) => z.value === zone)
  if (hit) return hit.label
  const seg = zone.split('/').pop() ?? zone
  return seg.replace(/_/g, ' ')
}

/** 本地时区 IANA 名。 */
function localZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** 某时区的时/分/秒（用 Intl 计算，免接口）。 */
function zoneParts(date: Date, zone: string): { h: number; m: number; s: number } {
  const zoneKey = zone || undefined
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: zoneKey,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
  const parts = fmt.formatToParts(date)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? '0')
  let h = get('hour')
  if (h === 24) h = 0 // en-GB 午夜偶现 24
  return { h, m: get('minute'), s: get('second') }
}

/** 某时区相对 UTC 的分钟偏移（东正西负）。 */
function zoneOffsetMinutes(date: Date, zone: string): number {
  const zoneKey = zone || localZone()
  // 用 en-US + timeZoneName:longOffset 拿 GMT±HH:MM
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: zoneKey,
      timeZoneName: 'longOffset',
    })
    const name = fmt.formatToParts(date).find((p) => p.type === 'timeZoneName')?.value ?? ''
    const match = name.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/)
    if (match) {
      const sign = match[1] === '-' ? -1 : 1
      const hh = Number(match[2])
      const mm = Number(match[3] ?? '0')
      return sign * (hh * 60 + mm)
    }
  } catch {
    /* 退回下方兜底 */
  }
  return 0
}

/** 与本地的时差文案，如「+1h」「-7h」「-2.5h」「同城」。 */
function diffLabel(date: Date, zone: string): string {
  const local = zoneOffsetMinutes(date, localZone())
  const there = zoneOffsetMinutes(date, zone || localZone())
  const diff = there - local
  if (diff === 0) return '同城'
  const hours = diff / 60
  const sign = diff > 0 ? '+' : '−'
  const abs = Math.abs(hours)
  const text = Number.isInteger(abs) ? String(abs) : abs.toFixed(1)
  return `${sign}${text}h`
}

/** 12/24 制格式化。 */
function fmtTime(
  parts: { h: number; m: number; s: number },
  opts: { hour24: boolean; showSeconds: boolean },
): { main: string; suffix?: string } {
  const { hour24, showSeconds } = opts
  let h = parts.h
  let suffix: string | undefined
  if (!hour24) {
    suffix = h < 12 ? 'AM' : 'PM'
    h = h % 12
    if (h === 0) h = 12
  }
  const hh = hour24 ? String(h).padStart(2, '0') : String(h)
  const mm = String(parts.m).padStart(2, '0')
  const ss = String(parts.s).padStart(2, '0')
  return { main: showSeconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`, suffix }
}

/** ISO 周数（当年第几周，周一为一周之始）。 */
function isoWeek(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
}

/** 当年第几天。 */
function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 0)
  return Math.floor((d.getTime() - start.getTime()) / 86_400_000)
}

/* ---------------------------------- Tile ---------------------------------- */

/** 时钟磁贴（展示信息）：适配小/中/大三种尺寸。 */
export function Tile({ instance }: WidgetRenderProps) {
  const s = widgetSettings(instance, DEFAULTS)
  const now = useNow(s.showSeconds ? 1000 : 15_000)
  const size = instance.size ?? 'medium'

  const local = zoneParts(now, '')
  const { main, suffix } = fmtTime(local, s)
  const extraZone = s.zones[0]

  return (
    <div className={`tile tile-clock ${size === 'small' ? '' : 'wide '}lg wx-clock-tile wx-clock-${size}`}>
      <div className="tile-head">
        <span>时钟</span>
        <span>{WEEK_ZH_FULL[now.getDay()]}</span>
      </div>

      <div className="wx-clock-tile-main">
        <div className="time wx-clock-time">
          {main}
          {suffix && <span className="wx-clock-ampm">{suffix}</span>}
        </div>
        <div className="sub wx-clock-sub">
          {now.getFullYear()} 年 {now.getMonth() + 1} 月 {now.getDate()} 日
        </div>
      </div>

      {size === 'large' && (
        <div className="wx-clock-tile-meta">
          第 {isoWeek(now)} 周 · 全年第 {dayOfYear(now)} 天
        </div>
      )}

      {extraZone !== undefined && size !== 'small' && (
        <div className="wx-clock-tile-zones">
          {s.zones.slice(0, size === 'large' ? 3 : 1).map((z) => {
            const zp = zoneParts(now, z)
            const zt = fmtTime(zp, { hour24: s.hour24, showSeconds: false })
            return (
              <span key={z} className="wx-clock-zchip">
                <span className="wx-clock-zname">{zoneLabel(z)}</span>
                <span className="wx-clock-ztime">
                  {zt.main}
                  {zt.suffix && <i>{zt.suffix}</i>}
                </span>
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

/* -------------------------------- AnalogSVG -------------------------------- */

/** 内联 SVG 模拟表盘，联动本地时间。 */
function AnalogClock({ h, m, s, showSeconds }: { h: number; m: number; s: number; showSeconds: boolean }) {
  const hourAngle = ((h % 12) + m / 60) * 30
  const minuteAngle = (m + s / 60) * 6
  const secondAngle = s * 6
  const ticks = Array.from({ length: 60 }, (_, i) => i)
  const R = 100
  return (
    <svg className="wx-clock-dial" viewBox="0 0 220 220" width="160" height="160" aria-hidden="true">
      <circle cx="110" cy="110" r="104" className="wx-clock-face" />
      <circle cx="110" cy="110" r="104" className="wx-clock-ring" />
      {ticks.map((i) => {
        const major = i % 5 === 0
        const angle = (i * 6 * Math.PI) / 180
        const r1 = major ? R - 12 : R - 6
        const r2 = R
        return (
          <line
            key={i}
            x1={110 + r1 * Math.sin(angle)}
            y1={110 - r1 * Math.cos(angle)}
            x2={110 + r2 * Math.sin(angle)}
            y2={110 - r2 * Math.cos(angle)}
            className={major ? 'wx-clock-tick-major' : 'wx-clock-tick'}
          />
        )
      })}
      {/* 时针 */}
      <line
        x1="110"
        y1="110"
        x2={110 + 52 * Math.sin((hourAngle * Math.PI) / 180)}
        y2={110 - 52 * Math.cos((hourAngle * Math.PI) / 180)}
        className="wx-clock-hand-hour"
      />
      {/* 分针 */}
      <line
        x1="110"
        y1="110"
        x2={110 + 74 * Math.sin((minuteAngle * Math.PI) / 180)}
        y2={110 - 74 * Math.cos((minuteAngle * Math.PI) / 180)}
        className="wx-clock-hand-min"
      />
      {/* 秒针 */}
      {showSeconds && (
        <line
          x1={110 - 18 * Math.sin((secondAngle * Math.PI) / 180)}
          y1={110 + 18 * Math.cos((secondAngle * Math.PI) / 180)}
          x2={110 + 84 * Math.sin((secondAngle * Math.PI) / 180)}
          y2={110 - 84 * Math.cos((secondAngle * Math.PI) / 180)}
          className="wx-clock-hand-sec"
        />
      )}
      <circle cx="110" cy="110" r="5" className="wx-clock-hub" />
    </svg>
  )
}

/* ---------------------------------- Panel --------------------------------- */

/** 时钟详情（世界时钟）。 */
export function Panel({ instance, setSettings }: WidgetRenderProps) {
  const s = widgetSettings(instance, DEFAULTS)
  const now = useNow(1000)
  const [pick, setPick] = useState('')

  const local = zoneParts(now, '')
  const localFmt = fmtTime(local, s)

  // 可添加的预设（排除本地占位与已添加项）
  const addable = useMemo(
    () => ZONE_PRESETS.filter((z) => z.value !== '' && !s.zones.includes(z.value)),
    [s.zones],
  )

  const addZone = (zone: string) => {
    if (!zone || s.zones.includes(zone) || s.zones.length >= MAX_ZONES) return
    setSettings({ zones: [...s.zones, zone] })
    setPick('')
  }
  const removeZone = (zone: string) => setSettings({ zones: s.zones.filter((z) => z !== zone) })

  return (
    <div className="wx-clock-panel">
      {/* 顶部：模拟表盘 + 数字本地时间 */}
      <div className="wx-clock-hero">
        <AnalogClock h={local.h} m={local.m} s={local.s} showSeconds={s.showSeconds} />
        <div className="wx-clock-hero-info">
          <div className="we-clock wx-clock-hero-time">
            {localFmt.main}
            {localFmt.suffix && <small>{localFmt.suffix}</small>}
          </div>
          <div className="we-clock-date">
            {now.getFullYear()} 年 {now.getMonth() + 1} 月 {now.getDate()} 日 · 周{WEEK_ZH[now.getDay()]}
          </div>
          <div className="wx-clock-hero-meta">
            <span className="wx-clock-meta-pill">第 {isoWeek(now)} 周</span>
            <span className="wx-clock-meta-pill">全年第 {dayOfYear(now)} 天</span>
            <span className="wx-clock-meta-pill wx-clock-meta-zone">{zoneLabel(localZone())}</span>
          </div>
        </div>
      </div>

      {/* 偏好开关 */}
      <div className="wx-clock-prefs">
        <button
          className={`chip-toggle${s.hour24 ? ' on' : ''}`}
          onClick={() => setSettings({ hour24: !s.hour24 })}
        >
          {s.hour24 ? '24 小时制' : '12 小时制'}
        </button>
        <button
          className={`chip-toggle${s.showSeconds ? ' on' : ''}`}
          onClick={() => setSettings({ showSeconds: !s.showSeconds })}
        >
          {s.showSeconds ? '显示秒 ✓' : '显示秒'}
        </button>
      </div>

      {/* 世界时钟列表 */}
      <div className="wx-clock-world-head">
        <span>世界时钟</span>
        <span className="wx-clock-count">
          {s.zones.length}/{MAX_ZONES}
        </span>
      </div>

      <ul className="wx-clock-zones">
        {s.zones.length === 0 && (
          <li className="wx-clock-empty">尚未添加时区，从下方选择添加。</li>
        )}
        {s.zones.map((z) => {
          const zp = zoneParts(now, z)
          const zt = fmtTime(zp, s)
          return (
            <li key={z} className="wx-clock-zrow">
              <div className="wx-clock-zrow-left">
                <span className="wx-clock-zrow-name">{zoneLabel(z)}</span>
                <span className="wx-clock-zrow-diff">
                  {diffLabel(now, z)} · {z}
                </span>
              </div>
              <span className="wx-clock-zrow-time">
                {zt.main}
                {zt.suffix && <i>{zt.suffix}</i>}
              </span>
              <button
                className="set-mini danger wx-clock-zrow-del"
                onClick={() => removeZone(z)}
                title="删除"
              >
                ×
              </button>
            </li>
          )
        })}
      </ul>

      {/* 添加时区 */}
      <div className="wx-clock-add">
        <select
          className="wx-clock-select"
          value={pick}
          onChange={(e) => addZone(e.target.value)}
          disabled={s.zones.length >= MAX_ZONES || addable.length === 0}
        >
          <option value="">
            {s.zones.length >= MAX_ZONES
              ? '已达上限'
              : addable.length === 0
                ? '已全部添加'
                : '+ 添加时区…'}
          </option>
          {addable.map((z) => (
            <option key={z.value} value={z.value}>
              {z.label}（{z.value}）
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
