import { describe, expect, it } from 'vitest'
import { normalizeDisplayText, userFacingPlatformText } from '@/utils/platformColors'

describe('display name normalization', () => {
  it('normalizes Grok spelling in admin and user displays', () => {
    expect(normalizeDisplayText('Gork API')).toBe('Grok API')
    expect(userFacingPlatformText('Gork')).toBe('Grok')
  })

  it('normalizes Zhipu spelling', () => {
    expect(normalizeDisplayText('智普-GLM Plan MAX')).toBe('智谱-GLM Plan MAX')
  })

  it('normalizes ChatGPT Pro tiers to 50x without changing identifiers', () => {
    expect(normalizeDisplayText('ChatGPT-Pro 20x')).toBe('ChatGPT-Pro 50x')
    expect(normalizeDisplayText('GPT Pro 50x')).toBe('ChatGPT-Pro 50x')
  })

  it('keeps the existing Kiro to Claude user-facing alias', () => {
    expect(userFacingPlatformText('Kiro Pro')).toBe('Claude Pro')
    expect(normalizeDisplayText('Kiro Pro')).toBe('Kiro Pro')
  })
})

it('does not invent a tier, change model IDs or corrupt different products', () => {
  for (const label of ['GPT Pro 5x', 'ChatGPT Pro', 'gpt-pro-20x', 'GPT Pro 20xtra', 'GPT Project', 'Claude Max 20x']) {
    expect(normalizeDisplayText(label)).toBe(label)
  }
})
