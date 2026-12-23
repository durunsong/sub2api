import type { CostEstimate, PurchaseDraft } from '@/api/admin/upstreams'

export function validPurchaseDraft(value?: PurchaseDraft) {
  if (!value || (value.paid === null && value.points === null && !value.unit)) return true
  return (
    value.paid !== null &&
    /^[0-9]{1,16}(\.[0-9]{1,2})?$/.test(value.paid) &&
    value.points !== null &&
    /^[0-9]{1,19}$/.test(value.points) &&
    BigInt(value.points) > 0n &&
    BigInt(value.points) <= 9223372036854775807n
  )
}
export function costText(cost: CostEstimate | undefined, t: (key: string) => string) {
  if (!cost || (!cost.priced && !cost.unpriced && !cost.missing_credits)) return '—'
  const reasons = [
    cost.unpriced ? t('upstream.unpriced') : '',
    cost.missing_credits ? t('upstream.missingCredits') : ''
  ].filter(Boolean)
  if (cost.amount === null) return reasons.join(' · ')
  return `¥${cost.amount}${reasons.length ? ` · ${t('upstream.partial')} (${reasons.join(' / ')})` : ''}`
}
