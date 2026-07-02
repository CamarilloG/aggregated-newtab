import { useCallback, useEffect, useState } from 'react'
import type { AppConfig } from './types'
import { getConfig, setConfig, subscribe } from './storage'

interface UseConfigResult {
  config: AppConfig | null
  loading: boolean
  /** 更新配置并持久化；接受局部对象或基于旧值的函数 */
  update: (patch: Partial<AppConfig> | ((prev: AppConfig) => AppConfig)) => Promise<void>
}

/** 加载配置 + 订阅跨页面变更的 React Hook。 */
export function useConfig(): UseConfigResult {
  const [config, setConfigState] = useState<AppConfig | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    getConfig().then((c) => {
      if (alive) {
        setConfigState(c)
        setLoading(false)
      }
    })
    const unsub = subscribe((c) => {
      if (alive) setConfigState(c)
    })
    return () => {
      alive = false
      unsub()
    }
  }, [])

  const update = useCallback<UseConfigResult['update']>(async (patch) => {
    setConfigState((prev) => {
      if (!prev) return prev
      const next = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch }
      void setConfig(next)
      return next
    })
  }, [])

  return { config, loading, update }
}
