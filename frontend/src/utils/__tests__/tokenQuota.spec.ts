import { describe, expect, it } from 'vitest'
import { cloneTokenQuota, validateTokenQuota, tokenQuotaEquivalent, isTokenSubscription } from '../tokenQuota'

const quota = { enabled: true, total_tokens: 100_000_000, base_model: 'base', model_multipliers: { base: 1, flash: 4 } }
describe('normalized token quota', () => {
  it('preserves exact model config independently of discovery and form edits', () => {
    const copy = cloneTokenQuota(quota)
    copy.model_multipliers.flash = 5
    expect(quota.model_multipliers.flash).toBe(4)
    expect(cloneTokenQuota()).toEqual({ enabled: false, total_tokens: 0, base_model: '', model_multipliers: {} })
  })
  it('shows remaining model tokens from normalized balance and clamps exhausted quota', () => {
    expect(tokenQuotaEquivalent(100_000_000 - 80_000_000, 4)).toBe(80_000_000)
    expect(tokenQuotaEquivalent(-1, 4)).toBe(0)
    expect(tokenQuotaEquivalent(0.25, 4)).toBe(1)
  })
  it('requires a positive finite pack and exact model multipliers with base one', () => {
    expect(validateTokenQuota(quota)).toBeNull()
    expect(validateTokenQuota({ ...quota, total_tokens: 0 })).toBe('totalInvalid')
    expect(validateTokenQuota({ ...quota, model_multipliers: { base: 2 } })).toBe('baseInvalid')
    expect(validateTokenQuota({ ...quota, model_multipliers: { base: 1, '*': 4 } })).toBe('modelsInvalid')
    expect(validateTokenQuota({ ...quota, model_multipliers: { base: 1, flash: Infinity } })).toBe('modelsInvalid')
  })
  it.each([0, -1, 0.5, 1_000_000_000_001, Infinity, NaN])('rejects pack size %s outside the integer contract', (total_tokens) => {
    expect(validateTokenQuota({ ...quota, total_tokens })).toBe('totalInvalid')
  })
  it.each([1, 1_000_000_000_000])('accepts pack size boundary %s', (total_tokens) => {
    expect(validateTokenQuota({ ...quota, total_tokens })).toBeNull()
  })
  it.each([0.0000009, 1_000_001, -1, NaN])('rejects multiplier %s outside the contract', (flash) => {
    expect(validateTokenQuota({ ...quota, model_multipliers: { base: 1, flash } })).toBe('modelsInvalid')
  })
  it.each([0.000001, 1_000_000])('accepts multiplier boundary %s', (flash) => {
    expect(validateTokenQuota({ ...quota, model_multipliers: { base: 1, flash } })).toBeNull()
  })
  it.each(['', 'has space', 'has\ttab', 'has\u0085space', 'has\u2003space', 'has\u0000control', 'has\u007fcontrol', 'has\\slash', 'has*wildcard', 'has?wildcard', 'a'.repeat(257), '模'.repeat(86)])('rejects invalid exact model ID %j', (model) => {
    expect(validateTokenQuota({ ...quota, model_multipliers: { base: 1, [model]: 1 } })).toBe('modelsInvalid')
    expect(validateTokenQuota({ ...quota, base_model: model, model_multipliers: { [model]: 1 } })).toBe('baseInvalid')
  })
  it.each(['a'.repeat(256), '模'.repeat(85)])('accepts IDs within the UTF-8 byte limit', (model) => {
    expect(validateTokenQuota({ ...quota, base_model: model, model_multipliers: { [model]: 1 } })).toBeNull()
  })
  it('accepts 500 configured models and rejects 501 while ignoring disabled configs', () => {
    const model_multipliers = Object.fromEntries(Array.from({ length: 500 }, (_, index) => [`model-${index}`, 1]))
    const config = { ...quota, base_model: 'model-0', model_multipliers }
    expect(validateTokenQuota(config)).toBeNull()
    model_multipliers.extra = 1
    expect(validateTokenQuota(config)).toBe('modelCountInvalid')
    expect(validateTokenQuota({ ...config, enabled: false, total_tokens: -1 })).toBeNull()
  })
  it('does not convert legacy subscriptions with raw token usage into token packs', () => {
    expect(isTokenSubscription({ monthly_usage_tokens: 100 } as never)).toBe(false)
    expect(isTokenSubscription({ is_token_quota: true } as never)).toBe(true)
  })
})
