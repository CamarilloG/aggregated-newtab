import { useRef, useState } from 'react'
import type { AppConfig, WidgetInstance, WidgetSize, WidgetType } from '@/lib/types'
import { WIDGET_CATALOG, WIDGET_META } from './widgets/catalog'
import { WIDGET_MODULES, isExpandable } from './widgets/registry'
import { makeSetSettings, type WidgetRenderProps } from './widgets/kit'
import { WidgetExpanded } from './WidgetExpanded'

interface Props {
  config: AppConfig
  update: (fn: (prev: AppConfig) => AppConfig) => void
}

const SIZES: { key: WidgetSize; label: string }[] = [
  { key: 'small', label: '小' },
  { key: 'medium', label: '中' },
  { key: 'large', label: '大' },
]

function defaultSize(type: WidgetType): WidgetSize {
  return WIDGET_META[type]?.wide ? 'medium' : 'small'
}

/** 生成实例 id：加随机后缀，避免快速连续添加多实例时 Date.now 撞车。 */
function genInstanceId(type: WidgetType): string {
  return `${type}-${Date.now().toString(36)}${Math.floor(Math.random() * 100)}`
}

/** 小组件区：iOS 液态玻璃磁贴 + 管理（启用/停用、拖拽排序、尺寸、多实例、添加目录）+ 点击展开详情。 */
export function WidgetsArea({ config, update }: Props) {
  const [edit, setEdit] = useState(false)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [catalogQuery, setCatalogQuery] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  // 拖拽反馈：拖动源半透明、目标位高亮
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const dragId = useRef<string | null>(null)

  const widgets = config.widgets
  const enabled = widgets.filter((w) => w.enabled)
  const catalogItems = WIDGET_CATALOG.filter((item) => `${item.name} ${item.type}`.toLowerCase().includes(catalogQuery.trim().toLowerCase()))

  /** 函数式更新组件列表：基于最新 prev 而非渲染快照，避免同批次连续操作互相覆盖。 */
  const mutate = (fn: (ws: WidgetInstance[]) => WidgetInstance[]) =>
    update((prev) => ({ ...prev, widgets: fn(prev.widgets) }))
  const toggle = (id: string, on: boolean) =>
    mutate((ws) => ws.map((w) => (w.id === id ? { ...w, enabled: on } : w)))
  const setSize = (id: string, size: WidgetSize) =>
    mutate((ws) => ws.map((w) => (w.id === id ? { ...w, size } : w)))
  const addWidget = (type: WidgetType) =>
    mutate((ws) => [...ws, { id: genInstanceId(type), type, enabled: true, size: defaultSize(type) }])

  /**
   * 磁贴上的 ×：多实例类型且不止一个实例时彻底移除该实例（连同私有设置），
   * 否则退回“停用”——保留设置，也避免存储合并逻辑把删光的默认类型复活成启用态。
   */
  const removeWidget = (id: string) =>
    mutate((ws) => {
      const inst = ws.find((w) => w.id === id)
      if (!inst) return ws
      const sameType = ws.filter((w) => w.type === inst.type)
      if (WIDGET_META[inst.type]?.multi && sameType.length > 1) {
        return ws.filter((w) => w.id !== id)
      }
      return ws.map((w) => (w.id === id ? { ...w, enabled: false } : w))
    })

  const onDrop = (targetId: string) => {
    const from = dragId.current
    dragId.current = null
    setDraggingId(null)
    setDragOverId(null)
    if (!from || from === targetId) return
    mutate((ws) => {
      const en = ws.filter((w) => w.enabled)
      const dis = ws.filter((w) => !w.enabled)
      const order = en.map((w) => w.id)
      const fi = order.indexOf(from)
      const ti = order.indexOf(targetId)
      if (fi < 0 || ti < 0) return ws
      const reordered = [...en]
      const [moved] = reordered.splice(fi, 1)
      reordered.splice(ti, 0, moved)
      return [...reordered, ...dis]
    })
  }

  const renderTile = (w: WidgetInstance) => {
    const mod = WIDGET_MODULES[w.type]
    if (!mod) return null
    const props: WidgetRenderProps = {
      instance: w,
      config,
      update,
      setSettings: makeSetSettings(update, w.id),
      expand: isExpandable(w.type) ? () => setExpandedId(w.id) : undefined,
    }
    return <mod.Tile {...props} />
  }

  const expandedInstance = expandedId ? widgets.find((w) => w.id === expandedId) ?? null : null

  return (
    <aside className="widgets">
      <div className="widgets-toolbar">
        {edit && <button className="w-edit" onClick={() => { setCatalogQuery(''); setCatalogOpen(true) }}>+ 添加</button>}
        <button className={`w-edit${edit ? ' on' : ''}`} onClick={() => setEdit((v) => !v)}>
          {edit ? '完成' : '管理'}
        </button>
      </div>

      {enabled.length === 0 && (
        <div className="empty" style={{ gridColumn: '1 / -1' }}>未启用任何组件，点「管理 → 添加」</div>
      )}

      {enabled.map((w) => {
        const size = w.size ?? defaultSize(w.type)
        const meta = WIDGET_META[w.type]
        // 非编辑态：无内部交互的磁贴支持点击任意空白处展开
        const tapExpand = !edit && !!meta?.tapExpand && isExpandable(w.type)
        const removable = !!meta?.multi && widgets.filter((x) => x.type === w.type).length > 1
        return (
          <div
            key={w.id}
            className={[
              'widget-slot',
              `size-${size}`,
              edit ? 'editing' : '',
              tapExpand ? 'tap-expand' : '',
              draggingId === w.id ? 'dragging' : '',
              dragOverId === w.id && draggingId !== w.id ? 'drag-over' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            draggable={edit}
            onDragStart={() => {
              dragId.current = w.id
              setDraggingId(w.id)
            }}
            onDragEnd={() => {
              setDraggingId(null)
              setDragOverId(null)
            }}
            onDragOver={(e) => {
              if (!edit) return
              e.preventDefault()
              if (dragOverId !== w.id) setDragOverId(w.id)
            }}
            onDragLeave={() => {
              if (dragOverId === w.id) setDragOverId(null)
            }}
            onDrop={() => edit && onDrop(w.id)}
            onClick={
              tapExpand
                ? (e) => {
                    // 点到按钮 / 输入框等交互元素，或正在选中文本时不展开
                    const el = e.target as HTMLElement
                    if (el.closest('button, input, textarea, select, a')) return
                    if (window.getSelection()?.toString()) return
                    setExpandedId(w.id)
                  }
                : undefined
            }
          >
            {edit ? (
              <>
                <button
                  className="w-corner w-del"
                  onClick={() => removeWidget(w.id)}
                  title={removable ? '移除该实例' : '停用（设置保留）'}
                >
                  ×
                </button>
                <div className="w-size">
                  {SIZES.map((s) => (
                    <button key={s.key} className={size === s.key ? 'on' : ''} onClick={() => setSize(w.id, s.key)}>
                      {s.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              isExpandable(w.type) && (
                <button className="w-corner w-expand" onClick={() => setExpandedId(w.id)} title="展开">⤢</button>
              )
            )}
            {renderTile(w)}
          </div>
        )
      })}

      {catalogOpen && (
        <div className="widget-catalog-scrim" onMouseDown={(e) => e.currentTarget === e.target && setCatalogOpen(false)}>
          <section className="widget-catalog lg lg-strong">
            <header className="we-head">
              <span className="we-title">添加组件</span>
              <input className="catalog-search" value={catalogQuery} onChange={(e) => setCatalogQuery(e.target.value)} placeholder="搜索组件" />
              <button className="modal-icon" onClick={() => setCatalogOpen(false)} title="关闭">×</button>
            </header>
            <div className="catalog-grid">
              {catalogItems.map((m) => {
                const insts = widgets.filter((w) => w.type === m.type)
                const activeCount = insts.filter((w) => w.enabled).length
                // 多实例类型：优先启用已停用的实例，否则新增一个
                if (m.multi) {
                  return (
                    <button
                      key={m.type}
                      className={`catalog-item${activeCount > 0 ? ' on' : ''}`}
                      onClick={() => {
                        const off = insts.find((w) => !w.enabled)
                        if (off) toggle(off.id, true)
                        else addWidget(m.type)
                      }}
                    >
                      <span className="ci-ico">{m.icon}</span>
                      <span className="ci-name">{m.name}</span>
                      <span className="ci-state">
                        {activeCount > 0 ? `已加 ${activeCount} · 再加一个` : '添加'}
                      </span>
                    </button>
                  )
                }
                const inst = insts[0]
                const on = !!inst?.enabled
                return (
                  <button
                    key={m.type}
                    className={`catalog-item${on ? ' on' : ''}`}
                    onClick={() => (inst ? toggle(inst.id, !on) : addWidget(m.type))}
                  >
                    <span className="ci-ico">{m.icon}</span>
                    <span className="ci-name">{m.name}</span>
                    <span className="ci-state">{on ? '已添加' : '添加'}</span>
                  </button>
                )
              })}
              {catalogItems.length === 0 && <div className="catalog-empty">没有找到匹配组件。</div>}
            </div>
          </section>
        </div>
      )}

      {expandedInstance && (
        <WidgetExpanded
          instance={expandedInstance}
          config={config}
          update={update}
          onClose={() => setExpandedId(null)}
        />
      )}
    </aside>
  )
}
