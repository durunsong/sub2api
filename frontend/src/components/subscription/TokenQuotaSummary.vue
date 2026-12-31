<template>
  <div :class="purchase ? 'space-y-2 text-[13px]' : 'space-y-3 text-sm'" data-test="token-quota-summary">
    <div v-if="showMeter" class="min-w-0 space-y-2" :class="{ 'min-w-40': compact }">
      <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span class="font-medium text-gray-900 dark:text-gray-100">{{ t(compact ? 'tokenQuota.usage' : 'tokenQuota.remaining') }}</span>
        <span v-if="compact" class="text-xs font-semibold tabular-nums text-primary-700 dark:text-primary-300">{{ meterLabel }}</span>
        <span v-else class="text-xs text-gray-600 dark:text-gray-400">{{ t('tokenQuota.permanent') }}</span>
      </div>
      <p v-if="!compact" class="break-all text-3xl font-semibold tracking-tight tabular-nums text-gray-900 dark:text-gray-100">{{ formatQuotaTokens(remaining) }}</p>
      <div v-if="percent !== null" role="meter" :aria-label="t(compact ? 'tokenQuota.used' : 'tokenQuota.remaining')"
        aria-valuemin="0" aria-valuemax="100" :aria-valuenow="percent" :aria-valuetext="meterLabel"
        class="h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
        <div class="h-full rounded-full" :class="compact ? 'bg-primary-500' : 'bg-emerald-600 dark:bg-emerald-400'" :style="{ width: `${percent}%` }" />
      </div>
      <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs tabular-nums">
        <span v-if="!compact" class="font-semibold text-emerald-700 dark:text-emerald-300">{{ meterLabel }}</span>
        <span v-if="compact && $slots.usageDetails" class="whitespace-nowrap text-gray-600 dark:text-gray-400">
          {{ t('tokenQuota.rawUsed', { used: displayedUsed }) }}<slot
            name="usageDetails" :raw="displayedUsed" :used="used" :total="total"
            :remaining="remaining" :meter-label="meterLabel"
          /> / {{ formatQuotaTokens(total) }}
        </span>
        <span v-else class="text-gray-600 dark:text-gray-400">{{ t('tokenQuota.usedOfTotal', { used: displayedUsed, total: formatQuotaTokens(total) }) }}</span>
      </div>
    </div>
    <template v-else>
      <p v-if="!purchase" class="font-medium text-gray-900 dark:text-gray-100">{{ t('tokenQuota.permanent') }}</p>
      <dl class="grid grid-cols-1 gap-2" :class="purchase ? 'border-t border-gray-200 pt-3 dark:border-dark-600' : 'sm:grid-cols-3'">
        <div>
          <dt class="text-gray-600 dark:text-gray-400">{{ t(subscription ? 'tokenQuota.total' : redemption ? 'tokenQuota.perCode' : 'tokenQuota.packSize') }}</dt>
          <dd class="break-words font-semibold tabular-nums text-gray-900 dark:text-gray-100" :class="{ 'mt-1 text-[23px]': purchase }">{{ formatQuotaTokens(total) }}</dd>
        </div>
        <template v-if="subscription">
          <div><dt class="text-gray-600 dark:text-gray-400">{{ t('tokenQuota.used') }}</dt><dd class="break-words tabular-nums">{{ formatQuotaTokens(subscription.token_quota_used) }}</dd></div>
          <div><dt class="text-gray-600 dark:text-gray-400">{{ t('tokenQuota.remaining') }}</dt><dd class="break-words font-semibold tabular-nums">{{ formatQuotaTokens(remaining) }}</dd></div>
        </template>
      </dl>
    </template>
    <p v-if="purchase" class="text-xs text-gray-600 dark:text-gray-400">{{ t('tokenQuota.repurchaseHint') }}</p>
    <component :is="showMeter || purchase ? 'details' : 'div'" v-if="!showMeter || (!compact && modelCount)"
      class="space-y-2" :class="{ 'border-t border-gray-200 dark:border-dark-600': showMeter || purchase, 'pt-2': showMeter }">
      <summary v-if="showMeter || purchase" class="cursor-pointer rounded text-xs font-medium text-gray-700 focus-visible:outline-primary-500 dark:text-gray-300" :class="{ 'py-2.5': purchase }">{{ t('tokenQuota.modelDetails', { count: modelCount }) }}</summary>
      <p class="break-words text-xs text-gray-600 dark:text-gray-400">{{ t('tokenQuota.baseline', { model: config?.base_model ?? '—' }) }}</p>
      <dl v-if="config" class="space-y-1 border-t border-gray-200 pt-2 dark:border-dark-600">
        <div v-for="(multiplier, model) in config.model_multipliers" :key="model" class="flex flex-wrap justify-between gap-x-3 gap-y-1">
          <dt class="min-w-0 break-all text-gray-600 dark:text-gray-400">{{ model }} <span class="tabular-nums">({{ multiplier }}×)</span></dt>
          <dd class="tabular-nums">{{ formatQuotaTokens(tokenQuotaEquivalent(remaining, multiplier)) }}</dd>
        </div>
      </dl>
      <p class="text-xs text-gray-600 dark:text-gray-400">{{ t('tokenQuota.equivalentsHint') }}</p>
    </component>
    <p v-if="!subscription && !purchase" class="text-xs text-gray-600 dark:text-gray-400">{{ t(redemption ? 'tokenQuota.redeemHint' : 'tokenQuota.repurchaseHint') }}</p>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TokenQuotaConfig, UserSubscription } from '@/types'
import { formatQuotaTokens, tokenQuotaEquivalent } from '@/utils/tokenQuota'
const props = defineProps<{ config?: TokenQuotaConfig | null; subscription?: UserSubscription; redemption?: boolean; variant?: 'compact' | 'balance' | 'purchase' }>()
const { t } = useI18n()
const purchase = computed(() => props.variant === 'purchase' && !props.subscription && !props.redemption)
const showMeter = computed(() => (props.variant === 'compact' || props.variant === 'balance') && !!props.subscription)
const compact = computed(() => props.variant === 'compact')
const modelCount = computed(() => Object.keys(props.config?.model_multipliers ?? {}).length)
const used = computed(() => props.subscription?.token_quota_used ?? 0)
const displayedUsed = computed(() => {
  // 永久套餐不重置周期窗口，管理端展示该订阅累计的原始 Token，进度仍按基准额度计算。
  const amount = compact.value ? props.subscription?.monthly_usage_tokens : used.value
  return amount == null ? '—' : formatQuotaTokens(amount)
})
const total = computed(() => props.subscription ? props.subscription.token_quota_total ?? 0 : props.config?.total_tokens ?? 0)
const remaining = computed(() => props.subscription ? Math.max(props.subscription.token_quota_remaining ?? total.value - used.value, 0) : total.value)
const percent = computed(() => {
  if (total.value <= 0) return null
  const amount = compact.value ? used.value : remaining.value
  return Math.max(0, Math.min(100, amount / total.value * 100))
})
const meterLabel = computed(() => {
  const value = percent.value
  let label = '—'
  if (value !== null) {
    if (value > 0 && value < 0.01) label = '<0.01%'
    else if (value > 99.99 && value < 100) label = '>99.99%'
    else label = `${Number(value.toFixed(2))}%`
  }
  return t(compact.value ? 'tokenQuota.usedPercent' : 'tokenQuota.remainingPercent', { percent: label })
})
</script>
