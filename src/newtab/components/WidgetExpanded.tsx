import { useEffect } from 'react'
import type { AppConfig, WidgetInstance } from '@/lib/types'
import { WIDGET_META } from './widgets/catalog'
import { WIDGET_MODULES } from './widgets/registry'
import { makeSetSettings, type WidgetRenderProps } from './widgets/kit'

type Update = (fn: (prev: AppConfig) => AppConfig) => void

interface Props {
  instance: WidgetInstance
  config: AppConfig
  update: Update
  onClose: () => void
}

/** 组件展开详情弹窗：统一外壳 + 分发到各组件模块的 Panel。 */
export function WidgetExpanded({ instance, config, update, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const meta = WIDGET_META[instance.type]
  const mod = WIDGET_MODULES[instance.type]
  const Panel = mod?.Panel

  const props: WidgetRenderProps = {
    instance,
    config,
    update,
    setSettings: makeSetSettings(update, instance.id),
    expand: undefined,
  }

  return (
    <div className="widget-expand-scrim" onMouseDown={(e) => e.currentTarget === e.target && onClose()}>
      <section className="widget-expand lg lg-strong" role="dialog" aria-modal="true">
        <header className="we-head">
          <span className="we-title">{meta.icon} {meta.name}</span>
          <button className="modal-icon" onClick={onClose} title="关闭">×</button>
        </header>
        <div className="we-body">
          {Panel ? <Panel {...props} /> : <div className="we-muted">暂无更多详情。</div>}
        </div>
      </section>
    </div>
  )
}
