import type { ModelPlazaGroup, PlazaModel, PlazaOfficialPricing, PlazaType, PlazaUnit } from '@/api/modelPlaza'
import { resolveIntervalPrices } from '@/utils/pricing'
import { formatPlazaPrice } from './prices'

export interface CatalogEntry {
  group: ModelPlazaGroup
  model: PlazaModel
  kind: PlazaType
  title: string
}
export function effectiveFilterRate(group: ModelPlazaGroup): number {
  const displayMultiplier = group.display_multiplier ?? 0
  return displayMultiplier > 0 ? displayMultiplier : (group.rate_multiplier ?? 0)
}

export interface QuoteFormat {
  currency: 'CNY' | 'USD'
  exchangeRate: number
  precision?: 'decimal' | 'significant'
}
export interface Usage {
  input: number
  output: number
  count: number
  seconds: number
  spec: string
}
export const usageLimits = { input: 1e9, output: 1e9, count: 10000, seconds: 15 }
export function validUsage(key: keyof typeof usageLimits, value: number) {
  return Number.isInteger(value) && value > 0 && value <= usageLimits[key]
}

export interface Metric {
  label: string
  local: number | null
  official: number | null
}

export function entry(group: ModelPlazaGroup, model: PlazaModel): CatalogEntry {
  const mode = model.pricing?.billing_mode
  const kind = model.model_type ?? (mode === 'image' || mode === 'video' ? mode : 'text')
  const title = model.name.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, c => c.toUpperCase())
    .replace(/\bGpt\b/g, 'GPT').replace(/\bApi\b/g, 'API')
  return { group, model, kind, title }
}

export function billingUnit(model: PlazaModel, spec?: string): PlazaUnit {
  if (spec && model.pricing && model.request_tiers?.includes(spec)) return 'request'
  if (model.billing_unit) return model.billing_unit
  switch (model.pricing?.billing_mode) {
    case 'video': return 'second'
    case 'image': return 'image'
    case 'per_request': return 'request'
    default: return 'token'
  }
}

export function quoteMoney(amount: number | null, format: QuoteFormat) {
  if (amount == null || !Number.isFinite(amount)) return '—'
  const yuan = format.currency === 'CNY' && format.exchangeRate > 0
  return (yuan ? '¥' : '$') + formatPlazaPrice(yuan ? amount * format.exchangeRate : amount, format.precision)
}

// Token card metrics use the first tier per million. Media matches by label, never by array index.
export function metrics(model: PlazaModel): Metric[] {
  const { pricing: local, official_pricing: official } = model
  if (billingUnit(model) === 'token') {
    const first = (p: PlazaOfficialPricing | null | undefined) => p?.intervals?.length ? resolveIntervalPrices(p.intervals[0], p) : p
    const a = first(local), b = first(official)
    const perMillion = (value?: number | null) => value == null ? null : value * 1e6
    return (['input_price', 'output_price', 'cache_read_price'] as const).map(label => ({
      label, local: perMillion(a?.[label]), official: perMillion(b?.[label])
    }))
  }
  const prices = (p: PlazaOfficialPricing | null | undefined) => {
    const tiers = new Map<string, number>()
    for (const iv of p?.intervals ?? []) {
      if (iv.per_request_price == null) continue
      const label = iv.tier_label || (iv.min_tokens || iv.max_tokens ? `(${iv.min_tokens}, ${iv.max_tokens ?? '∞'}] Token` : '')
      tiers.set(label, iv.per_request_price)
    }
    return tiers
  }
  const a = prices(local), b = prices(official)
  const labels = new Set([...a.keys(), ...b.keys()])
  if (local?.per_request_price != null && (!labels.size || a.size)) labels.add('')
  return Array.from(labels, label => ({
    label,
    local: a.get(label) ?? local?.per_request_price ?? null,
    official: billingUnit(model, label) === billingUnit(model) ? b.get(label) ?? null : null
  })).filter(row => row.label || !['1K', '2K', '4K'].every(key => a.has(key)))
}

function tokenCost(p: PlazaOfficialPricing | null | undefined, usage: Usage, marginal = false) {
  if (!p) return null
  const { input, output } = usage
  const tiers = p.intervals ?? []
  if (!tiers.length) {
    return p.input_price == null || p.output_price == null ? null : input * p.input_price + output * p.output_price
  }
  if (!marginal) {
    const tier = tiers.find(iv => input > iv.min_tokens && (iv.max_tokens == null || input <= iv.max_tokens))
    if (!tier) return null
    const prices = resolveIntervalPrices(tier, p)
    return prices.input_price == null || prices.output_price == null ? null : input * prices.input_price + output * prices.output_price
  }
  const baseOutput = resolveIntervalPrices(tiers[0], p).output_price
  if (baseOutput == null) return null
  let total = output * baseOutput, consumed = 0
  for (const tier of tiers) {
    const rate = resolveIntervalPrices(tier, p).input_price
    if (tier.min_tokens !== consumed || rate == null) return null
    const end = Math.min(input, tier.max_tokens ?? input)
    total += (end - consumed) * rate
    if (end === input) return total
    consumed = end
  }
  return null
}

export function estimate(model: PlazaModel, usage: Usage) {
  const unit = billingUnit(model, usage.spec)
  const missing = { local: null, official: null }
  if (unit === 'token') {
    if (!validUsage('input', usage.input) || !validUsage('output', usage.output)) return missing
    return {
      local: tokenCost(model.pricing, usage, model.long_context_basis === 'marginal'),
      official: tokenCost(model.official_pricing, usage)
    }
  }
  if (!validUsage('count', usage.count) || (unit === 'second' && !validUsage('seconds', usage.seconds))) return missing
  const row = metrics(model).find(item => item.label === usage.spec)
  const units = usage.count * (unit === 'second' ? usage.seconds : 1)
  return {
    local: row?.local == null ? null : row.local * units,
    official: row?.official == null ? null : row.official * units
  }
}
