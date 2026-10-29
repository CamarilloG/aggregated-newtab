import type { FC } from 'react'
import type { WidgetType } from '@/lib/types'
import type { WidgetRenderProps } from './kit'

import * as clock from './clock'
import * as calendar from './calendar'
import * as weather from './weather'
import * as todo from './todo'
import * as memo from './memo'
import * as countdown from './countdown'
import * as rate from './rate'
import * as hitokoto from './hitokoto'
import * as pomodoro from './pomodoro'
import * as habit from './habit'
import * as toolbox from './toolbox'
import * as qrcode from './qrcode'
import * as color from './color'
import * as timestamp from './timestamp'
import * as regex from './regex'
import * as data from './data'
import * as crop from './crop'
import * as hash from './hash'
import * as markdown from './markdown'
import * as unit from './unit'
import * as diff from './diff'

/** 一个小组件模块：磁贴（展示信息）+ 可选详情面板（详细信息）。 */
export interface WidgetModule {
  Tile: FC<WidgetRenderProps>
  Panel?: FC<WidgetRenderProps>
}

/** 组件类型 → 模块。新增组件在此登记即可接入渲染与展开。 */
export const WIDGET_MODULES: Record<WidgetType, WidgetModule> = {
  clock: { Tile: clock.Tile, Panel: clock.Panel },
  calendar: { Tile: calendar.Tile, Panel: calendar.Panel },
  weather: { Tile: weather.Tile, Panel: weather.Panel },
  todo: { Tile: todo.Tile, Panel: todo.Panel },
  memo: { Tile: memo.Tile, Panel: memo.Panel },
  countdown: { Tile: countdown.Tile, Panel: countdown.Panel },
  rate: { Tile: rate.Tile, Panel: rate.Panel },
  hitokoto: { Tile: hitokoto.Tile, Panel: hitokoto.Panel },
  pomodoro: { Tile: pomodoro.Tile, Panel: pomodoro.Panel },
  habit: { Tile: habit.Tile, Panel: habit.Panel },
  toolbox: { Tile: toolbox.Tile, Panel: toolbox.Panel },
  qrcode: { Tile: qrcode.Tile, Panel: qrcode.Panel },
  color: { Tile: color.Tile, Panel: color.Panel },
  timestamp: { Tile: timestamp.Tile, Panel: timestamp.Panel },
  regex: { Tile: regex.Tile, Panel: regex.Panel },
  data: { Tile: data.Tile, Panel: data.Panel },
  crop: { Tile: crop.Tile, Panel: crop.Panel },
  hash: { Tile: hash.Tile, Panel: hash.Panel },
  markdown: { Tile: markdown.Tile, Panel: markdown.Panel },
  unit: { Tile: unit.Tile, Panel: unit.Panel },
  diff: { Tile: diff.Tile, Panel: diff.Panel },
}

/** 该类型是否可展开详情（存在 Panel 即可）。 */
export function isExpandable(type: WidgetType): boolean {
  return !!WIDGET_MODULES[type]?.Panel
}
