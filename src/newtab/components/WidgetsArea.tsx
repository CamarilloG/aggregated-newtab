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

/** 小组件区：iOS 液态玻璃磁贴 + 管理（启用/停用、拖拽排序、尺寸、添加目录）+ 点击展开详情。 */
export function WidgetsArea({ config, update }: Props) {
  const [edit, setEdit] = useState(false)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const dragId = useRef<string | null>(null)

  const widgets = config.widgets
  const enabled = widgets.filter((w) => w.enabled)
  const disabled = widgets.filter((w) => !w.enabled)

  const setWidgets = (next: WidgetInstance[]) => update((prev) => ({ ...prev, widgets: next }))
  const toggle = (id: string, on: boolean) => setWidgets(widgets.map((w) => (w.id === id ? { ...w, enabled: on } : w)))
  const setSize = (id: string, size: WidgetSize) => setWidgets(widgets.map((w) => (w.id === id ? { ...w, size } : w)))
  const addWidget = (type: WidgetType) =>
    setWidgets([...widgets, { id: `${type}-${Date.now().toString(36)}`, type, enabled: true, size: defaultSize(type) }])

  const onDrop = (targetId: string) => {
    const from = dragId.current
    dragId.current = null
    if (!from || from === targetId) return
    const order = enabled.map((w) => w.id)
    const fi = order.indexOf(from)
    const ti = order.indexOf(targetId)
    if (fi < 0 || ti < 0) return
    const reordered = [...enabled]
    const [moved] = reordered.splice(fi, 1)
    reordered.splice(ti, 0, moved)
    setWidgets([...reordered, ...disabled])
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
        {edit && <button className="w-edit" onClick={() => setCatalogOpen(true)}>+ 添加</button>}
        <button className={`w-edit${edit ? ' on' : ''}`} onClick={() => setEdit((v) => !v)}>
          {edit ? '完成' : '管理'}
        </button>
      </div>

      {enabled.length === 0 && (
        <div className="empty" style={{ gridColumn: '1 / -1' }}>未启用任何组件，点「管理 → 添加」</div>
      )}

      {enabled.map((w) => {
        const size = w.size ?? defaultSize(w.type)
        return (
          <div
            key={w.id}
            className={`widget-slot size-${size}${edit ? ' editing' : ''}`}
            draggable={edit}
            onDragStart={() => (dragId.current = w.id)}
            onDragOver={(e) => edit && e.preventDefault()}
            onDrop={() => edit && onDrop(w.id)}
          >
            {edit ? (
              <>
                <button className="w-corner w-del" onClick={() => toggle(w.id, false)} title="停用">×</button>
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
              <button className="modal-icon" onClick={() => setCatalogOpen(false)} title="关闭">×</button>
            </header>
            <div className="catalog-grid">
              {WIDGET_CATALOG.map((m) => {
                const inst = widgets.find((w) => w.type === m.type)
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
