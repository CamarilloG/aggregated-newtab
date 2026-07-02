import type { ModelCapability } from './types'

/** 内置提供方预设：仅提供 baseUrl 与常见模型，apiKey 留空由用户在设置中填写。 */
export interface ProviderPreset {
  id: string
  name: string
  baseUrl: string
  docUrl?: string
  models: Array<{ model: string; label: string; capabilities: ModelCapability[] }>
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    docUrl: 'https://platform.deepseek.com/',
    models: [
      { model: 'deepseek-chat', label: 'DeepSeek Chat', capabilities: ['chat'] },
      { model: 'deepseek-reasoner', label: 'DeepSeek Reasoner', capabilities: ['chat'] },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    docUrl: 'https://openrouter.ai/',
    models: [
      { model: 'openai/gpt-4o-mini', label: 'GPT-4o mini (OR)', capabilities: ['chat'] },
      { model: 'anthropic/claude-3.5-sonnet', label: 'Claude 3.5 Sonnet (OR)', capabilities: ['chat'] },
      { model: 'google/gemini-flash-1.5', label: 'Gemini Flash 1.5 (OR)', capabilities: ['chat'] },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI 兼容（自定义）',
    baseUrl: 'https://api.openai.com/v1',
    docUrl: 'https://platform.openai.com/',
    models: [
      { model: 'gpt-4o-mini', label: 'GPT-4o mini', capabilities: ['chat'] },
      { model: 'text-embedding-3-small', label: 'Embedding 3 small', capabilities: ['embedding'] },
      { model: 'dall-e-3', label: 'DALL·E 3', capabilities: ['image'] },
      { model: 'tts-1', label: 'TTS-1', capabilities: ['tts'] },
    ],
  },
]
