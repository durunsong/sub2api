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

    <div class="flex items-center gap-1">
      <button type="button" class="break-all text-left font-mono text-sm text-gray-900 hover:underline dark:text-white" @click="copyToClipboard(item.model.name)">{{ item.model.name }}</button>
      <button type="button" class="shrink-0 rounded p-1 hover:bg-gray-100 dark:hover:bg-dark-600" :aria-label="t('modelPlaza.table.copyModelId', { model: item.model.name })" @click="copyToClipboard(item.model.name)"><Icon name="copy" size="xs" /></button>
    </div>

    <div class="flex flex-wrap gap-1.5">
      <span v-for="tag in tags" :key="tag" class="rounded-md bg-[#f2f5f7] px-2 py-0.5 dark:bg-dark-700">{{ tag }}</span>
    </div>

    <p class="mt-auto rounded-lg bg-gray-50 px-3 py-2.5 text-sm text-gray-600 dark:bg-dark-700/60 dark:text-dark-200">
      {{ t('modelPlaza.catalog.directoryOnly') }}
    </p>

    <footer class="flex items-center justify-between gap-2 border-t border-gray-100 pt-2.5 dark:border-dark-700">
      <div class="flex min-w-0 flex-wrap items-center gap-1.5 break-all">
        {{ item.group.name }}
        <span v-if="item.kind === 'text' && item.group.display_multiplier" :title="t('modelPlaza.table.rate')" class="rounded-md bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-800 dark:bg-teal-900 dark:text-teal-200">{{ formatPlazaRate(item.group.display_multiplier) }}×</span>
      </div>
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
import { billingUnit, type CatalogEntry } from './catalog'
import { formatPlazaRate } from './prices'
import PlazaKindIcon from './PlazaKindIcon.vue'

const props = defineProps<{ item: CatalogEntry }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const colors = { text: 'text-teal-700 dark:text-teal-300', image: 'text-blue-700 dark:text-blue-300', video: 'text-amber-800 dark:text-amber-300' }
const accent = computed(() => platformAccentColor(props.item.model.platform))
const tags = computed(() => {
  const { model, group } = props.item
  const result = [t(`modelPlaza.catalog.billing.${billingUnit(model)}`)]
  if (group.is_exclusive) result.push(t('modelPlaza.badges.exclusive'))
  if (group.subscription_type === 'subscription') result.push(t('modelPlaza.badges.subscription'))
  return result
})
</script>
