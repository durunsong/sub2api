<template>
  <div class="plaza space-y-4">
    <header class="intro flex flex-wrap items-center justify-between gap-3">
      <div v-if="!embedded" class="mr-auto">
        <h1 class="text-2xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-3xl">{{ t('modelPlaza.title') }}</h1>
        <p class="intro-description mt-1.5 text-sm text-gray-600 dark:text-dark-300">{{ t('modelPlaza.description') }}</p>
      </div>
      <template v-if="exchangeRate > 0">
        <div class="credit-strip">
          <span v-if="credits > 0">
            <svg class="hidden h-5 w-5 sm:inline" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V6M21 12h-5a2 2 0 0 0 0 4h5" /></svg>
            {{ t('modelPlaza.catalog.deposit') }} <strong>¥1</strong> {{ t('modelPlaza.catalog.receive') }} <strong>${{ credits }}</strong> {{ t('modelPlaza.catalog.credits') }} <b>(1:{{ credits }})</b>
          </span>
          <span>{{ t('modelPlaza.catalog.fx') }} <strong>$1</strong> ≈ <strong>¥{{ formatPlazaRate(exchangeRate) }}</strong></span>
        </div>
        <div class="inline-flex rounded-lg bg-gray-100 p-1 text-xs text-gray-600 dark:bg-dark-700 dark:text-dark-200">
          <button v-for="unit in currencies" :key="unit" type="button" :data-currency="unit"
            class="rounded-md px-2.5 py-2 font-medium" :class="currency === unit && 'bg-white text-gray-900 shadow-sm dark:bg-dark-600 dark:text-white'"
            :aria-pressed="currency === unit" @click="currency = unit"
          >{{ t(unit === 'CNY' ? 'modelPlaza.cny' : 'modelPlaza.usd') }}</button>
        </div>
      </template>
    </header>

    <!-- 全局价格说明(管理员配置,Markdown) -->
    <div
      v-if="descriptionHtml"
      class="plaza-description rounded-2xl border border-gray-100 bg-white px-5 py-4 text-sm shadow-card dark:border-dark-700/50 dark:bg-dark-800/50"
      v-html="descriptionHtml"
    ></div>

    <!-- 未登录提示 -->
    <p
      v-if="!isAuthenticated"
      class="flex items-center gap-1.5 text-xs text-gray-500 dark:text-dark-300"
    >
      <Icon name="infoCircle" size="xs" class="h-3.5 w-3.5" />
      {{ t('modelPlaza.anonymousHint') }}
    </p>

    <!-- 加载/错误/空 -->
    <div v-if="loading" class="flex min-h-[240px] items-center justify-center">
      <div class="h-8 w-8 animate-spin rounded-full border-2 border-primary-600/25 border-t-primary-600 dark:border-primary-400/25 dark:border-t-primary-400"></div>
    </div>
    <div
      v-else-if="error"
      class="rounded-2xl border border-red-200 bg-red-50 px-5 py-8 text-center text-sm text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
    >
      {{ t('modelPlaza.loadFailed') }}
    </div>
    <template v-else>
      <div role="group" :aria-label="t('modelPlaza.catalog.type')" class="kinds flex gap-3 overflow-x-auto border-b border-gray-200 text-sm dark:border-dark-700 sm:gap-8">
        <button v-for="kind in kinds" :key="kind" :data-kind="kind" type="button"
          class="flex shrink-0 items-center gap-1 border-b-2 py-2 sm:gap-1.5 sm:py-3 font-medium"
          :class="selectedType === kind ? 'border-teal-700 text-teal-800 dark:border-teal-400 dark:text-teal-300' : 'border-transparent text-gray-600 hover:text-teal-700 dark:text-dark-300'"
          :aria-pressed="selectedType === kind" @click="selectedType = kind">
          <PlazaKindIcon :kind="kind" />{{ t(`modelPlaza.catalog.${kind}`) }}
          <span class="text-xs tabular-nums">{{ counts[kind] }}</span>
        </button>
      </div>
      <PlazaFilterBar v-model:platform="selectedPlatform" v-model:group-id="selectedGroupId" v-model:rate="selectedRate"
        v-model:search="searchQuery" :entries="entries" :hide-rates="mediaTab" :dialog-open="!!selected" @reset="reset" />
      <div class="text-xs leading-5 text-gray-600 dark:text-dark-300">
        <Icon name="infoCircle" size="xs" class="mr-1 inline-block" />{{ t('modelPlaza.catalog.note') }}
        <button class="ml-1 font-medium text-teal-700 dark:text-teal-300" type="button" :aria-expanded="explain" @click="explain = !explain">{{ t('modelPlaza.catalog.explain') }}</button>
        <p v-if="explain" class="mt-2">{{ t('modelPlaza.referenceNote') }}</p>
      </div>
      <div v-if="visible.length" class="catalog-grid">
        <PlazaModelCard v-for="item in visible" :key="`${item.group.id}:${item.model.platform}:${item.model.name}`" :item="item" :format="format" @open="selected = item" />
      </div>
      <div
        v-else
        class="rounded-2xl border border-dashed border-gray-300 px-5 py-12 text-center text-sm text-gray-500 dark:border-dark-600 dark:text-dark-400"
      >
        {{ entries.length ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty') }}
      </div>
      <PlazaQuoteDialog v-if="selected" :initial="selected" :options="alternatives" :format="format" @close="selected = null" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import Icon from '@/components/icons/Icon.vue'
import PlazaFilterBar from './PlazaFilterBar.vue'
import PlazaKindIcon from './PlazaKindIcon.vue'
import PlazaModelCard from './PlazaModelCard.vue'
import PlazaQuoteDialog from './PlazaQuoteDialog.vue'
import { effectiveFilterRate, entry, type CatalogEntry, type QuoteFormat } from './catalog'
import type { ModelPlazaResponse } from '@/api/modelPlaza'
import { useAuthStore } from '@/stores/auth'
import { formatPlazaRate } from './prices'

const props = defineProps<{
  response: ModelPlazaResponse | null
  loading: boolean
  error?: boolean
  /** 后台内嵌形态(AppLayout 内):隐藏页头。 */
  embedded?: boolean
}>()

const { t } = useI18n()
const authStore = useAuthStore()
const isAuthenticated = computed(() => authStore.isAuthenticated)

const selectedPlatform = ref<string>('all')
const selectedGroupId = ref<number | 'all'>('all')
const selectedRate = ref<number | 'all'>('all')
const searchQuery = ref('')
const currencies = ['CNY', 'USD'] as const
const currency = ref<typeof currencies[number]>('CNY')
const exchangeRate = computed(() => props.response?.exchange_rate ?? 0)

const credits = computed(() => props.response?.recharge_multiplier ?? 0)
const format = computed<QuoteFormat>(() => ({
  currency: exchangeRate.value > 0 ? currency.value : 'USD',
  exchangeRate: exchangeRate.value,
  precision: props.response?.precision
}))

const descriptionHtml = computed(() => {
  const md = props.response?.description?.trim()
  if (!md) return ''
  return DOMPurify.sanitize(marked.parse(md) as string)
})

const kinds = ['all', 'text', 'image', 'video'] as const
const selectedType = ref<typeof kinds[number]>('all')
const mediaTab = computed(() => selectedType.value === 'image' || selectedType.value === 'video')
watch(mediaTab, active => {
  if (active) selectedRate.value = 'all'
})
const selected = ref<CatalogEntry | null>(null)
const explain = ref(false)
const entries = computed(() => (props.response?.groups ?? []).flatMap(group => group.models.map(model => entry(group, model))))
const filtered = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const matches = entries.value.filter(({ group, model, title, kind }) =>
    (selectedPlatform.value === 'all' || selectedPlatform.value === model.platform) &&
    (selectedGroupId.value === 'all' || selectedGroupId.value === group.id) &&
    (selectedRate.value === 'all' || (kind === 'text' && selectedRate.value === effectiveFilterRate(group))) &&
    (!q || [model.name, title, group.name].some(value => value.toLowerCase().includes(q)))
  )
  if (selectedRate.value === 'all') return matches
  const seenModelIds = new Set<string>()
  return matches.filter(({ model }) => {
    const modelId = model.name.toLowerCase()
    if (seenModelIds.has(modelId)) return false
    seenModelIds.add(modelId)
    return true
  })
})
const counts = computed(() => {
  const result = { all: filtered.value.length, text: 0, image: 0, video: 0 }
  for (const item of filtered.value) result[item.kind]++
  return result
})
const visible = computed(() => filtered.value.filter(e => selectedType.value === 'all' || selectedType.value === e.kind))
const alternatives = computed(() => entries.value.filter(e => e.model.name === selected.value?.model.name && e.model.platform === selected.value?.model.platform))

function reset() {
  selectedType.value = selectedPlatform.value = selectedRate.value = selectedGroupId.value = 'all'
  searchQuery.value = ''
  selected.value = null
}
watch(() => props.response, reset)
</script>

<style scoped>
.plaza { container-type: inline-size; }
@container (max-width: 460px) {
  .intro-description { display: none; }
  .intro h1 { font-size: 20px; }
  .kinds { font-size: 13px; justify-content: space-between; gap: 8px; }
  .kinds svg { width: 14px; }
  .intro .credit-strip { font-size: 13px; padding: 6px 8px; }
  .intro .credit-strip strong { font-size: 16px; line-height: 1.5; }
}
@container (max-width: 355px) {
  .kinds svg { display: none; }
}
.credit-strip {
  @apply flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-xl border border-[#b8ded3] bg-[#e6f6ef] px-3 py-2 text-sm font-medium text-[#235d53] dark:border-teal-800 dark:bg-teal-950 dark:text-teal-200;
}
.credit-strip span { @apply inline-flex items-center gap-1 whitespace-nowrap; }
.credit-strip strong { @apply text-lg font-bold text-[#075e50] dark:text-teal-100; }
@media (min-width: 600px) {
  .credit-strip span + span { @apply border-l border-teal-700/30 pl-3; }
}
@container (max-width: 990px) {
  .credit-strip { order: 1; width: 100%; }
}
.catalog-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, max(324px, 31%)), 1fr));
  gap: 16px;
}
.plaza-description {
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.plaza-description :deep(h1),
.plaza-description :deep(h2),
.plaza-description :deep(h3) {
  @apply mb-2 mt-3 font-semibold text-gray-900 first:mt-0 dark:text-white;
}

.plaza-description :deep(p) {
  @apply mb-2 text-gray-700 last:mb-0 dark:text-dark-200;
}

.plaza-description :deep(a) {
  @apply text-primary-600 underline underline-offset-4 hover:text-primary-700 dark:text-primary-300;
}

.plaza-description :deep(ul) {
  @apply mb-2 list-disc pl-5;
}

.plaza-description :deep(ol) {
  @apply mb-2 list-decimal pl-5;
}

.plaza-description :deep(li) {
  @apply mb-0.5 text-gray-700 dark:text-dark-200;
}

.plaza-description :deep(code) {
  @apply rounded bg-gray-100 px-1.5 py-0.5 font-mono text-xs dark:bg-dark-800;
}

.plaza-description :deep(blockquote) {
  @apply my-2 border-l-4 border-gray-300 pl-3 text-gray-600 dark:border-dark-600 dark:text-dark-300;
}
</style>
