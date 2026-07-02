import { useCallback, useEffect, useRef, useState } from 'react'
import { localGet, localSet } from '@/lib/localStore'

/** 一条便签。主便签固定 id = MAIN_ID，正文与 config.memo 双向同步。 */
export interface Note {
  id: string
  title: string
  body: string
  pinned: boolean
  updatedAt: number
}

export const NOTES_KEY = 'w:memo:notes'
/** 主便签固定 id：其正文即 config.memo，始终排在最前、不可删除。 */
export const MAIN_ID = 'main'

export function genId(): string {
  return `n${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`
}

/** 从正文首行推断标题（供列表展示，正文本身不含标题行时用占位）。 */
export function deriveTitle(note: Pick<Note, 'title' | 'body'>): string {
  if (note.title.trim()) return note.title.trim()
  const first = note.body
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/^#{1,3}\s+/, '').replace(/^\s*[-*]\s+(\[[ xX]\]\s?)?/, '').trim())
    .find((l) => l.length > 0)
  return first ? first.slice(0, 40) : '无标题便签'
}

/** 统计正文字数：中文按字，英文按词，二者相加。 */
export function countWords(body: string): number {
  const cjk = (body.match(/[一-龥぀-ヿ가-힣]/g) || []).length
  const words = (body.match(/[A-Za-z0-9]+/g) || []).length
  return cjk + words
}

/** 相对时间：刚刚 / N 分钟前 / N 小时前 / N 天前 / 日期。 */
export function relativeTime(ts: number): string {
  if (!ts) return ''
  const diff = Date.now() - ts
  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`
  const d = new Date(ts)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

/** 主便签占位对象（当 localStore 尚无数据或缺失时用它兜底）。 */
export function makeMainNote(body: string): Note {
  return { id: MAIN_ID, title: '主便签', body, pinned: true, updatedAt: Date.now() }
}

/** 便签排序：主便签永远最前，其余置顶优先、再按更新时间倒序。 */
export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => {
    if (a.id === MAIN_ID) return -1
    if (b.id === MAIN_ID) return 1
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return b.updatedAt - a.updatedAt
  })
}

/**
 * 加载/持久化多便签。主便签正文以 config.memo 为准（合并进列表），
 * 对主便签的编辑通过 syncMainBody 回写 config.memo，其余便签只落 localStore。
 */
export function useNotes(memo: string) {
  const [notes, setNotes] = useState<Note[]>([])
  const [loaded, setLoaded] = useState(false)
  const savedMemoRef = useRef(memo)

  // 初次加载：读 localStore，并用 config.memo 覆盖主便签正文。
  useEffect(() => {
    let alive = true
    localGet<Note[]>(NOTES_KEY, []).then((stored) => {
      if (!alive) return
      const list = Array.isArray(stored) ? stored.filter((n) => n && typeof n.id === 'string') : []
      const main = list.find((n) => n.id === MAIN_ID)
      if (main) {
        main.body = memo
        main.pinned = true
      } else {
        list.unshift(makeMainNote(memo))
      }
      setNotes(sortNotes(list))
      setLoaded(true)
    })
    return () => {
      alive = false
    }
    // 仅在挂载时加载一次；memo 的后续变更由下方 effect 同步（此处刻意不依赖 memo）。
  }, [])

  // config.memo 被其它入口（Tile / 其它标签页）改动时，同步进主便签。
  useEffect(() => {
    if (!loaded) return
    if (memo === savedMemoRef.current) return
    savedMemoRef.current = memo
    setNotes((prev) =>
      sortNotes(prev.map((n) => (n.id === MAIN_ID ? { ...n, body: memo } : n))),
    )
  }, [memo, loaded])

  /** 立即更新状态并落盘（用于增删 / 置顶等低频操作）。 */
  const persist = useCallback((next: Note[]) => {
    setNotes(next)
    void localSet(NOTES_KEY, next)
  }, [])

  /** 仅落盘，不改状态（配合防抖，供高频文本编辑用）。 */
  const saveNotes = useCallback((next: Note[]) => {
    void localSet(NOTES_KEY, next)
  }, [])

  return { notes, setNotes, loaded, persist, saveNotes, savedMemoRef }
}
