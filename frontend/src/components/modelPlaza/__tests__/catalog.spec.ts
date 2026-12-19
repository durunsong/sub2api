import { describe, expect, it } from 'vitest'
import type { PlazaModel, PlazaOfficialPricing } from '@/api/modelPlaza'
import { estimate, metrics, quoteMoney } from '../catalog'

const base = { input_price: 1e-6, output_price: 2e-6, cache_write_price: null, cache_read_price: null }
const official: PlazaOfficialPricing = {
  ...base,
  intervals: [
    { ...base, min_tokens: 0, max_tokens: 10000, per_request_price: null },
    { ...base, min_tokens: 10000, max_tokens: 20000, input_price: 3e-6, output_price: 4e-6, per_request_price: null }
  ]
}
const model: PlazaModel = {
  platform: 'openai', name: 'test', model_type: 'text', billing_unit: 'token', official_pricing: official,
  pricing: { ...base, billing_mode: 'token', image_input_price: null, image_output_price: null, per_request_price: null, intervals: official.intervals! }
}
const usage = { input: 10000, output: 2000, count: 4, seconds: 5, spec: '720p' }

describe('catalog estimates', () => {
  it('uses unrounded standard prices and independent official tiers', () => {
    expect(estimate(model, usage).local).toBeCloseTo(0.014)
    const marginal = { ...model, long_context_basis: 'marginal' as const }
    const total = estimate(marginal, { ...usage, input: 12000 })
    expect(total.local).toBeCloseTo(0.02)
    expect(total.official).toBeCloseTo(0.044)
    expect(estimate(model, { ...usage, input: 20001 }).local).toBeNull()
    expect(quoteMoney(0.014, { currency: 'CNY', exchangeRate: 7, precision: 'significant' })).toBe('¥0.098')
  })
  it('never fabricates local values for a restricted video or uses token prices as media prices', () => {
    const video: PlazaModel = { ...model, model_type: 'video', billing_unit: 'second', pricing: null,
      official_pricing: { ...base, intervals: [{ ...official.intervals![0], tier_label: '720p', per_request_price: 0.03 }] } }
    expect(metrics(video)).toEqual([{ label: '720p', local: null, official: 0.03 }])
    expect(estimate(video, usage)).toEqual({ local: null, official: 0.6 })
    expect(estimate(video, { ...usage, seconds: -1 }).official).toBeNull()
    expect(estimate(video, { ...usage, spec: '480p' }).official).toBeNull()
  })
  it('keeps second-based official prices separate from per-request video overrides', () => {
    const tier = { ...official.intervals![0], tier_label: '720p', per_request_price: 0.3 }
    const mixed: PlazaModel = { ...model, model_type: 'video', billing_unit: 'second', request_tiers: ['720p'],
      pricing: { ...model.pricing!, billing_mode: 'video', intervals: [tier] },
      official_pricing: { ...base, intervals: [{ ...tier, per_request_price: 0.01 }] } }
    expect(estimate(mixed, usage)).toEqual({ local: 1.2, official: null })
    expect(metrics(mixed)[0].official).toBeNull()
  })
  it('does not multiply per-image or per-request rates by duration', () => {
    for (const unit of ['image', 'request', 'second'] as const) {
      const media = { ...model, billing_unit: unit, official_pricing: null,
        pricing: { ...model.pricing!, per_request_price: 0.2, intervals: [] } }
      expect(estimate(media, { ...usage, spec: '' }).local).toBe(unit === 'second' ? 4 : 0.8)
      expect(estimate(media, { ...usage, spec: '', count: 1.5 }).local).toBeNull()
    }
  })
})
