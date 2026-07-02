import { useCallback, useEffect, useRef, useState } from 'react'
import type { CountdownSettings } from '@/lib/types'
import { localGet, localSet } from '@/lib/localStore'

/** 单条倒计时事件。主事件（置顶）与 config.countdown 保持同步。 */
export interface CountdownEvent {
  id: string
  title: string
  /** 目标日期，YYYY-MM-DD（本地日 00:00 基准）。 */
  date: string
  /** 事件创建/起点日期，用于进度环总跨度计算，YYYY-MM-DD。 */
  since?: string
  emoji?: string
  /** 强调色（十六进制或 CSS 颜色），用于进度环与色点。 */
  color?: string
}

/** 多事件列表在 chrome.storage.local 的键。 */
export const EVENTS_KEY = 'w:countdown:events'

/** 预设可选强调色。 */
export const COLOR_CHOICES = [
  '#0a84ff',
  '#5e5ce6',
  '#bf5af2',
  '#ff375f',
  '#ff9f0a',
  '#30d158',
  '#64d2ff',
  '#ac8e68',
]

/** 常用 emoji 快选。 */
export const EMOJI_CHOICES = ['🎯', '🎂', '🎓', '✈️', '💍', '🎄', '🎉', '📅', '💼', '🏁', '❤️', '🌟']

export function newId(): string {
  return `cd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

const ONE_DAY = 86_400_000

/** 目标日期距今整天数（正=未来，负=已过，0=今天）。与旧 daysUntil 一致。 */
export function daysUntilDate(date: string): number {
  const target = new Date(`${date}T00:00:00`)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.ceil((target.getTime() - today.getTime()) / ONE_DAY)
}

/** 本地日 00:00 的时间戳；非法日期返回 NaN。 */
export function localMidnight(date: string): number {
  return new Date(`${date}T00:00:00`).getTime()
}

/**
 * 进度百分比（0–100）。
 * 有 since 时按 since→date 的时间跨度；否则用「当年内已过部分」近似
 * （从今年 1 月 1 日到目标日为一个年度周期），保证总有合理进度环。
 */
export function progressPercent(ev: Pick<CountdownEvent, 'date' | 'since'>, now: number): number {
  const end = localMidnight(ev.date)
  if (Number.isNaN(end)) return 0
  let start = ev.since ? localMidnight(ev.since) : NaN
  if (Number.isNaN(start) || start >= end) {
    // 回退：以目标日所在年份的年初为起点，形成一年的进度周期。
    const endDate = new Date(end)
    start = new Date(endDate.getFullYear(), 0, 1, 0, 0, 0, 0).getTime()
    // 若目标日就在年初或更早，退化为最近 30 天窗口，避免除零/负跨度。
    if (start >= end) start = end - 30 * ONE_DAY
  }
  const span = end - start
  if (span <= 0) return 100
  const p = ((now - start) / span) * 100
  return Math.max(0, Math.min(100, p))
}

/** 精确剩余（用于 <2 天时展示时分秒）。 */
export interface Remaining {
  past: boolean
  days: number
  hours: number
  minutes: number
  seconds: number
  /** 距目标日 00:00 的绝对毫秒差。 */
  ms: number
}

export function remaining(date: string, now: number): Remaining {
  const target = localMidnight(date)
  const diff = target - now
  const abs = Math.abs(diff)
  return {
    past: diff < 0,
    days: Math.floor(abs / ONE_DAY),
    hours: Math.floor((abs % ONE_DAY) / 3_600_000),
    minutes: Math.floor((abs % 3_600_000) / 60_000),
    seconds: Math.floor((abs % 60_000) / 1_000),
    ms: abs,
  }
}

/** 事件 → 主事件配置（写回 config.countdown）。 */
export function toCountdownSettings(ev: CountdownEvent): CountdownSettings {
  return { title: ev.title, date: ev.date }
}

/**
 * 事件列表持久化 hook（chrome.storage.local）。
 * 首次挂载时读取；若为空则用 config.countdown 作为初始主事件补种。
 */
export function useCountdownEvents(seed: CountdownSettings) {
  const [events, setEvents] = useState<CountdownEvent[]>([])
  const [ready, setReady] = useState(false)
  // seed 仅在“存储为空”时使用一次，用 ref 固定避免反复补种。
  const seedRef = useRef(seed)

  useEffect(() => {
    let alive = true
    localGet<CountdownEvent[]>(EVENTS_KEY, []).then((stored) => {
      if (!alive) return
      if (stored.length > 0) {
        setEvents(stored)
      } else {
        const s = seedRef.current
        const first: CountdownEvent[] = s.date
          ? [{ id: newId(), title: s.title || '目标', date: s.date, emoji: '🎯', color: COLOR_CHOICES[0] }]
          : []
        setEvents(first)
        if (first.length > 0) void localSet(EVENTS_KEY, first)
      }
      setReady(true)
    })
    return () => {
      alive = false
    }
  }, [])

  const persist = useCallback((next: CountdownEvent[]) => {
    setEvents(next)
    void localSet(EVENTS_KEY, next)
  }, [])

  return { events, ready, setEvents: persist }
}
