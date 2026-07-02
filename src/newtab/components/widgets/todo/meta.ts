// 待办「旁挂元数据」——TodoItem 类型固定为 {id,text,done} 不可扩展，
// 因此优先级 / 截止日期 / 标签 / 备注等附加属性单独存 chrome.storage.local，
// 以 todo id 为 key 关联，与 config.todos 解耦互不影响。
import { useEffect, useState } from 'react'
import { localGet, localSet } from '@/lib/localStore'

/** localStore 中旁挂元数据的存储 key。 */
export const TODO_META_KEY = 'w:todo:meta'

export type Priority = 'high' | 'mid' | 'low'

/** 单条待办的附加元数据（全部可选，缺省即未设置）。 */
export interface TodoMeta {
  priority?: Priority
  /** 截止日期，YYYY-MM-DD */
  due?: string
  tags?: string[]
  note?: string
}

/** 全部旁挂元数据：Record<todoId, TodoMeta>。 */
export type TodoMetaMap = Record<string, TodoMeta>

/** 优先级展示信息：标签文案 + 主题色变量。 */
export const PRIORITY_INFO: Record<Priority, { label: string; color: string; weight: number }> = {
  high: { label: '高', color: 'var(--live)', weight: 3 },
  mid: { label: '中', color: 'var(--accent)', weight: 2 },
  low: { label: '低', color: 'var(--ok)', weight: 1 },
}

/** 判断某条待办是否逾期（有截止日期且早于今天，未完成语义由调用方把控）。 */
export function isOverdue(due: string | undefined): boolean {
  if (!due) return false
  const target = new Date(`${due}T23:59:59`)
  if (Number.isNaN(target.getTime())) return false
  return target.getTime() < Date.now()
}

/** 将 YYYY-MM-DD 转为更友好的相对文案（今天 / 明天 / 逾期 N 天 / M-D）。 */
export function formatDue(due: string): string {
  const target = new Date(`${due}T00:00:00`)
  if (Number.isNaN(target.getTime())) return due
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diff = Math.round((target.getTime() - today.getTime()) / 86_400_000)
  if (diff === 0) return '今天'
  if (diff === 1) return '明天'
  if (diff === -1) return '昨天'
  if (diff < 0) return `逾期 ${Math.abs(diff)} 天`
  if (diff <= 7) return `${diff} 天后`
  const m = target.getMonth() + 1
  const d = target.getDate()
  return `${m}-${d}`
}

/**
 * 读取 / 写入旁挂元数据的 hook。
 * 返回当前 map、以及针对单条 todo 的合并更新器与整表清理器。
 */
export function useTodoMeta() {
  const [meta, setMeta] = useState<TodoMetaMap>({})
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let alive = true
    localGet<TodoMetaMap>(TODO_META_KEY, {}).then((m) => {
      if (!alive) return
      setMeta(m ?? {})
      setReady(true)
    })
    return () => {
      alive = false
    }
  }, [])

  /** 以 next（可为函数）替换整表并持久化。 */
  const commit = (next: TodoMetaMap | ((prev: TodoMetaMap) => TodoMetaMap)) => {
    setMeta((prev) => {
      const value = typeof next === 'function' ? next(prev) : next
      void localSet(TODO_META_KEY, value)
      return value
    })
  }

  /** 合并更新单条 todo 的元数据；传空对象或全 undefined 会清掉该项。 */
  const patchMeta = (id: string, patch: Partial<TodoMeta>) => {
    commit((prev) => {
      const merged: TodoMeta = { ...prev[id], ...patch }
      // 清理无意义的空值，保持存储紧凑
      const cleaned = pruneMeta(merged)
      const next = { ...prev }
      if (cleaned) next[id] = cleaned
      else delete next[id]
      return next
    })
  }

  /** 删除若干 todo 的元数据（在删除待办时顺带清理）。 */
  const dropMeta = (ids: string[]) => {
    if (ids.length === 0) return
    commit((prev) => {
      const next = { ...prev }
      let changed = false
      for (const id of ids) {
        if (id in next) {
          delete next[id]
          changed = true
        }
      }
      return changed ? next : prev
    })
  }

  return { meta, ready, patchMeta, dropMeta }
}

/** 去掉空字段；若整体为空则返回 undefined。 */
function pruneMeta(m: TodoMeta): TodoMeta | undefined {
  const out: TodoMeta = {}
  if (m.priority) out.priority = m.priority
  if (m.due) out.due = m.due
  if (m.tags && m.tags.length > 0) out.tags = m.tags
  if (m.note && m.note.trim()) out.note = m.note.trim()
  return Object.keys(out).length > 0 ? out : undefined
}
