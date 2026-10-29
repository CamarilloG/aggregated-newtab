// 通用 OpenAI 兼容网关：所有调用都走 `${baseUrl}/<endpoint>`。
// 注意：在扩展中，跨域请求应在 background service worker 内发起（已声明 host_permissions），
// 这里的函数同样可在页面侧直接调用——后续接入时再决定是否经由 background 代理。
import type { AISettings, ChatMessage, ChatOptions, ResolvedModel } from './types'

/**
 * 把 AISettings + 模型 id 解析为可调用目标。
 * 找不到模型、提供方未启用或未填 apiKey 时返回 null（调用方据此给出提示）。
 */
export function resolveModel(
  ai: AISettings,
  modelId?: string,
  capability: AISettings['models'][number]['capabilities'][number] = 'chat',
): ResolvedModel | null {
  const id = modelId ?? ai.defaultChatModelId
  const model = ai.models.find((item) => item.id === id && item.capabilities.includes(capability))
    ?? ai.models.find((item) => item.capabilities.includes(capability))
  if (!model) return null
  const provider = ai.providers.find((p) => p.id === model.providerId)
  if (!provider || !provider.enabled || !provider.apiKey.trim()) return null
  return {
    baseUrl: provider.baseUrl.replace(/\/$/, ''),
    apiKey: provider.apiKey.trim(),
    model: model.model,
    providerName: provider.name,
  }
}

function authHeaders(apiKey: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  }
}

async function ensureOk(res: Response): Promise<Response> {
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`[AI ${res.status}] ${res.statusText} ${text}`.trim())
  }
  return res
}

/** 一次性返回完整回复。 */
export async function chat(
  target: ResolvedModel,
  messages: ChatMessage[],
  opts: ChatOptions = {},
): Promise<string> {
  const res = await fetch(`${target.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: authHeaders(target.apiKey),
    signal: opts.signal,
    body: JSON.stringify({
      model: target.model,
      messages,
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens,
      stream: false,
    }),
  })
  await ensureOk(res)
  const data = await res.json()
  return data?.choices?.[0]?.message?.content ?? ''
}

/** 流式回复：通过异步生成器逐段产出增量文本（SSE）。 */
export async function* chatStream(
  target: ResolvedModel,
  messages: ChatMessage[],
  opts: ChatOptions = {},
): AsyncGenerator<string, void, unknown> {
  const res = await fetch(`${target.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: authHeaders(target.apiKey),
    signal: opts.signal,
    body: JSON.stringify({
      model: target.model,
      messages,
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens,
      stream: true,
    }),
  })
  await ensureOk(res)
  if (!res.body) return

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) continue
      const payload = trimmed.slice(5).trim()
      if (payload === '[DONE]') return
      try {
        const json = JSON.parse(payload)
        const delta: string | undefined = json?.choices?.[0]?.delta?.content
        if (delta) yield delta
      } catch {
        // 忽略不完整的 SSE 片段
      }
    }
  }
}

/** 文本向量（embedding）。返回每条输入对应的向量。 */
export async function embed(target: ResolvedModel, input: string | string[]): Promise<number[][]> {
  const res = await fetch(`${target.baseUrl}/embeddings`, {
    method: 'POST',
    headers: authHeaders(target.apiKey),
    body: JSON.stringify({ model: target.model, input }),
  })
  await ensureOk(res)
  const data = await res.json()
  return (data?.data ?? []).map((d: { embedding: number[] }) => d.embedding)
}

/** 文生图。返回图片 URL 或 base64 列表（取决于端点实现）。 */
export async function generateImage(
  target: ResolvedModel,
  prompt: string,
  opts: { size?: string; n?: number } = {},
): Promise<string[]> {
  const res = await fetch(`${target.baseUrl}/images/generations`, {
    method: 'POST',
    headers: authHeaders(target.apiKey),
    body: JSON.stringify({ model: target.model, prompt, size: opts.size ?? '1024x1024', n: opts.n ?? 1 }),
  })
  await ensureOk(res)
  const data = await res.json()
  return (data?.data ?? []).map((d: { url?: string; b64_json?: string }) =>
    d.url ?? (d.b64_json ? `data:image/png;base64,${d.b64_json}` : ''),
  )
}

/** 文本转语音（TTS）。返回音频二进制。 */
export async function textToSpeech(
  target: ResolvedModel,
  text: string,
  opts: { voice?: string; format?: string } = {},
): Promise<Blob> {
  const res = await fetch(`${target.baseUrl}/audio/speech`, {
    method: 'POST',
    headers: authHeaders(target.apiKey),
    body: JSON.stringify({
      model: target.model,
      input: text,
      voice: opts.voice ?? 'alloy',
      response_format: opts.format ?? 'mp3',
    }),
  })
  await ensureOk(res)
  return res.blob()
}
