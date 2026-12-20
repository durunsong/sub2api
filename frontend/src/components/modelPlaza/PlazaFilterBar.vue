<template>
  <div class="space-y-3">
    <!-- 一级:平台 -->
    <div role="group" :aria-label="t('modelPlaza.filters.platformLabel')" class="flex items-start gap-2">
      <span class="filter-label">
        {{ t('modelPlaza.filters.platformLabel') }}
      </span>
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <button
          v-for="p in ['all', ...platforms]"
          :key="`platform-${p}`"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 disabled:grayscale"
          :class="p === 'all' ? chipClass(platform === 'all') : platform === p ? 'chip-tinted-active' : 'chip-tinted'"
          :style="p === 'all' ? undefined : { '--chip-accent': platformAccentColor(p) }"
          :disabled="p !== 'all' && !enabledPlatforms.has(p)"
          :data-platform="p"
          :aria-pressed="platform === p"
          @click="platform = p"
        >
          <PlatformIcon v-if="p !== 'all'" :platform="p as GroupPlatform" size="xs" />
          {{ p === 'all' ? t('modelPlaza.filters.all') : platformLabel(p) }}
        </button>
      </div>
    </div>

    <!-- 二级:分组(按所属平台着色,当前组合下无结果的置灰) -->
    <div role="group" :aria-label="t('modelPlaza.filters.groupLabel')" class="flex items-start gap-2">
      <span class="filter-label">
        {{ t('modelPlaza.filters.groupLabel') }}
      </span>
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <button
          type="button"
          class="rounded-lg px-3 py-1.5 text-sm font-medium transition"
          :class="chipClass(groupId === 'all')"
          :aria-pressed="groupId === 'all'"
          @click="groupId = 'all'"
        >
          {{ t('modelPlaza.filters.all') }}
        </button>
        <button
          v-for="g in groups"
          :key="`group-${g.id}`"
          type="button"
          class="rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 disabled:grayscale"
          :class="groupId === g.id ? 'chip-tinted-active' : 'chip-tinted'"
          :style="{ '--chip-accent': platformAccentColor(g.platform) }"
          :disabled="!enabledGroups.has(g.id)"
          :aria-pressed="groupId === g.id"
          @click="groupId = g.id"
        >
          {{ g.name }}
        </button>
      </div>
    </div>

    <!-- 三级:倍率(当前组合下不存在的置灰) -->
    <div v-if="!hideRates && enabledRates.size" role="group" :aria-label="t('modelPlaza.filters.rateLabel')" class="flex items-start gap-2">
      <span class="filter-label">
        {{ t('modelPlaza.filters.rateLabel') }}
      </span>
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <button
          type="button"
          class="rounded-lg px-3 py-1.5 text-sm font-medium transition"
          :class="chipClass(rate === 'all')"
          :aria-pressed="rate === 'all'"
          @click="rate = 'all'"
        >
          {{ t('modelPlaza.filters.all') }}
        </button>
        <button
          v-for="r in rates"
          :key="`rate-${r}`"
          type="button"
          class="rounded-lg px-3 py-1.5 font-mono text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 disabled:grayscale"
          :class="chipClass(rate === r)"
          :disabled="!enabledRates.has(r)"
          :aria-pressed="rate === r"
          @click="rate = r"
        >
          {{ formatPlazaRate(r) }}×
        </button>
      </div>
    </div>

    <div class="flex items-center gap-2">
      <span class="filter-label !pt-0">{{ t('modelPlaza.filters.modelLabel') }}</span>
      <label class="relative flex min-w-0 flex-1 items-center sm:max-w-sm">
        <Icon name="search" size="sm" class="absolute left-3 text-gray-500" />
        <input ref="field" v-model="search" type="search" class="input w-full rounded-lg py-1.5 pl-9 pr-10 text-sm"
          :placeholder="t('modelPlaza.catalog.search')" :aria-label="t('modelPlaza.catalog.search')" aria-keyshortcuts="/" />
        <kbd class="pointer-events-none absolute right-3 rounded border px-1.5 text-xs text-gray-500 dark:border-dark-600 dark:text-dark-300" aria-hidden="true">/</kbd>
      </label>
      <button type="button" data-reset class="shrink-0 px-2 py-1.5 text-sm text-gray-600 hover:text-teal-700 dark:text-dark-300 dark:hover:text-teal-300" @click="$emit('reset')">{{ t('common.reset') }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import type { GroupPlatform } from '@/types'
import { platformAccentColor, platformLabel } from '@/utils/platformColors'
import Icon from '@/components/icons/Icon.vue'
import { formatPlazaRate } from './prices'
import { effectiveFilterRate, type CatalogEntry } from './catalog'

const props = defineProps<{ entries: CatalogEntry[]; dialogOpen: boolean; hideRates?: boolean }>()
defineEmits<{ reset: [] }>()
const platform = defineModel<string>('platform', { required: true })
const groupId = defineModel<number | 'all'>('groupId', { required: true })
const rate = defineModel<number | 'all'>('rate', { required: true })
const search = defineModel<string>('search', { required: true })
const { t } = useI18n()
const field = ref<HTMLInputElement>()
const platforms = computed(() => [...new Set(props.entries.map(e => e.model.platform))].sort())
const groups = computed(() => [...new Map(props.entries.map(e => [e.group.id, e.group])).values()])
const rates = computed(() => [...new Set(props.entries.filter(e => e.kind === 'text').map(e => effectiveFilterRate(e.group)).filter(r => r > 0))].sort((a, b) => a - b))
const matchPlatform = (e: CatalogEntry) => platform.value === 'all' || platform.value === e.model.platform
const matchGroup = (e: CatalogEntry) => groupId.value === 'all' || groupId.value === e.group.id
const matchRate = (e: CatalogEntry) => rate.value === 'all' || (e.kind === 'text' && rate.value === effectiveFilterRate(e.group))
const enabledPlatforms = computed(() => new Set(props.entries.filter(e => matchGroup(e) && matchRate(e)).map(e => e.model.platform)))
const enabledGroups = computed(() => new Set(props.entries.filter(e => matchPlatform(e) && matchRate(e)).map(e => e.group.id)))
const enabledRates = computed(() => new Set(props.entries.filter(e => e.kind === 'text' && matchPlatform(e) && matchGroup(e)).map(e => effectiveFilterRate(e.group))))

function focusSearch(event: KeyboardEvent) {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || props.dialogOpen) return
  if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input, textarea, select'))) return
  event.preventDefault()
  field.value?.focus()
}
onMounted(() => window.addEventListener('keydown', focusSearch))
onUnmounted(() => window.removeEventListener('keydown', focusSearch))

function chipClass(active: boolean): string {
  return active
    ? 'btn-primary shadow-sm'
    : 'bg-white text-gray-600 ring-1 ring-inset ring-gray-200 enabled:hover:bg-gray-50 enabled:hover:text-gray-900 enabled:hover:ring-gray-300 dark:bg-dark-800/60 dark:text-dark-300 dark:ring-dark-700 dark:enabled:hover:bg-dark-800 dark:enabled:hover:text-white'
}
</script>

<style scoped>
.filter-label {
  @apply w-12 shrink-0 pt-2 text-xs font-semibold text-gray-600 dark:text-dark-300;
}
[role="group"] button { max-width: 100%; overflow-wrap: anywhere; }

/* 平台/分组 chip 的配色统一从 --chip-accent(平台主色)派生,新增平台无需扩展样式。
   激活态与非激活态在模板上互斥挂载,避免选择器优先级互相覆盖。 */
.chip-tinted {
  color: var(--chip-accent);
  color: color-mix(in srgb, var(--chip-accent) 78%, black);
  background-color: color-mix(in srgb, var(--chip-accent) 9%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--chip-accent) 25%, transparent);
}

.chip-tinted:not(:disabled):hover {
  background-color: color-mix(in srgb, var(--chip-accent) 16%, transparent);
}

.dark .chip-tinted {
  color: color-mix(in srgb, var(--chip-accent) 72%, white);
  background-color: color-mix(in srgb, var(--chip-accent) 12%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--chip-accent) 30%, transparent);
}

.dark .chip-tinted:not(:disabled):hover {
  background-color: color-mix(in srgb, var(--chip-accent) 18%, transparent);
}

.chip-tinted-active {
  color: #fff;
  background-color: var(--chip-accent);
  background-color: color-mix(in srgb, var(--chip-accent) 85%, black);
  box-shadow: 0 1px 2px 0 color-mix(in srgb, var(--chip-accent) 35%, transparent);
}

.chip-tinted-active:not(:disabled):hover {
  background-color: color-mix(in srgb, var(--chip-accent) 75%, black);
}

.dark .chip-tinted-active {
  background-color: color-mix(in srgb, var(--chip-accent) 80%, transparent);
}

.dark .chip-tinted-active:not(:disabled):hover {
  background-color: var(--chip-accent);
}
</style>
