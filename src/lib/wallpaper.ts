// 在线高清壁纸源（均无需 API Key）。
// 说明：CSS background-image 加载图片不受 CORS 限制；只有「解析 JSON 拿图片地址」这一步是 fetch，
// 在扩展环境（host_permissions）正常，普通 dev 网页可能被 CORS 拦截 —— 调用方已做降级。

export interface WallpaperSource {
  id: string
  name: string
  desc: string
  /** 是否每次都返回随机图（影响缓存策略：随机源按时间间隔刷新，非随机源按天） */
  random: boolean
  /** 需要 fetch 解析（受 CORS 影响）；direct 源可直接作为 background-image */
  needsFetch: boolean
}

export const WALLPAPER_SOURCES: WallpaperSource[] = [
  { id: 'bing', name: 'Bing 每日一图', desc: '微软每日精选，按天更新', random: false, needsFetch: true },
  { id: 'picsum', name: '随机美图', desc: 'Lorem Picsum 随机高清', random: true, needsFetch: false },
  { id: 'wallhaven', name: 'Wallhaven 高清', desc: '随机高清壁纸（SFW）', random: true, needsFetch: true },
]

function buster(): number {
  return Math.floor(Date.now() / 1000)
}

/** 解析某个壁纸源，返回可用于 background-image 的图片 URL。失败抛错由调用方降级。 */
export async function resolveWallpaper(id: string): Promise<string> {
  switch (id) {
    case 'picsum':
      return `https://picsum.photos/1920/1080?random=${buster()}`

    case 'bing': {
      const res = await fetch(
        'https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN',
      )
      const data = await res.json()
      const path: string | undefined = data?.images?.[0]?.url
      if (!path) throw new Error('Bing 响应无图片')
      return path.startsWith('http') ? path : `https://www.bing.com${path}`
    }

    case 'wallhaven': {
      const res = await fetch(
        'https://wallhaven.cc/api/v1/search?categories=100&purity=100&sorting=random&atleast=1920x1080',
      )
      const data = await res.json()
      const list: Array<{ path: string }> = data?.data ?? []
      if (!list.length) throw new Error('Wallhaven 无结果')
      return list[Math.floor(Math.random() * list.length)].path
    }

    default:
      throw new Error(`未知壁纸源: ${id}`)
  }
}
