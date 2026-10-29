import type { BiliFollowing, BiliUpdate, BiliUpdatesCursor, BiliUpdatesPage } from '@/lib/types'

export interface BiliNav {
  isLogin: boolean
  uname?: string
  mid?: number
  face?: string
}

/** 是否处于扩展环境（有 background 可代理请求）。dev 网页下为 false。 */
export function biliAvailable(): boolean {
  return typeof chrome !== 'undefined' && !!chrome.runtime?.id
}

function send<T>(message: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(message, (res) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message))
          return
        }
        if (!res?.ok) {
          reject(new Error(res?.error ?? '请求失败'))
          return
        }
        resolve(res.data as T)
      })
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)))
    }
  })
}

/** 读取 B站登录态（复用浏览器已登录的 Cookie）。 */
export const getBiliNav = () => send<BiliNav>({ type: 'bili:nav' })

/** 拉取「我的关注」聚合动态；传入 mids 时按指定 UP 单独检索后合并。 */
export const getBiliUpdates = (mids?: string[]) => send<BiliUpdate[]>({ type: 'bili:updates', mids })

/** 分页拉取「我的关注」聚合动态，用于滚动到底继续加载。 */
export const getBiliUpdatesPage = (mids?: string[], cursor?: BiliUpdatesCursor) =>
  send<BiliUpdatesPage>({ type: 'bili:updates', mids, cursor, page: true })

/** 拉取我的关注列表（用于订阅管理）。 */
export const getBiliFollowings = () => send<BiliFollowing[]>({ type: 'bili:followings' })
