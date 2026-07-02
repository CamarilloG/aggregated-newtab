// AI 接入的统一抽象（OpenAI 兼容协议）。
// 设计目标：DeepSeek 主力 + OpenRouter 辅助，并能接入任意 OpenAI 兼容端点；
// 同时为向量(embedding) / 生图(image) / 语音(tts) 等能力预留位置。

export type ProviderKind = 'openai-compatible'

export type ModelCapability = 'chat' | 'embedding' | 'image' | 'tts' | 'stt'

/** 一个服务提供方（一组 baseUrl + apiKey）。 */
export interface AIProvider {
  id: string
  name: string
  kind: ProviderKind
  /** OpenAI 兼容根地址，例如 https://api.deepseek.com/v1 */
  baseUrl: string
  apiKey: string
  enabled: boolean
}

/** 某个提供方下的具体模型（本地登记），用于在 UI 中选择。 */
export interface AIModel {
  id: string
  providerId: string
  /** 远端真实模型名，例如 deepseek-chat、openai/gpt-4o-mini */
  model: string
  label: string
  capabilities: ModelCapability[]
}

export interface AISettings {
  providers: AIProvider[]
  models: AIModel[]
  defaultChatModelId?: string
  defaultEmbeddingModelId?: string
  defaultImageModelId?: string
  defaultTTSModelId?: string
}

export type ChatRole = 'system' | 'user' | 'assistant'

export interface ChatMessage {
  role: ChatRole
  content: string
}

export interface ChatOptions {
  temperature?: number
  maxTokens?: number
  /** 透传给 fetch，用于中断请求 */
  signal?: AbortSignal
}

/** 解析后的可调用目标：把 provider 与 model 合并成调用所需的最小信息。 */
export interface ResolvedModel {
  baseUrl: string
  apiKey: string
  model: string
  providerName: string
}
