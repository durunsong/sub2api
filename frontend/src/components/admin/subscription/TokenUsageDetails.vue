<template>
  <button
    ref="trigger" type="button" :aria-label="t('tokenQuota.usageDetails')" aria-haspopup="dialog"
    :aria-expanded="visible" :aria-controls="visible ? panelId : undefined"
    class="ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full align-middle text-teal-600 hover:bg-teal-50 focus-visible:ring-2 focus-visible:ring-teal-500 aria-expanded:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-900 dark:aria-expanded:bg-teal-900"
    @mouseenter="hovered = pinnedId === null"
    @mouseleave="leave($event, panel)"
    @click.stop="toggle"
  >
    <Icon name="exclamationCircle" size="sm" :stroke-width="2" aria-hidden="true" />
  </button>
  <Teleport to="body">
    <div
      v-if="visible" :id="panelId" ref="panel" role="dialog" :aria-label="t('tokenQuota.usageDetails')"
      class="fixed z-[99999] w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-gray-200 bg-white text-left text-[13px] text-gray-900 shadow-xl before:absolute before:inset-x-0 before:h-[9px] dark:border-dark-600 dark:bg-dark-800 dark:text-gray-100"
      :class="below ? 'before:bottom-full' : 'before:top-full'" :style="position"
      @mouseleave="leave($event, trigger)"
    >
      <div class="absolute h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-gray-200 bg-inherit dark:border-dark-600"
        :class="below ? '-top-1.5 border-l border-t' : '-bottom-1.5 border-b border-r'" :style="{ left: arrowLeft }" />
      <div class="max-h-[calc(100dvh-1.5rem)] overflow-auto px-4 py-3">
        <div class="flex items-center justify-between">
          <strong class="text-sm font-semibold">{{ t('tokenQuota.usageDetails') }}</strong>
          <button type="button" :aria-label="t('common.close')" class="-mr-1 rounded p-1 text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-dark-700" @click="dismiss">
            <Icon name="x" size="sm" aria-hidden="true" />
          </button>
        </div>
        <dl class="my-3 grid grid-cols-[1fr_auto] gap-x-2 gap-y-2 tabular-nums [&>dd]:text-right [&>dd]:font-medium [&>dt]:text-gray-600 dark:[&>dt]:text-gray-400">
          <dt>{{ t('tokenQuota.rawTokens') }}</dt><dd>{{ raw }}</dd>
          <dt>{{ t('tokenQuota.weightedUsed') }}</dt><dd>{{ formatAmount(used) }}</dd>
          <dt>{{ t('tokenQuota.baselineTotal') }}</dt><dd>{{ formatAmount(total) }}</dd>
          <dt>{{ t('tokenQuota.baselineRemaining') }}</dt><dd class="text-teal-700 dark:text-teal-300">{{ formatAmount(remaining) }}</dd>
        </dl>
        <div class="flex justify-between gap-2 border-t border-gray-200 pt-2.5 text-xs text-gray-600 dark:border-dark-600 dark:text-gray-400">
          {{ t('tokenQuota.afterWeighting') }}<strong class="font-semibold text-teal-700 dark:text-teal-300">{{ meterLabel }}</strong>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { getTooltipPosition } from '@/utils/floatingPanel'

const props = defineProps<{
  subscriptionId: number
  raw: string
  used: number
  total: number
  remaining: number
  meterLabel: string
}>()
const { t } = useI18n()
const pinnedId = defineModel<number | null>({ required: true })
const hovered = ref(false)
const visible = computed(() => pinnedId.value === props.subscriptionId || (pinnedId.value === null && hovered.value))
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const panel = useTemplateRef<HTMLElement>('panel')
const panelId = useId()
const position = ref({ top: '0px', left: '0px' })
const arrowLeft = ref('50%')
const below = ref(false)
const formatAmount = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: value > 0 && value < 0.01 ? 8 : 2 })

function leave(event: MouseEvent, other: HTMLElement | null) {
  if (event.relatedTarget instanceof Node && other?.contains(event.relatedTarget)) return
  hovered.value = false
}

function close() {
  hovered.value = false
  if (pinnedId.value === props.subscriptionId) pinnedId.value = null
}

function toggle(event: MouseEvent) {
  if (pinnedId.value === props.subscriptionId) return close()
  hovered.value = false
  pinnedId.value = props.subscriptionId
  if (event.detail === 0) nextTick(() => panel.value?.querySelector('button')?.focus({ preventScroll: true }))
}

function dismiss() {
  close()
  trigger.value?.focus({ preventScroll: true })
}

function onOutsideClick(event: MouseEvent) {
  const target = event.target
  if (target instanceof Node && !trigger.value?.contains(target) && !panel.value?.contains(target)) close()
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (panel.value?.contains(document.activeElement)) dismiss()
  else close()
}

function reposition() {
  if (!trigger.value || !panel.value) return
  const rect = trigger.value.getBoundingClientRect()
  const width = document.documentElement.clientWidth || window.innerWidth
  if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > width) return close()
  const { left, top } = getTooltipPosition(rect, panel.value.getBoundingClientRect(), width, window.innerHeight)
  position.value = { top: `${top}px`, left: `${left}px` }
  arrowLeft.value = `${rect.left + rect.width / 2 - left}px`
  below.value = top >= rect.bottom
}

watch(visible, (open, _, cleanup) => {
  if (!open) return
  reposition()
  document.addEventListener('click', onOutsideClick, true)
  document.addEventListener('keydown', onKeydown)
  window.addEventListener('scroll', reposition, true)
  window.addEventListener('resize', reposition)
  cleanup(() => {
    document.removeEventListener('click', onOutsideClick, true)
    document.removeEventListener('keydown', onKeydown)
    window.removeEventListener('scroll', reposition, true)
    window.removeEventListener('resize', reposition)
  })
}, { flush: 'post' })
onBeforeUnmount(close)
</script>
