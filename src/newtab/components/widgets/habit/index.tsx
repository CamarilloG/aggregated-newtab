import { useState } from 'react'
import type { WidgetRenderProps } from '../kit'
import { HABIT_ICONS, shiftDay, streakOf, todayKey, useHabits, type Habit } from './store'
import './habit.css'

/* ---------------------------------- Tile ---------------------------------- */

/** 打卡磁贴（展示信息）：今日完成进度 + 每习惯一行快速打卡 + 连续天数。 */
export function Tile({ instance, expand }: WidgetRenderProps) {
  const { data, ready, toggleCheck } = useHabits()
  const size = instance.size ?? 'medium'
  const today = todayKey()
  const habits = data.habits
  const doneToday = habits.filter((h) => (data.checks[h.id] ?? []).includes(today)).length

  const maxRows = size === 'large' ? 7 : 3
  const shown = habits.slice(0, maxRows)
  const hidden = habits.length - shown.length

  return (
    <div className={`tile tile-habit lg wx-habit-tile wx-habit-${size}`}>
      <div className="tile-head">
        <span>打卡</span>
        {habits.length > 0 && (
          <span className="faint" style={{ fontWeight: 400 }}>
            今日 {doneToday}/{habits.length}
            {doneToday === habits.length ? ' 🎉' : ''}
          </span>
        )}
      </div>

      {ready && habits.length === 0 && (
        <div className="wx-habit-empty">
          <div className="faint" style={{ fontSize: 13 }}>
            还没有习惯，建一个开始坚持
          </div>
          {expand && (
            <button className="set-mini wx-habit-empty-btn" onClick={expand}>
              + 新建习惯
            </button>
          )}
        </div>
      )}

      <div className="wx-habit-tile-list">
        {shown.map((h) => {
          const dates = data.checks[h.id] ?? []
          const checked = dates.includes(today)
          const streak = streakOf(dates)
          return (
            <div key={h.id} className="wx-habit-row">
              <span className="wx-habit-ico">{h.icon}</span>
              <span className={`wx-habit-name${checked ? ' done' : ''}`}>{h.name}</span>
              {streak > 0 && <span className="wx-habit-streak">🔥{streak}</span>}
              <button
                className={`wx-habit-tick${checked ? ' on' : ''}`}
                onClick={() => toggleCheck(h.id, today)}
                title={checked ? '取消今日打卡' : '今日打卡'}
              >
                {checked ? '✓' : ''}
              </button>
            </div>
          )
        })}
      </div>

      {hidden > 0 && expand && (
        <button className="wx-habit-more" onClick={expand}>
          还有 {hidden} 个习惯 →
        </button>
      )}
    </div>
  )
}

/* ---------------------------------- Panel ---------------------------------- */

/** 面板里每个习惯展示的近况格子天数（含今天）。 */
const RECENT_DAYS = 14

/** 编辑器：新建 / 重命名共用的图标 + 名称表单行。 */
function HabitForm({
  name,
  icon,
  onName,
  onIcon,
  onSubmit,
  submitLabel,
}: {
  name: string
  icon: string
  onName: (v: string) => void
  onIcon: (v: string) => void
  onSubmit: () => void
  submitLabel: string
}) {
  return (
    <div className="wx-habit-form">
      <div className="wx-habit-icons">
        {HABIT_ICONS.map((ic) => (
          <button
            key={ic}
            type="button"
            className={`wx-habit-icon-pick${icon === ic ? ' on' : ''}`}
            onClick={() => onIcon(ic)}
          >
            {ic}
          </button>
        ))}
      </div>
      <div className="row wx-habit-form-row">
        <input
          className="wx-habit-input"
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder="习惯名称，如：早睡 / 读书 30 分钟"
          onKeyDown={(e) => e.key === 'Enter' && onSubmit()}
        />
        <button className="set-btn primary" type="button" onClick={onSubmit} disabled={!name.trim()}>
          {submitLabel}
        </button>
      </div>
    </div>
  )
}

/** 单个习惯卡片：统计 + 近 14 天格子（点格子补打卡/取消）+ 重命名 / 删除。 */
function HabitCard({
  habit,
  dates,
  recent,
  today,
  onToggle,
  onPatch,
  onRemove,
}: {
  habit: Habit
  dates: string[]
  recent: string[]
  today: string
  onToggle: (date: string) => void
  onPatch: (patch: Partial<Pick<Habit, 'name' | 'icon'>>) => void
  onRemove: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(habit.name)
  const [icon, setIcon] = useState(habit.icon)

  const set = new Set(dates)
  const streak = streakOf(dates)
  const total = dates.length
  const checkedToday = set.has(today)

  const saveEdit = () => {
    if (name.trim()) onPatch({ name: name.trim(), icon })
    setEditing(false)
  }

  return (
    <div className="wx-habit-card">
      <div className="wx-habit-card-head">
        <span className="wx-habit-ico">{habit.icon}</span>
        <span className="wx-habit-card-name">{habit.name}</span>
        <span className="wx-habit-card-meta">
          {streak > 0 && <span className="wx-habit-streak">🔥连续 {streak} 天</span>}
          <span className="faint">共 {total} 次</span>
        </span>
        <button
          className={`wx-habit-iconbtn${editing ? ' on' : ''}`}
          onClick={() => {
            setEditing((v) => !v)
            setName(habit.name)
            setIcon(habit.icon)
          }}
          title="编辑"
        >
          ✎
        </button>
        <button
          className="wx-habit-iconbtn danger"
          onClick={() => {
            if (window.confirm(`删除习惯「${habit.name}」及其全部打卡记录？`)) onRemove()
          }}
          title="删除"
        >
          ×
        </button>
      </div>

      {editing && (
        <HabitForm
          name={name}
          icon={icon}
          onName={setName}
          onIcon={setIcon}
          onSubmit={saveEdit}
          submitLabel="保存"
        />
      )}

      <div className="wx-habit-grid">
        {recent.map((d) => {
          const on = set.has(d)
          const isToday = d === today
          const dayNum = Number(d.slice(-2))
          return (
            <button
              key={d}
              className={`wx-habit-cell${on ? ' on' : ''}${isToday ? ' today' : ''}`}
              onClick={() => onToggle(d)}
              title={`${d}${on ? ' · 已打卡，点击取消' : ' · 点击补打卡'}`}
            >
              {dayNum}
            </button>
          )
        })}
        <button
          className={`wx-habit-today-btn${checkedToday ? ' on' : ''}`}
          onClick={() => onToggle(today)}
        >
          {checkedToday ? '✓ 今日已打卡' : '今日打卡'}
        </button>
      </div>
    </div>
  )
}

/** 打卡详情（应用级）：今日进度 + 新建习惯 + 每习惯近 14 天管理。 */
export function Panel(_props: WidgetRenderProps) {
  const { data, ready, addHabit, patchHabit, removeHabit, toggleCheck } = useHabits()
  const [name, setName] = useState('')
  const [icon, setIcon] = useState(HABIT_ICONS[0])

  const today = todayKey()
  const habits = data.habits
  const doneToday = habits.filter((h) => (data.checks[h.id] ?? []).includes(today)).length
  const pct = habits.length === 0 ? 0 : Math.round((doneToday / habits.length) * 100)

  // 近 N 天（含今天），从旧到新。
  const recent = Array.from({ length: RECENT_DAYS }, (_, i) => shiftDay(today, i - (RECENT_DAYS - 1)))

  const submit = () => {
    addHabit(name, icon)
    setName('')
  }

  return (
    <div className="wx-habit-panel">
      {/* 今日进度 */}
      {habits.length > 0 && (
        <div className="wx-habit-stat">
          <div className="wx-habit-stat-top">
            <span className="wx-habit-stat-num">
              {doneToday}
              <span className="faint"> / {habits.length}</span>
            </span>
            <span className="faint">{pct === 100 ? '今日全部完成 🎉' : `今日完成 ${pct}%`}</span>
          </div>
          <div className="wx-habit-progress">
            <div className="wx-habit-progress-bar" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {/* 新建习惯 */}
      <div className="wx-habit-section">
        <div className="wx-habit-section-title">新建习惯</div>
        <HabitForm
          name={name}
          icon={icon}
          onName={setName}
          onIcon={setIcon}
          onSubmit={submit}
          submitLabel="添加"
        />
      </div>

      {/* 习惯列表 */}
      {ready && habits.length === 0 ? (
        <div className="we-muted">还没有习惯。挑一个图标、起个名字，从今天开始坚持。</div>
      ) : (
        <div className="wx-habit-cards">
          {habits.map((h) => (
            <HabitCard
              key={h.id}
              habit={h}
              dates={data.checks[h.id] ?? []}
              recent={recent}
              today={today}
              onToggle={(d) => toggleCheck(h.id, d)}
              onPatch={(patch) => patchHabit(h.id, patch)}
              onRemove={() => removeHabit(h.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
