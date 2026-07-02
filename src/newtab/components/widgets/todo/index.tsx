import { useMemo, useState } from 'react'
import type { TodoItem } from '@/lib/types'
import { widgetSettings, type WidgetRenderProps } from '../kit'
import {
  formatDue,
  isOverdue,
  PRIORITY_INFO,
  useTodoMeta,
  type Priority,
  type TodoMeta,
  type TodoMetaMap,
} from './meta'
import './todo.css'

function genId(): string {
  return `t${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`
}

type Filter = 'all' | 'active' | 'done'
type SortBy = 'created' | 'priority' | 'due'

/** 本实例持久化偏好（走 chrome.storage.sync，需精简）。 */
interface TodoSettings {
  hideDone: boolean
  filter: Filter
  sortBy: SortBy
}
const DEFAULTS: TodoSettings = { hideDone: false, filter: 'all', sortBy: 'created' }

/** 依偏好排序：优先级从高到低 / 截止日期从近到远（无期靠后）/ 创建（原顺序）。 */
function sortTodos(todos: TodoItem[], meta: TodoMetaMap, sortBy: SortBy): TodoItem[] {
  if (sortBy === 'created') return todos
  const arr = todos.map((t, i) => ({ t, i }))
  const rank = (t: TodoItem): number => {
    // 已完成沉底；未设优先级视为 0；否则取权重（高 3 / 中 2 / 低 1）
    if (t.done) return -1
    const p = meta[t.id]?.priority
    return p ? PRIORITY_INFO[p].weight : 0
  }
  arr.sort((a, b) => {
    if (sortBy === 'priority') {
      const wa = rank(a.t)
      const wb = rank(b.t)
      if (wa !== wb) return wb - wa
    } else {
      const da = meta[a.t.id]?.due
      const db = meta[b.t.id]?.due
      if (da !== db) {
        if (!da) return 1
        if (!db) return -1
        return da < db ? -1 : 1
      }
    }
    return a.i - b.i
  })
  return arr.map((x) => x.t)
}

function applyFilter(todos: TodoItem[], filter: Filter): TodoItem[] {
  if (filter === 'active') return todos.filter((t) => !t.done)
  if (filter === 'done') return todos.filter((t) => t.done)
  return todos
}

/** 小圆点：优先级色点。 */
function PriorityDot({ priority }: { priority?: Priority }) {
  if (!priority) return null
  return (
    <span
      className="wx-todo-dot"
      style={{ background: PRIORITY_INFO[priority].color }}
      title={`优先级：${PRIORITY_INFO[priority].label}`}
    />
  )
}

/** 截止日期徽标，逾期标红。 */
function DueBadge({ due, done }: { due?: string; done: boolean }) {
  if (!due) return null
  const overdue = !done && isOverdue(due)
  return <span className={`wx-todo-due${overdue ? ' overdue' : ''}`}>{formatDue(due)}</span>
}

/** 完成进度条。 */
function Progress({ total, doneCount }: { total: number; doneCount: number }) {
  const pct = total === 0 ? 0 : Math.round((doneCount / total) * 100)
  return (
    <div className="wx-todo-progress" title={`${doneCount}/${total} 已完成`}>
      <div className="wx-todo-progress-bar" style={{ width: `${pct}%` }} />
    </div>
  )
}

/** 待办磁贴（展示信息）：清单 + 勾选/删除 + 快速添加 + 进度条 + 剩余计数。 */
export function Tile({ instance, config, update, setSettings, expand }: WidgetRenderProps) {
  const todos = config.todos
  const settings = widgetSettings(instance, DEFAULTS)
  const { meta, dropMeta } = useTodoMeta()
  const [text, setText] = useState('')

  const setTodos = (t: TodoItem[]) => update((p) => ({ ...p, todos: t }))

  const add = (e: React.FormEvent) => {
    e.preventDefault()
    const v = text.trim()
    if (!v) return
    setTodos([...todos, { id: genId(), text: v, done: false }])
    setText('')
  }
  const toggle = (id: string) =>
    setTodos(todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))
  const del = (id: string) => {
    setTodos(todos.filter((t) => t.id !== id))
    dropMeta([id])
  }

  const doneCount = todos.filter((t) => t.done).length
  const left = todos.length - doneCount

  // 磁贴按「隐藏已完成」偏好过滤，并按偏好排序。
  const visible = useMemo(() => {
    const base = settings.hideDone ? todos.filter((t) => !t.done) : todos
    return sortTodos(base, meta, settings.sortBy)
  }, [todos, meta, settings.hideDone, settings.sortBy])

  return (
    <div className="tile tile-todo lg wx-todo-tile">
      <div className="tile-head">
        <span>待办</span>
        <span className="wx-todo-head-right">
          {todos.length > 0 && (
            <button
              className={`wx-todo-hidebtn${settings.hideDone ? ' on' : ''}`}
              onClick={() => setSettings({ hideDone: !settings.hideDone })}
              title={settings.hideDone ? '显示已完成' : '隐藏已完成'}
            >
              {settings.hideDone ? '显示完成' : '隐藏完成'}
            </button>
          )}
          {todos.length > 0 && (
            <span className="faint" style={{ fontWeight: 400 }}>
              {left ? `${left} 项待完成` : '已全部完成 🎉'}
            </span>
          )}
        </span>
      </div>

      {todos.length > 0 && <Progress total={todos.length} doneCount={doneCount} />}

      <div className="wx-todo-tile-list">
        {todos.length === 0 && (
          <div className="faint" style={{ fontSize: 13, padding: '4px 0' }}>
            暂无待办，添加一条吧
          </div>
        )}
        {todos.length > 0 && visible.length === 0 && (
          <div className="faint" style={{ fontSize: 13, padding: '4px 0' }}>
            已完成全部隐藏
          </div>
        )}
        {visible.map((t) => {
          const m = meta[t.id]
          return (
            <div key={t.id} className="todo-item wx-todo-row">
              <span className={`tick${t.done ? ' done' : ''}`} onClick={() => toggle(t.id)}>
                {t.done ? '✓' : ''}
              </span>
              <PriorityDot priority={m?.priority} />
              <span className={`wx-todo-text${t.done ? ' done-text' : ''}`}>{t.text}</span>
              <DueBadge due={m?.due} done={t.done} />
              <button className="todo-del" onClick={() => del(t.id)} title="删除">
                ×
              </button>
            </div>
          )
        })}
      </div>

      <form onSubmit={add} className="wx-todo-tile-form">
        <input
          className="add"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="添加待办，回车确认"
        />
      </form>

      {expand && todos.length > 0 && (
        <button className="wx-todo-manage" onClick={expand} title="打开任务管理">
          管理全部 →
        </button>
      )}
    </div>
  )
}

/** 添加时的临时优先级 / 截止日期选择。 */
interface Draft {
  priority?: Priority
  due?: string
}

/** 待办详情（任务管理）：过滤 / 排序 / 优先级 / 截止日期 / 备注 / 清除已完成 / 进度统计。 */
export function Panel({ instance, config, update, setSettings }: WidgetRenderProps) {
  const todos = config.todos
  const settings = widgetSettings(instance, DEFAULTS)
  const { meta, patchMeta, dropMeta } = useTodoMeta()

  const [text, setText] = useState('')
  const [draft, setDraft] = useState<Draft>({})
  const [editingId, setEditingId] = useState<string | null>(null)

  const setTodos = (t: TodoItem[]) => update((p) => ({ ...p, todos: t }))

  const add = (e: React.FormEvent) => {
    e.preventDefault()
    const v = text.trim()
    if (!v) return
    const id = genId()
    setTodos([...todos, { id, text: v, done: false }])
    if (draft.priority || draft.due) {
      patchMeta(id, { priority: draft.priority, due: draft.due })
    }
    setText('')
    setDraft({})
  }
  const toggle = (id: string) =>
    setTodos(todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))
  const del = (id: string) => {
    setTodos(todos.filter((t) => t.id !== id))
    dropMeta([id])
    if (editingId === id) setEditingId(null)
  }
  const editText = (id: string, value: string) =>
    setTodos(todos.map((t) => (t.id === id ? { ...t, text: value } : t)))
  const clearDone = () => {
    const doneIds = todos.filter((t) => t.done).map((t) => t.id)
    setTodos(todos.filter((t) => !t.done))
    dropMeta(doneIds)
  }

  const doneCount = todos.filter((t) => t.done).length
  const pct = todos.length === 0 ? 0 : Math.round((doneCount / todos.length) * 100)

  const list = useMemo(() => {
    const filtered = applyFilter(todos, settings.filter)
    return sortTodos(filtered, meta, settings.sortBy)
  }, [todos, meta, settings.filter, settings.sortBy])

  const FILTERS: { key: Filter; label: string }[] = [
    { key: 'all', label: '全部' },
    { key: 'active', label: '未完成' },
    { key: 'done', label: '已完成' },
  ]
  const SORTS: { key: SortBy; label: string }[] = [
    { key: 'created', label: '创建' },
    { key: 'priority', label: '优先级' },
    { key: 'due', label: '截止日期' },
  ]

  return (
    <div className="wx-todo-panel">
      {/* 进度统计 */}
      <div className="wx-todo-stat">
        <div className="wx-todo-stat-top">
          <span className="wx-todo-stat-num">
            {doneCount}
            <span className="faint"> / {todos.length}</span>
          </span>
          <span className="faint">{pct}% 已完成</span>
        </div>
        <div className="wx-todo-progress">
          <div className="wx-todo-progress-bar" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* 添加行：文本 + 优先级 + 截止日期 */}
      <form onSubmit={add} className="wx-todo-addbox">
        <div className="we-todo-add">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="添加任务，回车确认"
          />
          <button className="set-btn primary" type="submit">
            添加
          </button>
        </div>
        <div className="row wx-todo-draft">
          <span className="wx-todo-draft-lbl">优先级</span>
          {(['high', 'mid', 'low'] as Priority[]).map((p) => (
            <button
              type="button"
              key={p}
              className={`chip-toggle${draft.priority === p ? ' on' : ''}`}
              onClick={() => setDraft((d) => ({ ...d, priority: d.priority === p ? undefined : p }))}
            >
              <span className="wx-todo-dot" style={{ background: PRIORITY_INFO[p].color }} />
              {PRIORITY_INFO[p].label}
            </button>
          ))}
          <input
            type="date"
            className="wx-todo-date"
            value={draft.due ?? ''}
            onChange={(e) => setDraft((d) => ({ ...d, due: e.target.value || undefined }))}
          />
        </div>
      </form>

      {/* 过滤 + 排序 + 清除已完成 */}
      <div className="wx-todo-toolbar">
        <div className="row wx-todo-seg">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              className={`chip-toggle${settings.filter === f.key ? ' on' : ''}`}
              onClick={() => setSettings({ filter: f.key })}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="row wx-todo-sort">
          <span className="faint" style={{ fontSize: 12 }}>
            排序
          </span>
          <select
            className="wx-todo-select"
            value={settings.sortBy}
            onChange={(e) => setSettings({ sortBy: e.target.value as SortBy })}
          >
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          {doneCount > 0 && (
            <button className="set-mini danger" onClick={clearDone}>
              清除已完成
            </button>
          )}
        </div>
      </div>

      {/* 任务列表 */}
      {list.length === 0 ? (
        <div className="we-muted">
          {todos.length === 0 ? '暂无任务，添加一条吧' : '此筛选下没有任务'}
        </div>
      ) : (
        <div className="wx-todo-list">
          {list.map((t) => {
            const m: TodoMeta = meta[t.id] ?? {}
            const overdue = !t.done && isOverdue(m.due)
            const isEditing = editingId === t.id
            return (
              <div key={t.id} className={`wx-todo-panel-item${overdue ? ' overdue' : ''}`}>
                <div className="wx-todo-panel-main">
                  <span
                    className={`tick${t.done ? ' done' : ''}`}
                    onClick={() => toggle(t.id)}
                  >
                    {t.done ? '✓' : ''}
                  </span>
                  <PriorityDot priority={m.priority} />
                  <span className={`wx-todo-text${t.done ? ' done-text' : ''}`}>{t.text}</span>
                  <DueBadge due={m.due} done={t.done} />
                  <button
                    className={`wx-todo-iconbtn${isEditing ? ' on' : ''}`}
                    onClick={() => setEditingId(isEditing ? null : t.id)}
                    title="编辑详情"
                  >
                    ✎
                  </button>
                  <button
                    className="wx-todo-iconbtn danger"
                    onClick={() => del(t.id)}
                    title="删除"
                  >
                    ×
                  </button>
                </div>

                {isEditing && (
                  <div className="wx-todo-editor">
                    <div className="set-field">
                      <span className="lbl">任务内容</span>
                      <input
                        value={t.text}
                        onChange={(e) => editText(t.id, e.target.value)}
                        placeholder="任务内容"
                      />
                    </div>
                    <div className="row">
                      <div className="wx-todo-editor-col">
                        <span className="lbl">优先级</span>
                        <div className="row">
                          {(['high', 'mid', 'low'] as Priority[]).map((p) => (
                            <button
                              key={p}
                              className={`chip-toggle${m.priority === p ? ' on' : ''}`}
                              onClick={() =>
                                patchMeta(t.id, { priority: m.priority === p ? undefined : p })
                              }
                            >
                              <span
                                className="wx-todo-dot"
                                style={{ background: PRIORITY_INFO[p].color }}
                              />
                              {PRIORITY_INFO[p].label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="wx-todo-editor-col">
                        <span className="lbl">截止日期</span>
                        <input
                          type="date"
                          className="wx-todo-date"
                          value={m.due ?? ''}
                          onChange={(e) => patchMeta(t.id, { due: e.target.value || undefined })}
                        />
                      </div>
                    </div>
                    <div className="set-field">
                      <span className="lbl">备注</span>
                      <textarea
                        className="wx-todo-note"
                        value={m.note ?? ''}
                        onChange={(e) => patchMeta(t.id, { note: e.target.value })}
                        placeholder="补充说明（可选）"
                        rows={2}
                      />
                    </div>
                  </div>
                )}

                {!isEditing && m.note && <div className="wx-todo-note-preview">{m.note}</div>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
