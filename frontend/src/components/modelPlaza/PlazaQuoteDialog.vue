<template>
  <BaseDialog :show="true" :title="item.title" width="wide" :close-label="t('common.close')" @close="$emit('close')">
    <div class="space-y-5 text-sm text-gray-700 dark:text-dark-200">
      <div class="flex flex-wrap items-center gap-2">
        <span class="flex items-center gap-1 text-teal-700 dark:text-teal-300"><PlazaKindIcon :kind="item.kind" />{{ t(`modelPlaza.catalog.${item.kind}`) }}</span>
        <button type="button" class="flex min-w-0 items-center gap-1 break-all text-left font-mono text-xs" :aria-label="t('modelPlaza.table.copyModelId', { model: model.name })" @click="copyToClipboard(model.name)">{{ model.name }} <Icon name="copy" size="xs" /></button>
      </div>
      <div role="group" :aria-label="t('modelPlaza.filters.groupLabel')" class="flex flex-wrap items-center gap-2">
        <span class="text-xs font-semibold">{{ t('modelPlaza.filters.groupLabel') }}</span>
        <template v-if="options.length > 1">
          <button v-for="option in options" :key="option.group.id" type="button"
            class="max-w-full break-all rounded-lg px-3 py-1.5 text-sm font-medium transition"
            :class="groupId === option.group.id ? 'btn-primary shadow-sm' : 'ring-1 ring-inset ring-gray-200 hover:bg-gray-50 dark:ring-dark-600 dark:hover:bg-dark-700'"
            :aria-pressed="groupId === option.group.id" @click="groupId = option.group.id">
            {{ option.group.name }}
          </button>
        </template>
        <b v-else class="break-all">{{ item.group.name }}</b>
        <span v-if="item.kind === 'text' && item.group.display_multiplier" :title="t('modelPlaza.table.rate')" class="rounded-md bg-teal-50 px-2 py-1 text-xs text-teal-800 dark:bg-teal-900 dark:text-teal-200">{{ formatPlazaRate(item.group.display_multiplier) }}×</span>
      </div>
      <p v-if="item.group.description" class="break-words text-xs">{{ item.group.description }}</p>
      <template v-if="hasPrices">
        <section class="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-dark-600">
          <h3 class="flex items-center justify-between font-semibold">{{ t('modelPlaza.catalog.estimate') }}<small class="font-normal">{{ t(`modelPlaza.catalog.billing.${unit}`) }}</small></h3>
          <div class="grid gap-3 sm:grid-flow-col sm:auto-cols-fr">
            <label v-if="unit !== 'token'" class="grid min-w-0 gap-1.5">
              {{ t('modelPlaza.catalog.spec') }}
              <select v-model="usage.spec" class="w-full" :disabled="rows.length === 1">
                <option v-for="row in rows" :key="row.label" :value="row.label">{{ label(row.label) }}</option>
              </select>
            </label>
            <label v-for="field in fields" :key="field.key" class="grid min-w-0 gap-1.5">
              {{ t(`modelPlaza.catalog.${field.name}`) }}
              <small v-if="!validUsage(field.key, usage[field.key])" class="text-red-600 dark:text-red-300">1 – {{ usageLimits[field.key] }}</small>
              <input v-model.number="usage[field.key]" type="number" min="1" :max="usageLimits[field.key]" :aria-invalid="!validUsage(field.key, usage[field.key])" step="1" required class="w-full" />
            </label>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-teal-50 p-4 text-teal-900 dark:bg-teal-900/40 dark:text-teal-100" aria-live="polite">
            <span v-if="invalid">{{ t('modelPlaza.catalog.invalid') }}</span>
            <span v-else-if="total.local == null && total.official == null">{{ t('modelPlaza.catalog.missing') }}</span>
            <template v-else>
              <div v-if="hasLocal">{{ t('modelPlaza.catalog.localTotal') }}<strong class="block font-mono text-2xl">{{ quoteMoney(total.local, format) }}</strong></div>
              <div>{{ t('modelPlaza.catalog.officialTotal') }} <strong class="font-mono" :class="!hasLocal && 'block text-2xl'">{{ quoteMoney(total.official, format) }}</strong></div>
              <p class="w-full text-xs">{{ summary }} · {{ t('modelPlaza.catalog.rounding') }}</p>
            </template>
          </div>
        </section>
        <section>
          <h3 class="mb-2 font-semibold">{{ t('modelPlaza.catalog.details') }} <small v-if="tiered">{{ t('modelPlaza.catalog.first') }}</small> <small v-if="!mixed" class="font-normal">/ {{ t(`modelPlaza.catalog.unit.${unit}`) }}</small></h3>
          <table class="w-full table-fixed text-left text-xs sm:text-sm">
            <thead><tr>
              <th>{{ t(unit === 'token' ? 'modelPlaza.catalog.item' : 'modelPlaza.catalog.spec') }}</th>
              <th v-if="hasLocal">{{ t('modelPlaza.table.paidPrice') }}</th>
              <th>{{ t('modelPlaza.table.officialPrice') }}</th>
            </tr></thead>
            <tbody>
              <tr v-for="row in rows" :key="row.label">
                <td>{{ label(row.label) }}</td>
                <td v-if="hasLocal" class="font-mono font-semibold text-teal-700 dark:text-teal-300">{{ quoteMoney(row.local, format) }}</td>
                <td class="font-mono">{{ quoteMoney(row.official, format) }}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </template>
      <p v-else class="py-5 text-center">{{ t('modelPlaza.table.noOfficial') }}</p>
      <p v-if="unit === 'image' && (model.official_pricing?.image_input_price != null || model.official_pricing?.image_output_price != null)" class="rounded-lg bg-gray-50 p-3 text-xs dark:bg-dark-800">
        {{ t('modelPlaza.catalog.imageTokenReference') }}：
        <span v-if="model.official_pricing.image_input_price != null">{{ t('modelPlaza.catalog.imageInput') }} {{ quoteMoney(model.official_pricing.image_input_price * 1000000, format) }}</span>
        <span v-if="model.official_pricing.image_input_price != null && model.official_pricing.image_output_price != null"> · </span>
        <span v-if="model.official_pricing.image_output_price != null">{{ t('modelPlaza.catalog.imageOutput') }} {{ quoteMoney(model.official_pricing.image_output_price * 1000000, format) }}</span>
        <span> / {{ t('modelPlaza.catalog.imageTokensUnit') }}。{{ t('modelPlaza.catalog.imageTokenNote') }}</span>
      </p>
      <details v-if="unit === 'token' && (model.pricing || model.official_pricing)" :open="true">
        <summary class="mb-2 cursor-pointer text-teal-700 dark:text-teal-300">{{ t('modelPlaza.catalog.full') }}</summary>
        <PlazaGroupSection :group="detailGroup" v-bind="format" />
      </details>
      <p class="text-xs leading-5 text-gray-600 dark:text-dark-300">{{ t(hasLocal ? 'modelPlaza.catalog.disclaimer' : 'modelPlaza.catalog.officialNote') }}</p>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import PlazaGroupSection from './PlazaGroupSection.vue'
import PlazaKindIcon from './PlazaKindIcon.vue'
import { billingUnit, estimate, metrics, quoteMoney, usageLimits, validUsage, type CatalogEntry, type QuoteFormat, type Usage } from './catalog'
import { formatPlazaRate } from './prices'

const props = defineProps<{ initial: CatalogEntry; options: CatalogEntry[]; format: QuoteFormat }>()
defineEmits<{ close: [] }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const groupId = ref(props.initial.group.id)
const item = computed(() => props.options.find(e => e.group.id === groupId.value) ?? props.initial)
const model = computed(() => item.value.model)
// 广场 API 已按生效倍率折算为美元等值，旧明细表只需换币，不能再次乘倍率。
const detailGroup = computed(() => ({
  ...item.value.group,
  models: [model.value],
  display_multiplier: item.value.kind === 'text' ? item.value.group.display_multiplier : undefined,
  rate_multiplier: 1,
  user_rate_multiplier: undefined
}))
const usage = reactive<Usage>({ input: 10000, output: 2000, seconds: 5, count: billingUnit(model.value) === 'image' ? 4 : 1, spec: '' })
const mixed = computed(() => !!model.value.request_tiers?.length)
const unit = computed(() => billingUnit(model.value, usage.spec))
const tiered = computed(() => unit.value === 'token' && !!(model.value.pricing?.intervals?.length || model.value.official_pricing?.intervals?.length))
const rows = computed(() => metrics(model.value))
const hasLocal = computed(() => rows.value.some(row => row.local != null))
const hasPrices = computed(() => hasLocal.value || rows.value.some(row => row.official != null))
watch(rows, (prices, prev) => {
  if (prev && prices.some(row => row.label === usage.spec)) return
  const preferred = prices.find(row => row.label === '2K' || row.label === '720p')
  usage.spec = preferred?.label ?? prices[0]?.label ?? ''
}, { immediate: true })
const fields = computed(() => {
  if (unit.value === 'token') return [
    { key: 'input', name: 'input' },
    { key: 'output', name: 'output' }
  ] as const
  const count = { key: 'count' as const, name: unit.value === 'image' ? 'images' : unit.value === 'second' ? 'videos' : 'count' }
  return unit.value === 'second' ? [{ key: 'seconds' as const, name: 'seconds' }, count] : [count]
})
const invalid = computed(() => fields.value.some(({ key }) => !validUsage(key, usage[key])))
const total = computed(() => estimate(model.value, usage))
const summary = computed(() => {
  if (unit.value === 'token') return t('modelPlaza.catalog.tokenUsage', { input: usage.input, output: usage.output })
  const quantity = unit.value === 'second'
    ? t('modelPlaza.catalog.videoUsage', { seconds: usage.seconds, count: usage.count })
    : `${usage.count} ${t(`modelPlaza.catalog.unit.${unit.value}`)}`
  return [usage.spec, quantity].filter(Boolean).join(' · ')
})
function label(key: string) {
  if (mixed.value) return `${key} / ${t(`modelPlaza.catalog.unit.${billingUnit(model.value, key)}`)}`
  return unit.value === 'token' ? t(`modelPlaza.catalog.metric.${key}`) : key || t('modelPlaza.catalog.standard')
}
</script>

<style scoped>
input, select { @apply min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-teal-600 dark:border-dark-600 dark:bg-dark-800; }
th, td { @apply break-words border-b border-gray-100 px-1 py-2 dark:border-dark-700; }
th { @apply font-medium text-gray-600 dark:text-dark-300; }
</style>
