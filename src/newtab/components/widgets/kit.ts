import { useEffect, useRef, useState } from 'react'
import type { AppConfig, WidgetInstance } from '@/lib/types'

/** 全量配置的函数式更新器（与 useConfig 的 update 同签名）。 */
export type Update = (fn: (prev: AppConfig) => AppConfig) => void

/**
 * 统一的小组件渲染 props。磁贴（Tile）与详情面板（Panel）都接收它，
 * 从而任意组件都能读取全量配置、写回全局数据，或持久化“本实例”的私有设置。
 */
export interface WidgetRenderProps {
  /** 当前组件实例（含 id / type / size / settings）。 */
  instance: WidgetInstance
  /** 全量配置（只读，写入请用 update / setSettings）。 */
  config: AppConfig
  /** 函数式更新全量配置（用于 todos / memo 等全局数据）。 */
  update: Update
  /** 合并式更新“本实例”的私有设置，持久化到 chrome.storage.sync。 */
  setSettings: (patch: Record<string, unknown>) => void
  /** 打开该组件详情弹窗（磁贴内可主动触发展开；无 Panel 时为 undefined）。 */
  expand?: () => void
}

/**
 * 读取组件实例的私有设置并叠加默认值。
 * 组件各自定义 Settings 类型，通过本函数拿到“默认值 + 已存值”的合并结果。
 */
export function widgetSettings<T extends object>(instance: WidgetInstance, defaults: T): T {
  return { ...defaults, ...((instance.settings as Partial<T> | undefined) ?? {}) }
}

/** 生成一个只作用于指定实例 id 的 setSettings。 */
export function makeSetSettings(update: Update, id: string) {
  return (patch: Record<string, unknown>) =>
    update((prev) => ({
      ...prev,
      widgets: prev.widgets.map((w) =>
        w.id === id ? { ...w, settings: { ...(w.settings ?? {}), ...patch } } : w,
      ),
    }))
}

/** 每隔 intervalMs 刷新一次的“当前时间”。 */
export function useNow(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

/** 防抖回调：value 变化后 delay 毫秒内无新变化才提交。用于文本输入持久化。 */
export function useDebouncedCommit<T>(commit: (v: T) => void, delay = 500) {
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (v: T) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => commit(v), delay)
  }
}

export const pad2 = (n: number) => String(n).padStart(2, '0')
export const WEEK_ZH = ['日', '一', '二', '三', '四', '五', '六']
export const WEEK_ZH_FULL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
