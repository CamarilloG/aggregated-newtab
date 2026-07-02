import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { localGet, localSet } from '@/lib/localStore'
import type { WidgetRenderProps } from '../kit'
import { pad2, useNow, widgetSettings } from '../kit'
import './pomodoro.css'

/* ─────────────────────────── 类型与常量 ─────────────────────────── */

/** 计时阶段。 */
type Phase = 'focus' | 'short' | 'long'

/** 本实例私有设置（走 chrome.storage.sync，需精简）。 */
interface PomoSettings {
  /** 专注时长（分钟）。 */
  focusMin: number
  /** 短休时长（分钟）。 */
  shortBreakMin: number
  /** 长休时长（分钟）。 */
  longBreakMin: number
  /** 长休前需完成的专注轮数。 */
  roundsBeforeLong: number
  /** 自动开始下一段。 */
  autoStart: boolean
  /** 当前任务标签。 */
  task: string
  /** 当前阶段。 */
  phase: Phase
  /** 阶段开始时间戳（ms）；仅在运行态有意义。 */
  startTs: number
  /** 是否正在运行。 */
  running: boolean
  /** 暂停时已累计消耗秒数（用于暂停/继续）。 */
  elapsedSec: number
  /** 本长休周期内已完成的专注轮数（0..roundsBeforeLong）。 */
  cycleCount: number
}

const DEFAULTS: PomoSettings = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  roundsBeforeLong: 4,
  autoStart: false,
  task: '',
  phase: 'focus',
  startTs: 0,
  running: false,
  elapsedSec: 0,
  cycleCount: 0,
}

/** 今日完成统计存储键：Record<'YYYY-MM-DD', number>。 */
const STATS_KEY = 'w:pomodoro:stats'
type Stats = Record<string, number>

const PHASE_LABEL: Record<Phase, string> = { focus: '专注', short: '短休', long: '长休' }

const todayKey = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** 该阶段总时长（秒）。 */
const phaseDuration = (s: PomoSettings, phase: Phase): number => {
  const m = phase === 'focus' ? s.focusMin : phase === 'short' ? s.shortBreakMin : s.longBreakMin
  return Math.max(1, Math.round(m)) * 60
}

/* ─────────────────────────── 提示（音/通知）─────────────────────────── */

/** 短促蜂鸣（WebAudio），失败静默降级。 */
function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const play = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      osc.connect(gain)
      gain.connect(ctx.destination)
      const t = ctx.currentTime + start
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.22, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      osc.start(t)
      osc.stop(t + dur + 0.02)
    }
    play(880, 0, 0.16)
    play(1174, 0.18, 0.22)
    setTimeout(() => ctx.close().catch(() => {}), 700)
  } catch {
    /* 静默降级 */
  }
}

/** 尝试系统通知（仅当已授权），失败静默降级。不请求权限、不改 manifest。 */
function notify(title: string, body: string) {
  try {
    if (typeof Notification === 'undefined') return
    if (Notification.permission === 'granted') new Notification(title, { body })
  } catch {
    /* 静默降级 */
  }
}

/* ─────────────────────────── 共享计时 hook ─────────────────────────── */

interface PomoController {
  s: PomoSettings
  /** 当前剩余秒数（按时间戳推算）。 */
  left: number
  /** 阶段总时长（秒）。 */
  total: number
  /** 进度 0..1（已消耗比例）。 */
  progress: number
  running: boolean
  phase: Phase
  cycleCount: number
  todayDone: number
  set: (patch: Partial<PomoSettings>) => void
  toggle: () => void
  reset: () => void
  skip: () => void
  addTodayDone: () => void
}

/**
 * 番茄钟核心控制器：所有计时状态持久化在 setSettings，剩余时间由 useNow 按
 * (now - startTs) 推算，因此切走标签页再回来仍准确、跨刷新续走。
 */
function usePomodoro(props: WidgetRenderProps): PomoController {
  const s = widgetSettings(props.instance, DEFAULTS)
  const { setSettings } = props
  const now = useNow(1000)

  const set = useCallback((patch: Partial<PomoSettings>) => setSettings(patch), [setSettings])

  const total = phaseDuration(s, s.phase)

  // 运行态：已消耗 = elapsedSec + (now - startTs)；暂停态：已消耗 = elapsedSec。
  const elapsed = s.running && s.startTs > 0 ? s.elapsedSec + (now.getTime() - s.startTs) / 1000 : s.elapsedSec
  const rawLeft = total - elapsed
  const left = Math.max(0, Math.ceil(rawLeft))
  const progress = total > 0 ? Math.min(1, Math.max(0, elapsed / total)) : 0

  /* 今日完成数（localStore）。 */
  const [todayDone, setTodayDone] = useState(0)
  const dayRef = useRef(todayKey())
  useEffect(() => {
    let alive = true
    localGet<Stats>(STATS_KEY, {}).then((st) => {
      if (alive) setTodayDone(st[dayRef.current] ?? 0)
    })
    return () => {
      alive = false
    }
  }, [])

  const addTodayDone = useCallback(() => {
    const day = todayKey()
    dayRef.current = day
    localGet<Stats>(STATS_KEY, {}).then((st) => {
      const next = { ...st, [day]: (st[day] ?? 0) + 1 }
      setTodayDone(next[day])
      void localSet(STATS_KEY, next)
    })
  }, [])

  /** 计算某阶段完成后的下一阶段与新的周期计数。 */
  const nextOf = useCallback(
    (from: Phase, cycle: number): { phase: Phase; cycleCount: number } => {
      if (from === 'focus') {
        const c = cycle + 1
        if (c >= Math.max(1, Math.round(s.roundsBeforeLong))) return { phase: 'long', cycleCount: 0 }
        return { phase: 'short', cycleCount: c }
      }
      // 休息结束 → 回到专注
      return { phase: 'focus', cycleCount: cycle }
    },
    [s.roundsBeforeLong],
  )

  /* 阶段完成检测：由「推算剩余」驱动，避免依赖单个 interval 的连续性。 */
  const firedRef = useRef(false)
  useEffect(() => {
    if (!s.running) {
      firedRef.current = false
      return
    }
    if (rawLeft > 0.001) {
      firedRef.current = false
      return
    }
    if (firedRef.current) return
    firedRef.current = true

    const finished = s.phase
    if (finished === 'focus') addTodayDone()
    const nxt = nextOf(finished, s.cycleCount)

    // 视觉 + 提示音 + 可选通知
    beep()
    notify('番茄钟', finished === 'focus' ? '专注结束，休息一下 ☕' : '休息结束，继续专注 🍅')

    set({
      phase: nxt.phase,
      cycleCount: nxt.cycleCount,
      elapsedSec: 0,
      running: s.autoStart,
      startTs: s.autoStart ? Date.now() : 0,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.running, rawLeft, s.phase, s.cycleCount, s.autoStart, addTodayDone, nextOf, set])

  const toggle = useCallback(() => {
    if (s.running) {
      // 暂停：把已消耗折算进 elapsedSec
      const el = s.startTs > 0 ? s.elapsedSec + (Date.now() - s.startTs) / 1000 : s.elapsedSec
      set({ running: false, elapsedSec: el, startTs: 0 })
    } else {
      set({ running: true, startTs: Date.now() })
    }
  }, [s.running, s.startTs, s.elapsedSec, set])

  const reset = useCallback(() => {
    set({ running: false, startTs: 0, elapsedSec: 0 })
  }, [set])

  const skip = useCallback(() => {
    const nxt = nextOf(s.phase, s.cycleCount)
    set({
      phase: nxt.phase,
      cycleCount: nxt.cycleCount,
      elapsedSec: 0,
      running: false,
      startTs: 0,
    })
  }, [s.phase, s.cycleCount, nextOf, set])

  return {
    s,
    left,
    total,
    progress,
    running: s.running,
    phase: s.phase,
    cycleCount: s.cycleCount,
    todayDone,
    set,
    toggle,
    reset,
    skip,
    addTodayDone,
  }
}

/* ─────────────────────────── 进度环（内联 SVG）─────────────────────────── */

interface RingProps {
  progress: number
  size: number
  stroke: number
  phase: Phase
  children?: ReactNode
}

function Ring({ progress, size, stroke, phase, children }: RingProps) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const dash = c * Math.min(1, Math.max(0, progress))
  return (
    <div className="wx-pomodoro-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={`wx-pomodoro-ring-svg wx-pomodoro-${phase}`}>
        <circle className="wx-pomodoro-ring-bg" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        <circle
          className="wx-pomodoro-ring-fg"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c - dash}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="wx-pomodoro-ring-in">{children}</div>
    </div>
  )
}

const fmtClock = (sec: number) => `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`

/* ─────────────────────────── Tile 磁贴 ─────────────────────────── */

/** 番茄钟磁贴（展示信息）：MM:SS + 进度环、开始/暂停/重置、阶段与轮数、今日番茄数。 */
export function Tile(props: WidgetRenderProps) {
  const c = usePomodoro(props)
  const size = props.instance.size ?? 'medium'
  const ringSize = size === 'small' ? 84 : 96

  return (
    <div className={`tile tile-pomodoro lg wx-pomodoro-tile wx-pomodoro-tile-${size}`}>
      <div className="tile-head" style={{ width: '100%' }}>
        <span>番茄钟</span>
        <span className={`wx-pomodoro-badge wx-pomodoro-${c.phase}`}>{PHASE_LABEL[c.phase]}</span>
      </div>

      <div className="wx-pomodoro-tile-body">
        <Ring progress={c.progress} size={ringSize} stroke={size === 'small' ? 6 : 7} phase={c.phase}>
          <div className="wx-pomodoro-ring-time">{fmtClock(c.left)}</div>
          {size !== 'small' && c.s.task ? <div className="wx-pomodoro-ring-task">{c.s.task}</div> : null}
        </Ring>

        {size !== 'small' && (
          <div className="wx-pomodoro-tile-meta">
            <span>轮 {c.cycleCount}/{Math.max(1, Math.round(c.s.roundsBeforeLong))}</span>
            <span>今日 🍅 {c.todayDone}</span>
          </div>
        )}
      </div>

      <div className="pomo-actions wx-pomodoro-actions">
        <button className={c.running ? '' : 'wx-pomodoro-primary'} onClick={c.toggle}>
          {c.running ? '暂停' : '开始'}
        </button>
        <button onClick={c.reset}>重置</button>
      </div>
    </div>
  )
}

/* ─────────────────────────── 统计条形 ─────────────────────────── */

function StatsBars() {
  const [stats, setStats] = useState<Stats>({})
  useEffect(() => {
    let alive = true
    localGet<Stats>(STATS_KEY, {}).then((st) => alive && setStats(st))
    return () => {
      alive = false
    }
  }, [])

  const days = useMemo(() => {
    const out: { key: string; label: string; count: number }[] = []
    const base = new Date()
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base)
      d.setDate(base.getDate() - i)
      const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
      out.push({ key, label: `${d.getMonth() + 1}/${d.getDate()}`, count: stats[key] ?? 0 })
    }
    return out
  }, [stats])

  const max = Math.max(1, ...days.map((d) => d.count))
  const weekTotal = days.reduce((a, d) => a + d.count, 0)

  return (
    <div className="wx-pomodoro-stats">
      <div className="wx-pomodoro-stats-head">
        <span>最近 7 天</span>
        <span className="we-muted-inline">共 {weekTotal} 个</span>
      </div>
      <div className="wx-pomodoro-bars">
        {days.map((d, i) => (
          <div key={d.key} className="wx-pomodoro-bar-col">
            <div className="wx-pomodoro-bar-track">
              <div
                className={`wx-pomodoro-bar-fill${i === days.length - 1 ? ' today' : ''}`}
                style={{ height: `${d.count > 0 ? Math.max(8, (d.count / max) * 100) : 0}%` }}
                title={`${d.label}：${d.count} 个`}
              />
            </div>
            <div className="wx-pomodoro-bar-num">{d.count || ''}</div>
            <div className="wx-pomodoro-bar-label">{d.label}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ─────────────────────────── Panel 详情 ─────────────────────────── */

const clampNum = (v: string, min: number, max: number, dflt: number) => {
  const n = parseInt(v, 10)
  if (Number.isNaN(n)) return dflt
  return Math.min(max, Math.max(min, n))
}

/** 番茄钟详情（详细信息）：完整设置 + 大号计时器 + 统计。 */
export function Panel(props: WidgetRenderProps) {
  const c = usePomodoro(props)
  const s = c.s

  return (
    <div className="wx-pomodoro-panel">
      <div className="we-center wx-pomodoro-hero">
        <Ring progress={c.progress} size={220} stroke={12} phase={c.phase}>
          <div className={`wx-pomodoro-hero-badge wx-pomodoro-${c.phase}`}>{PHASE_LABEL[c.phase]}</div>
          <div className="wx-pomodoro-hero-time">{fmtClock(c.left)}</div>
          <div className="wx-pomodoro-hero-sub">
            轮 {c.cycleCount}/{Math.max(1, Math.round(s.roundsBeforeLong))} · 今日 🍅 {c.todayDone}
          </div>
        </Ring>
        {s.task ? <div className="wx-pomodoro-hero-task">正在：{s.task}</div> : null}

        <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
          <button className="set-btn primary" onClick={c.toggle}>
            {c.running ? '暂停' : '开始'}
          </button>
          <button className="set-btn" onClick={c.skip}>跳过</button>
          <button className="set-btn" onClick={c.reset}>重置</button>
        </div>
      </div>

      <div className="wx-pomodoro-section-title">任务</div>
      <div className="set-field">
        <span className="lbl">当前任务</span>
        <input
          value={s.task}
          onChange={(e) => c.set({ task: e.target.value.slice(0, 40) })}
          placeholder="例如 写周报 / 复习英语"
        />
      </div>

      <div className="wx-pomodoro-section-title">时长（分钟）</div>
      <div className="wx-pomodoro-grid">
        <label className="wx-pomodoro-num">
          <span>专注</span>
          <input
            type="number"
            min={1}
            max={180}
            value={s.focusMin}
            onChange={(e) => c.set({ focusMin: clampNum(e.target.value, 1, 180, s.focusMin) })}
          />
        </label>
        <label className="wx-pomodoro-num">
          <span>短休</span>
          <input
            type="number"
            min={1}
            max={60}
            value={s.shortBreakMin}
            onChange={(e) => c.set({ shortBreakMin: clampNum(e.target.value, 1, 60, s.shortBreakMin) })}
          />
        </label>
        <label className="wx-pomodoro-num">
          <span>长休</span>
          <input
            type="number"
            min={1}
            max={90}
            value={s.longBreakMin}
            onChange={(e) => c.set({ longBreakMin: clampNum(e.target.value, 1, 90, s.longBreakMin) })}
          />
        </label>
        <label className="wx-pomodoro-num">
          <span>长休前轮数</span>
          <input
            type="number"
            min={1}
            max={12}
            value={s.roundsBeforeLong}
            onChange={(e) => c.set({ roundsBeforeLong: clampNum(e.target.value, 1, 12, s.roundsBeforeLong) })}
          />
        </label>
      </div>

      <div className="wx-pomodoro-quick">
        {[
          { label: '经典 25/5', patch: { focusMin: 25, shortBreakMin: 5, longBreakMin: 15, roundsBeforeLong: 4 } },
          { label: '深度 50/10', patch: { focusMin: 50, shortBreakMin: 10, longBreakMin: 20, roundsBeforeLong: 3 } },
          { label: '短冲 15/3', patch: { focusMin: 15, shortBreakMin: 3, longBreakMin: 10, roundsBeforeLong: 4 } },
        ].map((p) => {
          const on =
            s.focusMin === p.patch.focusMin &&
            s.shortBreakMin === p.patch.shortBreakMin &&
            s.longBreakMin === p.patch.longBreakMin &&
            s.roundsBeforeLong === p.patch.roundsBeforeLong
          return (
            <button key={p.label} className={`chip-toggle${on ? ' on' : ''}`} onClick={() => c.set(p.patch)}>
              {p.label}
            </button>
          )
        })}
      </div>

      <label className="wx-pomodoro-switch">
        <span>自动开始下一段</span>
        <button
          type="button"
          role="switch"
          aria-checked={s.autoStart}
          className={`chip-toggle${s.autoStart ? ' on' : ''}`}
          onClick={() => c.set({ autoStart: !s.autoStart })}
        >
          {s.autoStart ? '开' : '关'}
        </button>
      </label>

      <StatsBars />
    </div>
  )
}
