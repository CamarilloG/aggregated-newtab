const HTML_LIMIT = 480_000

export type SearchFetchErrorCode = 'blocked' | 'timeout' | 'http' | 'cancelled' | 'network' | 'unsafe'

export class SearchFetchError extends Error {
  constructor(public readonly code: SearchFetchErrorCode, message: string) {
    super(message)
    this.name = 'SearchFetchError'
  }
}

export function createRequestId(prefix = 'search'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`
}

export async function fetchSearchHtml(url: string, requestId: string, signal?: AbortSignal): Promise<string> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
    return sendChromeFetch(url, requestId, signal)
  }

  if (/^https?:$/.test(window.location.protocol) && window.location.hostname) {
    try {
      const response = await fetch(`/__ai_search_fetch?url=${encodeURIComponent(url)}`, { signal })
      if (response.status !== 404) {
        const json = await response.json()
        if (!json?.ok) throw new SearchFetchError('network', json?.error ?? '代理请求失败')
        return String(json.data?.text ?? '').slice(0, HTML_LIMIT)
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error
    }
  }

  const response = await fetch(url, { signal, headers: { Accept: 'text/html,application/xhtml+xml' } })
  if (!response.ok) throw new SearchFetchError('http', `HTTP ${response.status}`)
  return (await response.text()).slice(0, HTML_LIMIT)
}

function sendChromeFetch(url: string, requestId: string, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (run: () => void) => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      run()
    }
    const onAbort = () => {
      chrome.runtime.sendMessage({ type: 'search:cancel', requestId })
      finish(() => reject(new DOMException('Aborted', 'AbortError')))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    chrome.runtime.sendMessage({ type: 'search:html', requestId, url }, (response) => {
      const runtimeError = chrome.runtime.lastError
      if (runtimeError) {
        finish(() => reject(new SearchFetchError('network', runtimeError.message ?? '扩展消息通道失败')))
        return
      }
      if (!response?.ok || !response.data) {
        const code = (response?.code ?? 'network') as SearchFetchErrorCode
        finish(() => reject(new SearchFetchError(code, response?.error ?? '搜索请求失败')))
        return
      }
      finish(() => resolve(String(response.data.text ?? '').slice(0, HTML_LIMIT)))
    })
  })
}
