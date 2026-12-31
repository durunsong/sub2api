import type { TokenQuotaConfig, UserSubscription } from '@/types'

export function cloneTokenQuota(config?: TokenQuotaConfig | null): TokenQuotaConfig {
  return config ? { ...config, model_multipliers: { ...config.model_multipliers } } : {
    enabled: false, total_tokens: 0, base_model: '', model_multipliers: {},
  }
}

export function validateTokenQuota(config: TokenQuotaConfig): string | null {
  if (!config.enabled) return null
  if (!Number.isInteger(config.total_tokens) || config.total_tokens < 1 || config.total_tokens > 1_000_000_000_000) return 'totalInvalid'
  if (!isExactTokenQuotaModel(config.base_model) || config.model_multipliers[config.base_model] !== 1) return 'baseInvalid'
  const models = Object.entries(config.model_multipliers)
  if (models.length > 500) return 'modelCountInvalid'
  if (models.some(([model, ratio]) =>
    !isExactTokenQuotaModel(model) || !Number.isFinite(ratio) || ratio < 0.000001 || ratio > 1_000_000,
  )) return 'modelsInvalid'
  return null
}

export function isExactTokenQuotaModel(model: string): boolean {
  return model.length > 0 && new TextEncoder().encode(model).length <= 256 && !/[\p{White_Space}\p{Cc}*?\\]/u.test(model)
}

export function tokenQuotaEquivalent(remaining: number, multiplier: number): number {
  return Math.max(remaining, 0) * multiplier
}

export function isTokenSubscription(subscription: UserSubscription): boolean {
  return subscription.is_token_quota === true || subscription.group?.token_quota?.enabled === true
}

export function subscriptionPurchaseLocation(subscription: UserSubscription) {
  const query = isTokenSubscription(subscription)
    ? { tab: 'subscription', filter: 'permanent' }
    : { tab: 'subscription', group: String(subscription.group_id) }
  return { path: '/purchase', query }
}

export function formatQuotaTokens(value?: number): string {
  return (value ?? 0).toLocaleString(undefined, { maximumFractionDigits: 8 })
}

export function formatQuotaPercent(value: number | null): string {
  if (value === null) return '—'
  if (value > 0 && value < 0.01) return '<0.01%'
  if (value > 99.99 && value < 100) return '>99.99%'
  return `${Number(value.toFixed(2))}%`
}
