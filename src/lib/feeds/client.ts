import type { FeedFetchResult, FeedPlatformId, FeedPlatformSettings } from '@/lib/types'

export function feedAvailable(): boolean {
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

export const getPlatformFeed = (platformId: FeedPlatformId, settings: FeedPlatformSettings) =>
  send<FeedFetchResult>({ type: 'feed:updates', platformId, settings })
