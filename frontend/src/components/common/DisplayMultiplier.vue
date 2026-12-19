<template>
  <span
    v-if="value != null && value > 0"
    class="inline-flex shrink-0 items-center whitespace-nowrap rounded bg-primary-50 px-1.5 py-0.5 text-xs font-medium tabular-nums text-primary-700 dark:bg-primary-900/30 dark:text-primary-300"
    :title="t('payment.planCard.rate')"
  >{{ label ?? value }}x</span>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ value?: number; label?: string }>()
const { t } = useI18n()
</script>
