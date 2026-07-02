import { defineConfig, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { resolve } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'

const SEARCH_PROXY_LIMIT = 480_000

function writeProxyJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), timeoutMs)
  try {
    return await fetch(url, {
      signal: ac.signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.7',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36',
      },
    })
  } finally {
    clearTimeout(timer)
  }
}

function devSearchProxy() {
  return {
    name: 'dev-ai-search-proxy',
    configureServer(server: ViteDevServer) {
      server.middlewares.use('/__ai_search_fetch', async (req: IncomingMessage, res: ServerResponse) => {
        try {
          const requestUrl = new URL(req.url ?? '', 'http://localhost')
          const target = requestUrl.searchParams.get('url') ?? ''
          const parsed = new URL(target)
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            writeProxyJson(res, 400, { ok: false, error: '仅支持 HTTP/HTTPS 地址' })
            return
          }

          const upstream = await fetchWithTimeout(parsed.toString(), 9_000)
          const text = (await upstream.text()).slice(0, SEARCH_PROXY_LIMIT)
          if (!upstream.ok) {
            writeProxyJson(res, upstream.status, {
              ok: false,
              error: `上游请求失败：HTTP ${upstream.status}`,
              data: { url: upstream.url, status: upstream.status, text },
            })
            return
          }

          writeProxyJson(res, 200, {
            ok: true,
            data: { url: upstream.url, status: upstream.status, text },
          })
        } catch (e) {
          writeProxyJson(res, 500, {
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          })
        }
      })
    },
  }
}

// Manifest V3 扩展构建：
// - newtab.html / options.html 作为多页入口，输出到 dist 根目录，供 manifest 引用
// - background 服务工作线程单独打包为固定名 background.js（不加 hash），方便 manifest 引用
// - public/ 下的 manifest.json 与 icons/ 会被原样复制到 dist
export default defineConfig({
  plugins: [react(), devSearchProxy()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        newtab: resolve(__dirname, 'newtab.html'),
        options: resolve(__dirname, 'options.html'),
        background: resolve(__dirname, 'src/background/index.ts'),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
})
