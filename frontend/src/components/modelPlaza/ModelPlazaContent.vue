<template>
  <div class="plaza space-y-4">
    <header class="intro flex flex-wrap items-center justify-between gap-3">
      <div v-if="!embedded" class="mr-auto">
        <h1 class="text-2xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-3xl">{{ t('modelPlaza.title') }}</h1>
        <p class="intro-description mt-1.5 text-sm text-gray-600 dark:text-dark-300">{{ t('modelPlaza.description') }}</p>
      </div>

    </header>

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
        v-model:search="searchQuery" :entries="entries" :dialog-open="false" @reset="reset" />
      <div class="text-xs leading-5 text-gray-600 dark:text-dark-300">
        <Icon name="infoCircle" size="xs" class="mr-1 inline-block" />{{ t('modelPlaza.catalog.directoryNote') }}
      </div>
      <div v-if="visible.length" class="catalog-grid">
        <PlazaModelCard v-for="item in visible" :key="`${item.group.id}:${item.model.platform}:${item.model.name}`" :item="item" />
      </div>
      <div
        v-else
        class="rounded-2xl border border-dashed border-gray-300 px-5 py-12 text-center text-sm text-gray-500 dark:border-dark-600 dark:text-dark-400"
      >
        {{ entries.length ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty') }}
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import PlazaFilterBar from './PlazaFilterBar.vue'
import PlazaKindIcon from './PlazaKindIcon.vue'
import PlazaModelCard from './PlazaModelCard.vue'
import { effectiveFilterRate, entry } from './catalog'
import type { ModelPlazaResponse } from '@/api/modelPlaza'
import { useAuthStore } from '@/stores/auth'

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

const kinds = ['all', 'text', 'image', 'video'] as const
const selectedType = ref<typeof kinds[number]>('all')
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

  // A rate selection combines entries from multiple groups; show each model ID once.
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

function reset() {
  selectedType.value = selectedPlatform.value = selectedRate.value = selectedGroupId.value = 'all'
  searchQuery.value = ''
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
}
@container (max-width: 355px) {
  .kinds svg { display: none; }
}
.catalog-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, max(324px, 31%)), 1fr));
  gap: 16px;
}
</style>
