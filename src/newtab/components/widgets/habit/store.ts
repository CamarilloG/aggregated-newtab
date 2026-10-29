// 习惯打卡数据 —— 纯本地（chrome.storage.local），与随账号同步的 config 解耦。
// 打卡记录按天累积、体积随时间增长，不适合放 sync 配额。
// 模块级缓存 + 订阅广播：Tile 与 Panel 各自使用 useHabits 时共享同一份数据，
// 任一处写入立即同步到页面上所有实例（避免面板里改完磁贴不刷新）。
import { useCallback, useEffect, useState } from 'react'
import { localGet, localSet } from '@/lib/localStore'
import { pad2 } from '../kit'

export const HABIT_KEY = 'w:habit:data'

/** 一个习惯。 */
export interface Habit {
  id: string
  name: string
  icon: string
  /** 创建日期 YYYY-MM-DD（用于展示坚持起点）。 */
  created: string
}

/** 全部打卡数据：习惯列表 + habitId → 已打卡日期（YYYY-MM-DD）。 */
export interface HabitData {
  habits: Habit[]
  checks: Record<string, string[]>
}

const EMPTY: HabitData = { habits: [], checks: {} }

/** 可选的习惯图标。 */
export const HABIT_ICONS = ['💪', '📖', '🏃', '💧', '🧘', '✍️', '🛌', '🍎', '🎸', '💻', '🌅', '🚶']

/** Date → YYYY-MM-DD（本地时区，避免 toISOString 偏移）。 */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** 今天的 YYYY-MM-DD。 */
export const todayKey = () => dayKey(new Date())

/** 距某天 delta 天的 YYYY-MM-DD（delta 为负即过去）。 */
export function shiftDay(key: string, delta: number): string {
  const [y, m, d] = key.split('-').map(Number)
  return dayKey(new Date(y, m - 1, d + delta))
}

/** 连续打卡天数：从今天（今天未打则从昨天）向前连续计数。 */
export function streakOf(dates: string[]): number {
  const set = new Set(dates)
  let cur = todayKey()
  if (!set.has(cur)) cur = shiftDay(cur, -1)
  let n = 0
  while (set.has(cur)) {
    n++
    cur = shiftDay(cur, -1)
  }
  return n
}

function genId(): string {
  return `h${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`
}

/* ── 模块级共享状态 ─────────────────────────────── */

let cache: HabitData | null = null
let loading: Promise<HabitData> | null = null
const listeners = new Set<(d: HabitData) => void>()

function loadOnce(): Promise<HabitData> {
  if (cache) return Promise.resolve(cache)
  loading ??= localGet<HabitData>(HABIT_KEY, EMPTY).then((d) => {
    cache ??= d && Array.isArray(d.habits) ? d : EMPTY
    return cache
  })
  return loading
}

/** 基于模块缓存做函数式更新并持久化，然后广播给所有 hook 实例。 */
function commitGlobal(fn: (prev: HabitData) => HabitData) {
  cache = fn(cache ?? EMPTY)
  void localSet(HABIT_KEY, cache)
  for (const l of listeners) l(cache)
}

/**
 * 打卡数据 hook：读取 localStore，提供习惯增删改与打卡切换。
 * 页面内所有使用者共享同一份数据，写入即互相同步。
 */
export function useHabits() {
  const [data, setData] = useState<HabitData>(() => cache ?? EMPTY)
  const [ready, setReady] = useState(() => cache !== null)

  useEffect(() => {
    listeners.add(setData)
    let alive = true
    void loadOnce().then((d) => {
      if (!alive) return
      setData(d)
      setReady(true)
    })
    return () => {
      alive = false
      listeners.delete(setData)
    }
  }, [])

  const addHabit = useCallback((name: string, icon: string) => {
    const v = name.trim()
    if (!v) return
    commitGlobal((prev) => ({
      ...prev,
      habits: [...prev.habits, { id: genId(), name: v, icon, created: todayKey() }],
    }))
  }, [])

  const patchHabit = useCallback((id: string, patch: Partial<Pick<Habit, 'name' | 'icon'>>) => {
    commitGlobal((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)),
    }))
  }, [])

  const removeHabit = useCallback((id: string) => {
    commitGlobal((prev) => {
      const checks = { ...prev.checks }
      delete checks[id]
      return { habits: prev.habits.filter((h) => h.id !== id), checks }
    })
  }, [])

  const toggleCheck = useCallback((id: string, date: string) => {
    commitGlobal((prev) => {
      const cur = prev.checks[id] ?? []
      const next = cur.includes(date) ? cur.filter((x) => x !== date) : [...cur, date]
      return { ...prev, checks: { ...prev.checks, [id]: next } }
    })
  }, [])

  return { data, ready, addHabit, patchHabit, removeHabit, toggleCheck }
}
