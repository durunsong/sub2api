<template>
  <div class="space-y-3 text-sm" data-test="token-quota-summary">
    <p class="font-medium text-gray-900 dark:text-gray-100">{{ t('tokenQuota.permanent') }}</p>
    <dl class="grid grid-cols-1 gap-2 sm:grid-cols-3">
      <div>
        <dt class="text-gray-600 dark:text-gray-400">{{ t(subscription ? 'tokenQuota.total' : redemption ? 'tokenQuota.perCode' : 'tokenQuota.packSize') }}</dt>
        <dd class="break-words font-semibold tabular-nums text-gray-900 dark:text-gray-100">{{ formatQuotaTokens(total) }}</dd>
      </div>
      <template v-if="subscription">
        <div><dt class="text-gray-600 dark:text-gray-400">{{ t('tokenQuota.used') }}</dt><dd class="break-words tabular-nums">{{ formatQuotaTokens(subscription.token_quota_used) }}</dd></div>
        <div><dt class="text-gray-600 dark:text-gray-400">{{ t('tokenQuota.remaining') }}</dt><dd class="break-words font-semibold tabular-nums">{{ formatQuotaTokens(remaining) }}</dd></div>
      </template>
    </dl>
    <p class="break-words text-xs text-gray-600 dark:text-gray-400">{{ t('tokenQuota.baseline', { model: config?.base_model ?? '—' }) }}</p>
    <dl v-if="config" class="space-y-1 border-t border-gray-200 pt-2 dark:border-dark-600">
      <div v-for="(multiplier, model) in config.model_multipliers" :key="model" class="flex flex-wrap justify-between gap-x-3 gap-y-1">
        <dt class="min-w-0 break-all text-gray-600 dark:text-gray-400">{{ model }} <span class="tabular-nums">({{ multiplier }}×)</span></dt>
        <dd class="tabular-nums">{{ formatQuotaTokens(tokenQuotaEquivalent(remaining, multiplier)) }}</dd>
      </div>
    </dl>
    <p class="text-xs text-gray-600 dark:text-gray-400">{{ t('tokenQuota.equivalentsHint') }}</p>
    <p v-if="!subscription" class="text-xs text-gray-600 dark:text-gray-400">{{ t(redemption ? 'tokenQuota.redeemHint' : 'tokenQuota.repurchaseHint') }}</p>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TokenQuotaConfig, UserSubscription } from '@/types'
import { formatQuotaTokens, tokenQuotaEquivalent } from '@/utils/tokenQuota'
const props = defineProps<{ config?: TokenQuotaConfig | null; subscription?: UserSubscription; redemption?: boolean }>()
const { t } = useI18n()
const total = computed(() => props.subscription ? props.subscription.token_quota_total ?? 0 : props.config?.total_tokens ?? 0)
const remaining = computed(() => props.subscription ? Math.max(props.subscription.token_quota_remaining ?? total.value - (props.subscription.token_quota_used ?? 0), 0) : total.value)
</script>
