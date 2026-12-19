<script setup lang="ts">
import { normalizeDisplayText } from '@/utils/platformColors'
import { computed, nextTick, onBeforeUnmount, ref, useId } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { GuideSearchResult } from '@/api/guides'

const props = defineProps<{
  guideApi: { search(q: string, signal?: AbortSignal): Promise<GuideSearchResult[]> }
}>()
const emit = defineEmits<{ select: [id: string, query: string] }>()
const { t } = useI18n()
const root = ref<HTMLElement>()
const input = ref<HTMLInputElement>()
const listId = `guide-search-${useId()}`
const query = ref('')
const rows = ref<GuideSearchResult[]>([])
const active = ref(-1)
const state = ref<'closed' | 'loading' | 'results' | 'empty' | 'error'>('closed')
const composing = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
let request: AbortController | undefined

function close() {
  clearTimeout(timer)
  timer = undefined
  request?.abort()
  request = undefined
  state.value = 'closed'
  rows.value = []
  active.value = -1
}
onBeforeUnmount(close)

function search(immediate = false) {
  close()
  const q = query.value.trim()
  if (!q || composing.value) return
  state.value = 'loading'
  const current = new AbortController()
  request = current
  async function load() {
    timer = undefined
    try {
      const found = await props.guideApi.search(q, current.signal)
      if (current.signal.aborted) return
      rows.value = found
      state.value = found.length ? 'results' : 'empty'
    } catch {
      if (!current.signal.aborted) state.value = 'error'
    } finally {
      if (request === current) request = undefined
    }
  }
  if (immediate) void load()
  else timer = setTimeout(load, 250)
}

function edit(event: Event) {
  const value = (event.target as HTMLInputElement).value
  if (composing.value || query.value === value) return
  query.value = value
  search()
}
function finishComposition(event: Event) {
  if (!composing.value) return
  composing.value = false
  query.value = (event.target as HTMLInputElement).value
  search()
}
function dismiss() {
  composing.value = false
  close()
}
function select(row: GuideSearchResult) {
  const q = query.value.trim()
  close()
  emit('select', row.id, q)
}
function submit() {
  if (composing.value) return
  const row = rows.value[Math.max(active.value, 0)]
  if (row) select(row)
  else if (!request || timer !== undefined) search(true)
}
function onKey(event: KeyboardEvent) {
  if (composing.value || event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape' && state.value !== 'closed') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (event.target !== input.value) return
  if (event.key === 'Enter') {
    event.preventDefault()
    submit()
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    const count = rows.value.length
    if (!count) {
      if (query.value.trim() && state.value === 'closed') {
        event.preventDefault()
        search(true)
      }
      return
    }
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    const start = active.value < 0 && step < 0 ? 0 : active.value
    active.value = (start + step + count) % count
    void nextTick(() => document.getElementById(`${listId}-${active.value}`)?.scrollIntoView?.({ block: 'nearest' }))
  }
}
useEventListener(document, 'keydown', event => {
  if (event.defaultPrevented || event.isComposing || composing.value || event.altKey || event.shiftKey) return
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    input.value?.focus()
  }
})
useEventListener('pointerdown', event => {
  if (!root.value?.contains(event.target as Node)) dismiss()
}, { capture: true })
function onFocusOut(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) dismiss()
}

// Escape metacharacters so the split only captures literal matches, preserving their casing.
const matcher = computed(() => new RegExp(`(${query.value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'iu'))
const statusText = computed(() => state.value === 'closed' ? '' : t(`guideSearch.${state.value}`))
</script>

<template>
  <div ref="root" class="relative w-full min-w-0" @focusout="onFocusOut" @keydown="onKey">
    <form role="search" :aria-label="t('guideSearch.label')" class="flex h-10 items-center gap-2 rounded-lg border border-gray-200 bg-white px-2.5 focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-100 dark:border-dark-600 dark:bg-dark-800 dark:focus-within:border-primary-400 dark:focus-within:ring-primary-900/40" @submit.prevent="submit">
      <span class="shrink-0 text-gray-500 dark:text-dark-300">
        <Icon name="search" size="sm" aria-hidden="true" />
      </span>
      <input ref="input" role="combobox" type="text" autocomplete="off" enterkeyhint="search" aria-autocomplete="list" aria-keyshortcuts="Control+K Meta+K"
        :aria-label="t('guideSearch.label')" :placeholder="t('guideSearch.placeholder')" :aria-expanded="state !== 'closed'"
        :aria-controls="state !== 'closed' ? listId : undefined" :aria-activedescendant="active >= 0 ? `${listId}-${active}` : undefined"
        class="min-w-0 flex-1 border-0 bg-transparent p-0 text-base text-gray-900 placeholder:text-gray-500 focus:outline-none focus:ring-0 dark:text-gray-100 dark:placeholder:text-gray-400 md:text-sm"
        @input="edit" @focus="query.trim() && state === 'closed' && search()"
        @compositionstart="composing = true; close()" @compositionend="finishComposition" />
      <button type="submit" :aria-label="t('guideSearch.submit')" :disabled="!query.trim() || composing" class="grid h-7 w-7 shrink-0 place-items-center rounded-md text-primary-700 hover:bg-primary-50 focus-visible:outline-primary-500 disabled:text-gray-300 dark:text-primary-300 dark:hover:bg-primary-950 dark:disabled:text-dark-500">
        <Icon name="arrowRight" size="sm" :stroke-width="2" aria-hidden="true" />
      </button>
    </form>
    <div v-show="state !== 'closed'" class="absolute left-0 top-full z-30 mt-2 w-[min(42rem,calc(100vw-3rem))] max-h-[min(65dvh,32rem)] lg:w-[min(42rem,calc(100vw-19rem))] overflow-y-auto overscroll-contain rounded-xl border border-gray-200 bg-white py-1 shadow-xl dark:border-gray-700 dark:bg-gray-900">
      <ul class="divide-y divide-gray-100 dark:divide-gray-800" :id="listId" role="listbox" :aria-label="t('guideSearch.results')" :aria-busy="state === 'loading'">
        <li v-for="(row, index) in rows" :id="`${listId}-${index}`" :key="row.id" role="option" :aria-selected="active === index"
          class="cursor-pointer space-y-1 px-4 py-3 text-gray-900 [overflow-wrap:anywhere] hover:bg-gray-50 aria-selected:bg-primary-50 dark:text-gray-100 dark:hover:bg-gray-800 dark:aria-selected:bg-primary-950 sm:px-5"
          @mousedown.prevent @click="select(row)">
          <div class="flex items-baseline justify-between gap-3"><span class="text-base font-semibold">
            <template v-for="(part, i) in normalizeDisplayText(row.title).split(matcher)" :key="i"><mark v-if="i % 2">{{ part }}</mark><template v-else>{{ part }}</template></template>
          </span><span v-if="row.category" class="shrink-0 text-xs text-gray-500 dark:text-gray-400">{{ row.category }}</span></div>
          <p v-if="row.snippet" class="line-clamp-2 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
            <template v-for="(part, i) in normalizeDisplayText(row.snippet).split(matcher)" :key="i"><mark v-if="i % 2">{{ part }}</mark><template v-else>{{ part }}</template></template>
          </p>
        </li>
      </ul>
      <p role="status" aria-atomic="true" :class="state === 'results' || state === 'closed' ? 'sr-only' : 'px-4 py-3 text-sm text-gray-600 dark:text-gray-300'">{{ statusText }}</p>
      <button v-if="state === 'error'" type="button" class="mx-4 my-2 rounded text-sm font-semibold text-primary-700 underline dark:text-primary-300" @click="input?.focus(); search(true)">{{ t('guideSearch.retry') }}</button>
    </div>
  </div>
</template>

<style scoped>
mark {
  @apply rounded-sm bg-primary-100 text-primary-800 dark:bg-primary-900 dark:text-primary-100;
}
</style>
