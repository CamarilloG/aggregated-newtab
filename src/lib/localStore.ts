// 设备本地存储（chrome.storage.local，开发环境回退 localStorage）。
// 用于体积较大、不应随账号同步的数据：上传的背景图、壁纸缓存等。
const hasChromeLocal = typeof chrome !== 'undefined' && !!chrome.storage?.local

export async function localGet<T>(key: string, fallback: T): Promise<T> {
  if (hasChromeLocal) {
    const res = await chrome.storage.local.get(key)
    return (res[key] as T) ?? fallback
  }
  try {
    const raw = localStorage.getItem(`local:${key}`)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export async function localSet(key: string, value: unknown): Promise<void> {
  if (hasChromeLocal) {
    await chrome.storage.local.set({ [key]: value })
    return
  }
  localStorage.setItem(`local:${key}`, JSON.stringify(value))
}

export async function localRemove(key: string): Promise<void> {
  if (hasChromeLocal) {
    await chrome.storage.local.remove(key)
    return
  }
  localStorage.removeItem(`local:${key}`)
}
