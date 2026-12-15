<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { onClickOutside, useElementBounding, useEventListener, useWindowSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import FrameIcon from '@/components/studio/FrameIcon.vue'
import FrameOptions from '@/components/studio/FrameOptions.vue'
import { framing } from '@/components/studio/framing'

const props = defineProps<{
  modelValue: string
  dimensions: string
  label: string
  options: { value: string; label: string }[]
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const { t } = useI18n()
const trigger = ref<HTMLButtonElement>()
const panel = ref<HTMLElement>()
const open = ref(false)
const query = ref('')
const selected = computed(() => props.modelValue === '__custom' ? props.dimensions : props.modelValue)
const title = computed(() => props.options.find(o => o.value === selected.value)?.label ?? selected.value.replace('x', '×'))
const filtered = computed(() => {
  const term = query.value.trim().toLowerCase().replace('x', '×')
  return props.options.filter(o => o.label.toLowerCase().includes(term) || framing(o.value)?.ratio.includes(term))
})

const anchor = useElementBounding(trigger)
const { width, height } = useWindowSize()
const position = computed(() => {
  const above = anchor.top.value > height.value - anchor.bottom.value
  const space = above ? anchor.top.value : height.value - anchor.bottom.value
  return {
    left: `${Math.max(8, Math.min(anchor.left.value, width.value - 348))}px`,
    [above ? 'bottom' : 'top']: `${(above ? height.value - anchor.top.value : anchor.bottom.value) + 6}px`,
    maxHeight: `${Math.max(0, space - 14)}px`
  }
})

async function show() {
  query.value = ''
  anchor.update()
  open.value = true
  await nextTick()
  panel.value?.focus({ preventScroll: true })
}
function close() {
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}
function navigate(event: KeyboardEvent) {
  const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }
  if (!(event.key in offsets) || event.isComposing) return
  if (event.target instanceof HTMLInputElement && (event.target.type !== 'search' || event.key !== 'ArrowDown')) return
  const buttons = Array.from(panel.value?.querySelectorAll<HTMLButtonElement>('button[data-frame]') ?? [])
  if (!buttons.length) return
  event.preventDefault()
  const index = buttons.findIndex(button => button === event.target)
  const next = index < 0 ? 0 : Math.max(0, Math.min(buttons.length - 1, index + offsets[event.key]))
  buttons[next].focus()
}
async function choose(value: string) {
  emit('update:modelValue', value)
  query.value = ''
  await nextTick()
  if (value === '__custom') panel.value?.querySelector<HTMLInputElement>('input[type=number]')?.focus()
  else if (panel.value) panel.value.scrollTop = 0
}
// Handle Escape before the workspace's document capture listener, even after Tab leaves the panel.
useEventListener(window, 'keydown', event => {
  if (!open.value || event.key !== 'Escape' || event.isComposing) return
  event.preventDefault()
  event.stopPropagation()
  close()
}, { capture: true })
onClickOutside(panel, () => { open.value = false }, { ignore: [trigger] })
watch(() => props.options, () => { open.value = false })
</script>

<template>
  <button ref="trigger" type="button" class="frame-trigger" :disabled="!options.length" :title="title"
    :aria-label="label" aria-haspopup="dialog" :aria-expanded="open" @click="open ? close() : show()">
    <FrameIcon :value="selected" />
    <span class="min-w-0 flex-1 truncate text-left">{{ title }}</span>
    <Icon name="chevronDown" size="xs" class="shrink-0 text-gray-400" :class="{ 'rotate-180': open }" />
  </button>
  <Teleport to="body">
    <div v-if="open" ref="panel" role="dialog" tabindex="-1" :aria-label="label" class="frame-panel" :style="position"
      @keydown="navigate">
      <FrameOptions :model-value="modelValue" :dimensions="dimensions" :options="filtered" :frame-value="selected" :fallback-label="title" @update:model-value="choose">
        <slot v-if="modelValue === '__custom'" />
        <input v-if="options.length > 5" v-model="query" type="search" :aria-label="t('common.search')"
          :placeholder="t('common.searchPlaceholder')" class="input mb-2 !py-1.5" @keydown.enter.prevent="!$event.isComposing && filtered[0] && choose(filtered[0].value)" />
        <p v-if="!filtered.length" class="text-center text-sm">{{ t('common.noOptionsFound') }}</p>
      </FrameOptions>
    </div>
  </Teleport>
</template>

<style scoped>
.frame-trigger {
  @apply flex w-full items-center gap-1 rounded-xl border border-gray-200 bg-white px-1.5 py-2.5 text-[13px] leading-5 text-gray-900 disabled:opacity-60;
  @apply hover:border-gray-300 focus-visible:outline-primary-500 dark:border-dark-600 dark:bg-dark-800 dark:text-gray-100;
}
.frame-trigger[aria-expanded=true] { @apply border-primary-500; }
.frame-panel {
  @apply fixed outline-none z-[100000020] w-[min(340px,calc(100vw-16px))] overflow-y-auto overscroll-contain rounded-xl border border-gray-200 bg-white p-3 text-gray-900 shadow-lg;
  @apply dark:border-dark-700 dark:bg-dark-800 dark:text-gray-100;
}
</style>
