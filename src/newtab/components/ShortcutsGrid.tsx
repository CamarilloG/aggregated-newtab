import { useRef, useState } from 'react'
import type { Shortcut } from '@/lib/types'

function faviconOf(url: string): string {
  try {
    return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=64`
  } catch {
    return ''
  }
}

function genId(): string {
  return `s${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`
}

/** 图标：优先自定义（emoji 或图片 URL），否则网站 favicon，失败回退首字。 */
function Icon({ s }: { s: Shortcut }) {
  const [failed, setFailed] = useState(false)
  const isImg = !!s.icon && /^https?:\/\//.test(s.icon)
  const isEmoji = !!s.icon && !isImg
  if (isEmoji) return <span className="fallback">{s.icon}</span>
  const src = isImg ? (s.icon as string) : faviconOf(s.url)
  if (failed || !src) return <span className="fallback">{s.title.slice(0, 1)}</span>
  return <img src={src} alt={s.title} onError={() => setFailed(true)} />
}

interface Draft {
  id: string | null
  title: string
  url: string
  icon: string
}

interface Props {
  shortcuts: Shortcut[]
  onChange: (next: Shortcut[]) => void
}

/** 快捷入口：仅图标展示；编辑模式下可增删改、拖拽排序。 */
export function ShortcutsGrid({ shortcuts, onChange }: Props) {
  const [editMode, setEditMode] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const dragIndex = useRef<number | null>(null)

  const openNew = () => setDraft({ id: null, title: '', url: '', icon: '' })
  const openEdit = (s: Shortcut) => setDraft({ id: s.id, title: s.title, url: s.url, icon: s.icon ?? '' })

  const save = () => {
    if (!draft) return
    const title = draft.title.trim()
    let url = draft.url.trim()
    if (!title || !url) return
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`
    const icon = draft.icon.trim() || undefined
    if (draft.id) {
      onChange(shortcuts.map((s) => (s.id === draft.id ? { ...s, title, url, icon } : s)))
    } else {
      onChange([...shortcuts, { id: genId(), title, url, icon }])
    }
    setDraft(null)
  }

  const remove = (id: string) => onChange(shortcuts.filter((s) => s.id !== id))

  const onDrop = (target: number) => {
    const from = dragIndex.current
    dragIndex.current = null
    if (from === null || from === target) return
    const next = [...shortcuts]
    const [moved] = next.splice(from, 1)
    next.splice(target, 0, moved)
    onChange(next)
  }

  return (
    <div className="shortcuts">
      {shortcuts.map((s, i) =>
        editMode ? (
          <div
            key={s.id}
            className="shortcut editing"
            draggable
            onDragStart={() => (dragIndex.current = i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => onDrop(i)}
            onClick={() => openEdit(s)}
            title="点击编辑 · 拖拽排序"
          >
            <button
              className="sc-del"
              onClick={(e) => {
                e.stopPropagation()
                remove(s.id)
              }}
              title="删除"
            >
              ×
            </button>
            <Icon s={s} />
          </div>
        ) : (
          <a key={s.id} className="shortcut" href={s.url} title={s.title}>
            <Icon s={s} />
          </a>
        ),
      )}

      <button className="shortcut add" onClick={openNew} title="添加快捷入口">
        ＋
      </button>
      <button
        className={`shortcut edit-toggle${editMode ? ' on' : ''}`}
        onClick={() => setEditMode((v) => !v)}
        title={editMode ? '完成' : '编辑'}
      >
        {editMode ? '✓' : '✎'}
      </button>

      {draft && (
        <div className="sc-scrim" onClick={() => setDraft(null)}>
          <div className="sc-editor lg" onClick={(e) => e.stopPropagation()}>
            <h4>{draft.id ? '编辑快捷入口' : '添加快捷入口'}</h4>
            <label>名称</label>
            <input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="例如 GitHub"
              autoFocus
            />
            <label>网址</label>
            <input
              value={draft.url}
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
              placeholder="github.com 或 https://…"
              onKeyDown={(e) => e.key === 'Enter' && save()}
            />
            <label>图标（可选：emoji 或图片 URL，留空用网站图标）</label>
            <input
              value={draft.icon}
              onChange={(e) => setDraft({ ...draft, icon: e.target.value })}
              placeholder="🐙 或 https://…/icon.png"
            />
            <div className="sc-actions">
              {draft.id && (
                <button
                  className="sc-btn danger"
                  onClick={() => {
                    if (draft.id) remove(draft.id)
                    setDraft(null)
                  }}
                >
                  删除
                </button>
              )}
              <span style={{ flex: 1 }} />
              <button className="sc-btn" onClick={() => setDraft(null)}>
                取消
              </button>
              <button className="sc-btn primary" onClick={save}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
