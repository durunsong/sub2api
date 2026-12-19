<template>
  <nav :aria-label="t('guideManager.library')" class="card h-fit overflow-hidden">
    <div class="flex items-center justify-between border-b border-gray-200 px-4 py-3 dark:border-dark-700">
      <h2 class="font-semibold">{{ t('guideManager.library') }}</h2>
      <span class="text-sm tabular-nums text-gray-500 dark:text-gray-400">{{ guides.length }}</span>
    </div>
    <div class="max-h-64 space-y-4 overflow-y-auto p-3 lg:max-h-[68vh]">
      <p v-if="!guides.length" class="p-2 text-sm text-gray-500 dark:text-gray-400">{{ t('guideManager.empty') }}</p>
      <section v-for="[category, rows] in groups" :key="category">
        <h3 class="mb-1 break-words px-2 text-sm font-semibold text-gray-600 dark:text-gray-300">{{ category || t('guideManager.uncategorized') }}</h3>
        <button v-for="guide in rows" :key="guide.id" type="button" :disabled="disabled"
          :aria-current="guide.id === selected ? 'true' : undefined"
          class="block w-full rounded-lg px-3 py-2 text-left hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-dark-700"
          :class="{ 'bg-primary-50 text-primary-800 dark:bg-primary-900/30 dark:text-primary-200': guide.id === selected }"
          @click="$emit('select', guide)">
          <span class="flex items-baseline justify-between gap-3">
            <span class="min-w-0 break-words font-medium">{{ normalizeDisplayText(guide.title) }}</span>
            <span class="text-xs tabular-nums text-gray-500 dark:text-gray-400" :aria-label="`${t('guideManager.order')} ${guide.sort_order}`">{{ guide.sort_order }}</span>
          </span>
          <span class="block text-xs text-gray-600 dark:text-gray-400">{{ t(`guideManager.${!guide.published ? 'draft' : guide.has_changes ? 'changed' : 'live'}`) }}</span>
        </button>
      </section>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { normalizeDisplayText } from '@/utils/platformColors'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GuideDraft } from '@/api/guides'
import { groupGuides } from '@/utils/guideOrder'

const props = defineProps<{ guides: GuideDraft[], selected?: string, disabled: boolean }>()
defineEmits<{ select: [guide: GuideDraft] }>()
const { t, locale } = useI18n()
const groups = computed(() => groupGuides(props.guides, locale.value))
</script>
