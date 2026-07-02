import type { WidgetType } from '@/lib/types'

export interface WidgetMeta {
  type: WidgetType
  name: string
  icon: string
  /** 是否占两列 */
  wide: boolean
  /** 是否可点击展开详情弹窗 */
  expandable: boolean
}

/** 组件目录：决定"添加组件"里有哪些可选项，以及磁贴宽窄/是否可展开。 */
export const WIDGET_CATALOG: WidgetMeta[] = [
  { type: 'clock', name: '时钟', icon: '🕐', wide: true, expandable: true },
  { type: 'calendar', name: '日历', icon: '📅', wide: false, expandable: true },
  { type: 'weather', name: '天气', icon: '⛅', wide: false, expandable: true },
  { type: 'todo', name: '待办', icon: '✅', wide: true, expandable: true },
  { type: 'memo', name: '备忘', icon: '📝', wide: true, expandable: true },
  { type: 'countdown', name: '倒计时', icon: '⏳', wide: false, expandable: true },
  { type: 'rate', name: '汇率', icon: '💱', wide: true, expandable: true },
  { type: 'hitokoto', name: '一言', icon: '💬', wide: true, expandable: false },
  { type: 'pomodoro', name: '番茄钟', icon: '🍅', wide: false, expandable: true },
]

export const WIDGET_META = Object.fromEntries(WIDGET_CATALOG.map((w) => [w.type, w])) as Record<
  WidgetType,
  WidgetMeta
>
