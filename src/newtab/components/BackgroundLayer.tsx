import { useEffect, useRef, useState } from 'react'
import type { BackgroundConfig } from '@/lib/types'
import { localGet, localSet } from '@/lib/localStore'
import { WALLPAPER_SOURCES, resolveWallpaper } from '@/lib/wallpaper'

interface BgCache {
  sourceId: string
  url: string
  ts: number
  day: string
}

const DAY_MS = 86_400_000
const REFRESH_MS = 30 * 60 * 1000

/** 触发壁纸刷新（newtab 的「换背景」按钮 / 设置页「换一张」均派发此事件）。 */
export function refreshWallpaper() {
  window.dispatchEvent(new Event('wallpaper:refresh'))
}

/**
 * 背景层：渲染在内容之下。
 * - gradient：返回 null，由 CSS 彩色光晕（.app-bg::before）呈现
 * - solid：纯色
 * - image / api：图片 + 可调的压暗/模糊遮罩（提升玻璃面板可读性）
 * api 解析失败（如 dev 环境 CORS）时降级到随机美图，再不行则回退渐变。
 */
export function BackgroundLayer({ bg }: { bg: BackgroundConfig }) {
  const [url, setUrl] = useState('')
  const [nonce, setNonce] = useState(0)
  const forceRef = useRef(false)

  useEffect(() => {
    document.documentElement.setAttribute('data-bg', bg.mode)
  }, [bg.mode])

  useEffect(() => {
    const handler = () => {
      forceRef.current = true
      setNonce((n) => n + 1)
    }
    window.addEventListener('wallpaper:refresh', handler)
    return () => window.removeEventListener('wallpaper:refresh', handler)
  }, [])

  useEffect(() => {
    let alive = true
    const force = forceRef.current
    forceRef.current = false

    async function run() {
      if (bg.mode === 'solid' || bg.mode === 'gradient') {
        if (alive) setUrl('')
        return
      }

      if (bg.mode === 'image') {
        if (bg.imageType === 'upload') {
          const data = await localGet<string>('bgUpload', '')
          if (alive) setUrl(data)
        } else if (alive) {
          setUrl(bg.imageUrl)
        }
        return
      }

      // api 模式
      const src = WALLPAPER_SOURCES.find((s) => s.id === bg.apiSourceId)
      const today = new Date().toISOString().slice(0, 10)

      if (!force) {
        const cache = await localGet<BgCache | null>('bgCache', null)
        if (cache && cache.sourceId === bg.apiSourceId) {
          const stillFresh = src?.random
            ? Date.now() - cache.ts < REFRESH_MS
            : cache.day === today || Date.now() - cache.ts < DAY_MS
          if (stillFresh) {
            if (alive) setUrl(cache.url)
            return
          }
        }
      }

      try {
        const resolved = await resolveWallpaper(bg.apiSourceId)
        if (!alive) return
        setUrl(resolved)
        await localSet('bgCache', {
          sourceId: bg.apiSourceId,
          url: resolved,
          ts: Date.now(),
          day: today,
        })
      } catch {
        // 降级：随机美图（无需 fetch、无 CORS 问题）；若本就是它则回退渐变
        if (bg.apiSourceId !== 'picsum') {
          const fallback = await resolveWallpaper('picsum')
          if (alive) setUrl(fallback)
        } else if (alive) {
          setUrl('')
        }
      }
    }

    run()
    return () => {
      alive = false
    }
  }, [bg.mode, bg.apiSourceId, bg.imageType, bg.imageUrl, nonce])

  if (bg.mode === 'solid') {
    return <div className="bg-layer" style={{ background: bg.solidColor }} />
  }

  if ((bg.mode === 'image' || bg.mode === 'api') && url) {
    return (
      <>
        <div className="bg-layer" style={{ backgroundImage: `url("${url}")` }} />
        <div
          className="bg-overlay"
          style={{
            backdropFilter: `blur(${bg.blur}px)`,
            WebkitBackdropFilter: `blur(${bg.blur}px)`,
            background: `rgba(5, 8, 16, ${bg.dim})`,
          }}
        />
      </>
    )
  }

  return null
}
