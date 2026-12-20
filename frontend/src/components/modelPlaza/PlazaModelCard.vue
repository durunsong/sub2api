<template>
  <article class="flex min-w-0 flex-col gap-3.5 rounded-[14px] border border-gray-200 bg-white px-[19px] pb-3.5 pt-[18px] text-xs text-gray-600 transition hover:border-teal-700/40 hover:shadow-md dark:border-dark-700 dark:bg-dark-800 dark:text-dark-300">
    <header class="flex items-center gap-2.5">
      <span class="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-xl" :style="{ color: accent, backgroundColor: `color-mix(in srgb, ${accent} 10%, transparent)` }">
        <PlatformIcon :platform="item.model.platform as GroupPlatform" size="lg" />
      </span>
      <div class="min-w-0 flex-1">
        <h2 class="break-words text-base font-semibold leading-snug tracking-tight text-gray-900 dark:text-white">{{ item.title }}</h2>
        <span>{{ platformLabel(item.model.platform) }}</span>
      </div>
      <span class="flex items-center gap-1 font-medium" :class="colors[item.kind]"><PlazaKindIcon :kind="item.kind" />{{ t(`modelPlaza.catalog.${item.kind}`) }}</span>
    </header>
    <div class="-mt-2 flex items-center gap-1">
      <button type="button" class="break-all text-left font-mono hover:underline" @click="$emit('open')">{{ item.model.name }}</button>
      <button type="button" class="shrink-0 rounded p-1 hover:bg-gray-100 dark:hover:bg-dark-600" :aria-label="t('modelPlaza.table.copyModelId', { model: item.model.name })" @click="copyToClipboard(item.model.name)"><Icon name="copy" size="xs" /></button>
    </div>
    <div class="flex flex-wrap gap-1.5">
      <span v-for="tag in tags" :key="tag" class="rounded-md bg-[#f2f5f7] px-2 py-0.5 dark:bg-dark-700">{{ tag }}</span>
    </div>
    <div class="mt-auto">
      <span :class="local && 'font-medium text-teal-700 dark:text-teal-300'">{{ t(local ? 'modelPlaza.table.paidPrice' : 'modelPlaza.catalog.only') }}</span> <span v-if="!mixed">/ {{ t(`modelPlaza.catalog.unit.${unit}`) }}</span>
      <dl v-if="rows.length" class="mt-2 grid auto-cols-fr grid-flow-col gap-1.5">
        <div v-for="row in rows" :key="row.label" class="min-w-0 break-words">
          <dt>{{ unit === 'token' ? t(`modelPlaza.catalog.metric.${row.label}`) : row.label || t('modelPlaza.catalog.standard') }}<span v-if="mixed"> / {{ t(`modelPlaza.catalog.unit.${billingUnit(item.model, row.label)}`) }}</span></dt>
          <dd class="mt-0.5 font-mono text-base leading-7" :class="local && 'font-semibold text-teal-700 dark:text-teal-300'">{{ quoteMoney(local ? row.local : row.official, format) }}</dd>
        </div>
      </dl>
      <div v-if="item.kind === 'image' && (item.model.official_pricing?.image_input_price != null || item.model.official_pricing?.image_output_price != null)" class="mt-2 border-t border-gray-100 pt-2 dark:border-dark-700">
        <span class="font-medium text-gray-500 dark:text-dark-400">{{ t('modelPlaza.catalog.imageTokenReference') }}</span>
        <dl class="mt-1 grid grid-cols-2 gap-1.5">
          <div v-if="item.model.official_pricing.image_input_price != null"><dt>{{ t('modelPlaza.catalog.imageInput') }}</dt><dd class="mt-0.5 font-mono text-sm">{{ quoteMoney(item.model.official_pricing.image_input_price * 1000000, format) }}</dd></div>
          <div v-if="item.model.official_pricing.image_output_price != null"><dt>{{ t('modelPlaza.catalog.imageOutput') }}</dt><dd class="mt-0.5 font-mono text-sm">{{ quoteMoney(item.model.official_pricing.image_output_price * 1000000, format) }}</dd></div>
        </dl>
      </div>
      <div v-if="local && officialRows.some(row => row.official != null)" class="mt-2 border-t border-gray-100 pt-2 dark:border-dark-700">
        <span class="font-medium text-gray-500 dark:text-dark-400">{{ t('modelPlaza.table.officialPrice') }}</span>
        <dl class="mt-1 grid auto-cols-fr grid-flow-col gap-1.5">
          <div v-for="row in officialRows" :key="row.label" class="min-w-0 break-words">
            <dt>{{ t(`modelPlaza.catalog.metric.${row.label}`) }}</dt>
            <dd class="mt-0.5 font-mono text-sm leading-6">{{ quoteMoney(row.official, format) }}</dd>
          </div>
        </dl>
      </div>
      <p v-else-if="!rows.length" class="mt-2 py-3">{{ t('modelPlaza.table.noOfficial') }}</p>
    </div>
    <footer class="flex items-center justify-between gap-2 border-t border-gray-100 pt-2.5 dark:border-dark-700">
      <div class="flex min-w-0 flex-wrap items-center gap-1.5 break-all">
        {{ item.group.name }}
        <span v-if="item.kind === 'text' && item.group.display_multiplier" :title="t('modelPlaza.table.rate')" class="rounded-md bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-800 dark:bg-teal-900 dark:text-teal-200">{{ formatPlazaRate(item.group.display_multiplier) }}×</span>
      </div>
      <button type="button" data-quote class="flex shrink-0 items-center gap-1 py-1 text-[13px] font-medium text-teal-700 hover:underline dark:text-teal-300" @click="$emit('open')">{{ t('modelPlaza.catalog.view') }}<Icon name="chevronRight" size="xs" /></button>
    </footer>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { useClipboard } from '@/composables/useClipboard'
import type { GroupPlatform } from '@/types'
import { platformAccentColor, platformLabel } from '@/utils/platformColors'
import { billingUnit, metrics, quoteMoney, type CatalogEntry, type QuoteFormat } from './catalog'
import { formatPlazaRate } from './prices'
import PlazaKindIcon from './PlazaKindIcon.vue'

const props = defineProps<{ item: CatalogEntry; format: QuoteFormat }>()
defineEmits<{ open: [] }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const colors = { text: 'text-teal-700 dark:text-teal-300', image: 'text-blue-700 dark:text-blue-300', video: 'text-amber-800 dark:text-amber-300' }
const accent = computed(() => platformAccentColor(props.item.model.platform))
const mixed = computed(() => !!props.item.model.request_tiers?.length)
const unit = computed(() => billingUnit(props.item.model))
const prices = computed(() => metrics(props.item.model))
const local = computed(() => prices.value.some(row => row.local != null))
const officialRows = computed(() => prices.value.filter(row => row.official != null))
const rows = computed(() => {
  const available = prices.value.filter(row => (local.value ? row.local : row.official) != null)
  return available.length && unit.value === 'token' ? prices.value : available.slice(0, 3)
})
const tags = computed(() => {
  const { model, group } = props.item
  const result = [t(mixed.value ? 'modelPlaza.catalog.mixed' : `modelPlaza.catalog.billing.${unit.value}`)]
  if (unit.value === 'token') {
    if ((model.pricing ?? model.official_pricing)?.intervals?.length) result.push(t('modelPlaza.catalog.tiers'))
    if (model.time_pricing) result.push(t('modelPlaza.catalog.timed'))
    if (prices.value[2]?.local != null || prices.value[2]?.official != null) result.push(t('modelPlaza.catalog.metric.cache_read_price'))
  } else if (prices.value.length > 1) result.push(t('modelPlaza.catalog.specs', { n: prices.value.length }))
  if (group.is_exclusive) result.push(t('modelPlaza.badges.exclusive'))
  if (group.subscription_type === 'subscription') result.push(t('modelPlaza.badges.subscription'))
  return result
})
</script>
