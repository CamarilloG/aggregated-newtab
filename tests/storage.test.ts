// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CONFIG } from '@/lib/defaults'

describe('AI secret migration', () => {
  beforeEach(() => vi.resetModules())

  it('moves legacy API keys to local storage and removes them from sync/export', async () => {
    const legacy = structuredClone(DEFAULT_CONFIG)
    legacy.ai.providers[0].apiKey = 'legacy-secret'
    let synced: unknown = legacy
    let localSecrets: Record<string, string> = {}
    vi.stubGlobal('chrome', {
      storage: {
        sync: {
          get: async () => ({ config: synced }),
          set: async (value: { config: unknown }) => { synced = value.config },
        },
        local: {
          get: async () => ({ aiProviderSecrets: localSecrets }),
          set: async (value: { aiProviderSecrets: Record<string, string> }) => { localSecrets = value.aiProviderSecrets },
          remove: async () => undefined,
        },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    })
    const storage = await import('@/lib/storage')
    const config = await storage.getConfig()
    expect(config.ai.providers[0].apiKey).toBe('legacy-secret')
    expect(localSecrets.deepseek).toBe('legacy-secret')
    expect((synced as typeof legacy).ai.providers[0].apiKey).toBe('')
    expect(await storage.exportConfig()).not.toContain('legacy-secret')

    config.ai.providers[0].apiKey = ''
    await storage.setConfig(config)
    expect(localSecrets.deepseek).toBeUndefined()
  })
})
