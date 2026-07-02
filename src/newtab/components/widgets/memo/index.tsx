import { useEffect, useMemo, useState } from 'react'
import type { WidgetInstance } from '@/lib/types'
import { useDebouncedCommit, widgetSettings, type WidgetRenderProps } from '../kit'
import { Markdown, toggleTaskLine } from './markdown'
import {
  countWords,
  deriveTitle,
  genId,
  MAIN_ID,
  relativeTime,
  sortNotes,
  useNotes,
  type Note,
} from './store'
import './memo.css'

interface MemoSettings {
  /** 面板当前选中的便签 id */
  activeId: string
  /** 面板是否处于预览模式 */
  preview: boolean
}
const DEFAULTS: MemoSettings = { activeId: MAIN_ID, preview: false }

/** Tile 尺寸类：中/大尺寸给更大的编辑区。 */
function tileSizeClass(instance: WidgetInstance): string {
  const size = instance.size ?? 'small'
  return `wx-memo-tile-${size}`
}

/* ───────────────────────── Tile：主便签快速编辑/预览 ───────────────────────── */

/** 备忘磁贴：编辑主便签（写回 config.memo，防抖持久化）；底部字数 / 最近编辑。 */
export function Tile({ instance, config, update, expand }: WidgetRenderProps) {
  const value = config.memo
  const [text, setText] = useState(value)
  const [preview, setPreview] = useState(false)
  const [editedAt, setEditedAt] = useState(0)
  const commit = useDebouncedCommit<string>((v) => update((p) => ({ ...p, memo: v })), 600)

  // 外部变更（其它标签页 / 面板）同步到本地
  useEffect(() => {
    setText(value)
  }, [value])

  const change = (v: string) => {
    setText(v)
    setEditedAt(Date.now())
    commit(v)
  }

  // 预览态下勾选任务：直接改写正文并立即提交
  const onToggleTask = (line: number) => {
    const next = toggleTaskLine(text, line)
    setText(next)
    setEditedAt(Date.now())
    update((p) => ({ ...p, memo: next }))
  }

  const words = countWords(text)
  const size = instance.size ?? 'small'

  return (
    <div className={`tile tile-memo lg ${tileSizeClass(instance)}`}>
      <div className="tile-head">
        <span>备忘</span>
        <span className="wx-memo-head-actions">
          <button
            className={`wx-memo-mode${preview ? ' on' : ''}`}
            onClick={() => setPreview((v) => !v)}
            title={preview ? '编辑' : '预览'}
          >
            {preview ? '编辑' : '预览'}
          </button>
          {expand && (
            <button className="wx-memo-mode" onClick={expand} title="管理全部便签">
              全部
            </button>
          )}
        </span>
      </div>

      {preview ? (
        <div className="wx-memo-preview memo-area wx-memo-preview-scroll">
          {text.trim() ? (
            <Markdown text={text} onToggleTask={onToggleTask} />
          ) : (
            <span className="faint">暂无内容，切到编辑写点什么…</span>
          )}
        </div>
      ) : (
        <textarea
          className="memo-area"
          value={text}
          onChange={(e) => change(e.target.value)}
          placeholder={size === 'small' ? '随手记…' : '随手记点什么…\n支持 # 标题、**粗体**、- [ ] 清单'}
        />
      )}

      <div className="wx-memo-tile-foot faint">
        <span>{words} 字</span>
        <span>{editedAt ? relativeTime(editedAt) : ''}</span>
      </div>
    </div>
  )
}

/* ───────────────────────── Panel：多便签管理 ───────────────────────── */

/** 备忘详情：左侧便签列表（新建/删除/置顶/切换）+ 右侧编辑/预览。 */
export function Panel({ instance, config, update, setSettings }: WidgetRenderProps) {
  const settings = widgetSettings(instance, DEFAULTS)
  const { notes, setNotes, loaded, persist, saveNotes, savedMemoRef } = useNotes(config.memo)

  const [activeId, setActiveId] = useState<string>(settings.activeId)
  const [preview, setPreview] = useState<boolean>(settings.preview)
  const commitBody = useDebouncedCommit<Note[]>((list) => saveNotes(list), 450)
  const commitMemo = useDebouncedCommit<string>((v) => {
    savedMemoRef.current = v
    update((p) => ({ ...p, memo: v }))
  }, 450)

  // 选中项若不存在（如被删），回落到主便签
  const active = useMemo<Note | undefined>(() => {
    return notes.find((n) => n.id === activeId) ?? notes.find((n) => n.id === MAIN_ID)
  }, [notes, activeId])

  useEffect(() => {
    if (active && active.id !== activeId) setActiveId(active.id)
  }, [active, activeId])

  const persistActive = (nextId: string) => {
    setActiveId(nextId)
    setSettings({ activeId: nextId })
  }
  const togglePreview = () => {
    setPreview((v) => {
      setSettings({ preview: !v })
      return !v
    })
  }

  /** 写入某便签正文：立即改 UI，防抖落盘；主便签同时防抖回写 config.memo。 */
  const editBody = (body: string) => {
    if (!active) return
    const next = sortNotes(
      notes.map((n) => (n.id === active.id ? { ...n, body, updatedAt: Date.now() } : n)),
    )
    setNotes(next)
    commitBody(next)
    if (active.id === MAIN_ID) commitMemo(body)
  }

  const editTitle = (title: string) => {
    if (!active) return
    const next = sortNotes(
      notes.map((n) => (n.id === active.id ? { ...n, title, updatedAt: Date.now() } : n)),
    )
    setNotes(next)
    commitBody(next)
  }

  const addNote = () => {
    const note: Note = { id: genId(), title: '', body: '', pinned: false, updatedAt: Date.now() }
    const next = sortNotes([...notes, note])
    persist(next)
    persistActive(note.id)
    setPreview(false)
    setSettings({ preview: false })
  }

  const delNote = (id: string) => {
    if (id === MAIN_ID) return
    const next = notes.filter((n) => n.id !== id)
    persist(next)
    if (activeId === id) persistActive(MAIN_ID)
  }

  const togglePin = (id: string) => {
    if (id === MAIN_ID) return
    const next = sortNotes(
      notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)),
    )
    persist(next)
  }

  const onToggleTask = (line: number) => {
    if (!active) return
    editBody(toggleTaskLine(active.body, line))
  }

  if (!loaded) {
    return <div className="we-muted">加载便签中…</div>
  }

  const words = active ? countWords(active.body) : 0

  return (
    <div className="wx-memo-panel">
      {/* 左侧列表 */}
      <aside className="wx-memo-list">
        <button className="wx-memo-new set-btn primary" onClick={addNote}>
          + 新建便签
        </button>
        <div className="wx-memo-list-scroll">
          {notes.map((n) => {
            const isMain = n.id === MAIN_ID
            return (
              <div
                key={n.id}
                className={`wx-memo-item${n.id === activeId ? ' active' : ''}`}
                onClick={() => persistActive(n.id)}
              >
                <div className="wx-memo-item-main">
                  <div className="wx-memo-item-title">
                    {isMain && <span className="wx-memo-badge">主</span>}
                    {n.pinned && !isMain && <span className="wx-memo-pin-dot" title="已置顶">📌</span>}
                    <span className="wx-memo-item-name">{deriveTitle(n)}</span>
                  </div>
                  <div className="wx-memo-item-meta faint">
                    {relativeTime(n.updatedAt)} · {countWords(n.body)} 字
                  </div>
                </div>
                {!isMain && (
                  <div className="wx-memo-item-ops">
                    <button
                      className={`wx-memo-op${n.pinned ? ' on' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        togglePin(n.id)
                      }}
                      title={n.pinned ? '取消置顶' : '置顶'}
                    >
                      {n.pinned ? '★' : '☆'}
                    </button>
                    <button
                      className="wx-memo-op danger"
                      onClick={(e) => {
                        e.stopPropagation()
                        delNote(n.id)
                      }}
                      title="删除"
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </aside>

      {/* 右侧编辑/预览 */}
      <section className="wx-memo-editor">
        {active ? (
          <>
            <div className="wx-memo-editor-head">
              <input
                className="wx-memo-title-input"
                value={active.id === MAIN_ID ? '主便签' : active.title}
                onChange={(e) => editTitle(e.target.value)}
                placeholder="标题（留空自动取首行）"
                disabled={active.id === MAIN_ID}
              />
              <button
                className={`set-mini wx-memo-toggle${preview ? ' on' : ''}`}
                onClick={togglePreview}
              >
                {preview ? '编辑' : '预览'}
              </button>
            </div>

            {preview ? (
              <div className="wx-memo-preview wx-memo-editor-body">
                {active.body.trim() ? (
                  <Markdown text={active.body} onToggleTask={onToggleTask} />
                ) : (
                  <div className="we-muted">暂无内容</div>
                )}
              </div>
            ) : (
              <textarea
                className="wx-memo-editor-body wx-memo-textarea"
                value={active.body}
                onChange={(e) => editBody(e.target.value)}
                placeholder={
                  '开始记录…\n\n支持极简 Markdown：\n# 标题   **粗体**   *斜体*   `代码`\n- 列表项   - [ ] 待办   > 引用   --- 分隔线'
                }
              />
            )}

            <div className="wx-memo-editor-foot faint">
              <span>{words} 字</span>
              <span>最近编辑：{relativeTime(active.updatedAt) || '—'}</span>
            </div>
          </>
        ) : (
          <div className="we-muted">选择或新建一条便签</div>
        )}
      </section>
    </div>
  )
}
