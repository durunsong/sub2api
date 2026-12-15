<script setup lang="ts">
import { computed } from 'vue'
import FrameIcon from './FrameIcon.vue'
import { fitFrame, framing } from './framing'

const props = defineProps<{
  modelValue: string
  options: { value: string; label: string }[]
  dimensions: string
  disabled?: boolean
  frameValue?: string
  fallbackLabel?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const current = computed(() => framing(props.frameValue ?? props.modelValue))
</script>

<template>
  <div class="framing-scene" aria-hidden="true">
    <div v-if="current" class="framing-window" :style="fitFrame(current.aspect, 16 / 9, 86)" />
  </div>
  <div class="my-2.5 flex items-center justify-between gap-2 text-sm" aria-live="polite">
    <strong class="font-semibold">{{ current?.ratio || fallbackLabel || options.find(o => o.value === modelValue)?.label }}</strong>
    <span v-if="current" class="text-xs text-gray-600 dark:text-dark-300">{{ dimensions.replace('x', '×') }}</span>
  </div>
  <slot />
  <div class="grid grid-cols-2 gap-2">
    <button v-for="option in options" :key="option.value" type="button" class="group frame-option"
      :data-frame="option.value" :disabled="disabled" :aria-pressed="modelValue === option.value"
      @click="emit('update:modelValue', option.value)">
      <FrameIcon :value="option.value" />
      {{ option.label }}
    </button>
  </div>
</template>

<style scoped>
.framing-scene {
  @apply grid aspect-video place-items-center overflow-hidden rounded-lg;
  background: center / cover url('./landscape.svg');
}
.framing-window {
  @apply relative motion-safe:transition-[width,height] motion-safe:duration-200 motion-safe:ease-out;
  box-shadow: 0 0 0 400px rgb(19 35 44 / 52%), inset 0 0 0 1.5px white;
}
.framing-window::before, .framing-window::after {
  content: '';
  position: absolute;
  inset: 33.333% 0;
  border-block: 1px solid rgb(255 255 255 / 48%);
}
.framing-window::after { inset: 0 33.333%; border: none; border-inline: 1px solid rgb(255 255 255 / 48%); }
.frame-option {
  @apply flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gray-200 px-1 text-[13px] text-gray-700;
  @apply enabled:hover:border-primary-500 focus-visible:outline-primary-500 disabled:opacity-50 dark:border-dark-600 dark:text-gray-200;
}
.frame-option[aria-pressed=true] {
  @apply border-primary-500 bg-primary-50 font-medium text-primary-700 dark:border-primary-400 dark:bg-primary-900/30 dark:text-primary-300;
}
</style>
