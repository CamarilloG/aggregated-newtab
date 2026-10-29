import type { WidgetType } from '@/lib/types'

export interface WidgetMeta {
  type: WidgetType
  name: string
  icon: string
  /** 是否占两列 */
  wide: boolean
  /** 是否可点击展开详情弹窗 */
  expandable: boolean
  /**
   * 是否支持添加多个实例（各实例私有偏好独立，如多个不同时区的时钟）。
   * 绑定全局 config 数据的组件（todo / memo / weather 等）不启用。
   */
  multi?: boolean
  /**
   * 非编辑态下点击磁贴任意空白处即展开详情。
   * 仅对磁贴内没有易误触交互元素的组件启用；calendar / weather 在磁贴内自行处理点击。
   */
  tapExpand?: boolean
}

/** 组件目录：决定"添加组件"里有哪些可选项，以及磁贴宽窄/是否可展开。 */
export const WIDGET_CATALOG: WidgetMeta[] = [
  { type: 'clock', name: '时钟', icon: '🕐', wide: true, expandable: true, multi: true, tapExpand: true },
  { type: 'calendar', name: '日历', icon: '📅', wide: false, expandable: true },
  { type: 'weather', name: '天气', icon: '⛅', wide: false, expandable: true },
  { type: 'todo', name: '待办', icon: '✅', wide: true, expandable: true },
  { type: 'habit', name: '打卡', icon: '🔥', wide: true, expandable: true },
  { type: 'memo', name: '备忘', icon: '📝', wide: true, expandable: true },
  { type: 'countdown', name: '倒计时', icon: '⏳', wide: false, expandable: true, tapExpand: true },
  { type: 'rate', name: '汇率', icon: '💱', wide: true, expandable: true, tapExpand: true },
  { type: 'hitokoto', name: '一言', icon: '💬', wide: true, expandable: false, multi: true },
  { type: 'pomodoro', name: '番茄钟', icon: '🍅', wide: false, expandable: true },
]

WIDGET_CATALOG.push({ type: 'toolbox', name: '工具箱', icon: '🧰', wide: true, expandable: true, tapExpand: true })
WIDGET_CATALOG.push({ type: 'qrcode', name: '二维码', icon: '▦', wide: false, expandable: true, tapExpand: true })
WIDGET_CATALOG.push({ type: 'color', name: '颜色转换', icon: '🎨', wide: false, expandable: true, tapExpand: true })
WIDGET_CATALOG.push({ type: 'timestamp', name: '时间戳', icon: '⏱️', wide: false, expandable: true, tapExpand: true })
WIDGET_CATALOG.push({ type: 'regex', name: '正则测试', icon: '.*', wide: true, expandable: true, tapExpand: true })
WIDGET_CATALOG.push({ type: 'data', name: '数据格式化', icon: '{ }', wide: true, expandable: true, tapExpand: true })
WIDGET_CATALOG.push({ type: 'crop', name: '图片裁剪', icon: '✂️', wide: true, expandable: true, tapExpand: true })
WIDGET_CATALOG.push({ type: 'hash', name: '文件校验', icon: '#', wide: false, expandable: true, tapExpand: true })
WIDGET_CATALOG.push({ type: 'markdown', name: 'Markdown 预览', icon: 'M↓', wide: true, expandable: true, tapExpand: true })
WIDGET_CATALOG.push({ type: 'unit', name: '单位换算', icon: '⇄', wide: true, expandable: true, tapExpand: true })
WIDGET_CATALOG.push({ type: 'diff', name: '文本对比', icon: '±', wide: true, expandable: true, tapExpand: true })

export const WIDGET_META = Object.fromEntries(WIDGET_CATALOG.map((w) => [w.type, w])) as Record<
  WidgetType,
  WidgetMeta
>
