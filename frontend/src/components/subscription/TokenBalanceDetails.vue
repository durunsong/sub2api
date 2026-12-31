<template>
  <div class="space-y-4 tabular-nums">
    <div class="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-400">
      <span class="break-all">{{ t('tokenQuota.baseline', { model: config?.base_model ?? '—' }) }}</span>
      <span>{{ t('tokenQuota.baselineTotal') }} <strong class="font-medium text-gray-900 dark:text-gray-100">{{ formatQuotaTokens(subscription.token_quota_total) }}</strong></span>
    </div>
    <dl class="grid grid-cols-2 divide-x divide-gray-200 rounded-xl bg-gray-50 py-3 text-[13px] text-gray-600 dark:divide-dark-600 dark:bg-dark-700 dark:text-gray-300">
      <div v-for="item in totals" :key="item.label" class="min-w-0 px-3">
        <dt>{{ item.label }}</dt>
        <dd class="mt-1 break-all text-lg font-semibold tracking-tight text-gray-900 dark:text-gray-100">{{ item.value }}</dd>
      </div>
    </dl>
    <details v-for="section in sections" :key="section.key" open class="group border-t border-gray-200 pt-3 text-[13px] dark:border-dark-600">
      <summary class="flex cursor-pointer list-none items-center justify-between gap-2 rounded font-semibold text-gray-900 focus-visible:outline-primary-500 dark:text-gray-100 [&::-webkit-details-marker]:hidden">
        {{ section.title }}
        <Icon name="chevronDown" size="sm" aria-hidden="true" class="shrink-0 text-gray-500 group-open:rotate-180 dark:text-gray-400" />
      </summary>
      <dl v-if="section.rows.length" class="mt-3 space-y-2">
        <div v-for="row in section.rows" :key="row.model" class="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <dt class="min-w-0 break-all text-gray-600 dark:text-gray-400">
            {{ row.model || t('tokenQuota.unallocated') }}
            <span v-if="row.multiplier" class="ml-1 inline-block rounded-md px-1.5 py-0.5 text-xs font-medium"
              :class="row.multiplier > 1 ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-gray-100 dark:bg-dark-700'">{{ row.multiplier }}×</span>
          </dt>
          <dd class="ml-auto whitespace-nowrap font-medium text-gray-900 dark:text-gray-100">
            {{ formatQuotaTokens(row.amount) }}<span v-if="row.share" class="ml-2 inline-block min-w-10 text-right text-xs font-normal text-gray-600 dark:text-gray-400">{{ row.share }}</span>
          </dd>
        </div>
      </dl>
      <p class="mt-2 text-xs leading-relaxed text-gray-600 dark:text-gray-400">{{ section.hint }}</p>
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { TokenQuotaConfig, UserSubscription } from '@/types'
import { formatQuotaPercent, formatQuotaTokens, tokenQuotaEquivalent } from '@/utils/tokenQuota'

const props = defineProps<{ subscription: UserSubscription; config?: TokenQuotaConfig | null; remaining: number }>()
const { t } = useI18n()
const totals = computed(() => {
  const { monthly_usage_tokens: raw, token_quota_used: used } = props.subscription
  return [
    { label: t('tokenQuota.actualUsed'), value: raw == null ? '—' : formatQuotaTokens(raw) },
    { label: t('tokenQuota.baselineDebited'), value: formatQuotaTokens(used) },
  ]
})

interface ModelRow {
  model: string
  multiplier?: number
  amount: number
  share?: string
}

const sections = computed(() => {
  const multipliers = new Map(Object.entries(props.config?.model_multipliers ?? {}))
  const available: ModelRow[] = Array.from(multipliers, ([model, multiplier]) => ({
    model, multiplier, amount: tokenQuotaEquivalent(props.remaining, multiplier),
  }))
  const { monthly_usage_tokens: raw, token_usage_by_model: usage } = props.subscription
  const actual: ModelRow[] = []
  let hint = t(raw === 0 ? 'tokenQuota.noUsage' : 'tokenQuota.usageUnavailable')
  if (raw && usage) {
    const entries = Object.entries(usage)
    const missing = raw - entries.reduce((sum, [, amount]) => sum + amount, 0)
    // 日志可能已清理或与累计计数不同步，不能用现行倍率反推历史消耗。
    if (entries.length && missing >= 0) {
      if (missing > 0) entries.push(['', missing])
      for (const [model, amount] of entries) {
        actual.push({ model, amount, multiplier: multipliers.get(model), share: formatQuotaPercent(amount / raw * 100) })
      }
      hint = t(missing > 0 ? 'tokenQuota.incompleteUsage' : 'tokenQuota.actualHint')
    }
  }
  return [
    { key: 'available', title: t('tokenQuota.availableByModel'), rows: available, hint: t('tokenQuota.equivalentsHint') },
    { key: 'actual', title: t('tokenQuota.actualDetails'), rows: actual, hint },
  ].filter(section => section.key === 'actual' || section.rows.length)
})
</script>
