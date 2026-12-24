<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useAttrs, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ImageLoadingSkeleton from '@/components/common/ImageLoadingSkeleton.vue'

const props = defineProps<{ blob: Blob; alt: string; eager?: boolean }>()
const emit = defineEmits<{ load: [image: HTMLImageElement]; error: [] }>()
defineOptions({ inheritAttrs: false })
const attrs = useAttrs()
const { t } = useI18n()
const url = ref('')
const state = ref<'loading' | 'loaded' | 'failed'>('loading')
const image = ref<HTMLImageElement>()
const retryKey = ref(0)
const hasAspectClass = computed(() => /(?:^|\s)aspect-(?:square|video|\[)/.test(String(attrs.class ?? '')))

function release() {
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = ''
}
function createUrl() {
  state.value = 'loading'
  url.value = URL.createObjectURL(props.blob)
}
function loaded(event: Event) {
  if (event.currentTarget !== image.value) return
  state.value = 'loaded'
  emit('load', image.value)
}
function failed(event: Event) {
  if (event.currentTarget !== image.value) return
  state.value = 'failed'
  emit('error')
}
function retry() {
  release()
  retryKey.value += 1
  createUrl()
}
watch(() => props.blob, () => {
  release()
  retryKey.value += 1
  createUrl()
}, { immediate: true })
onBeforeUnmount(release)
</script>

<template>
  <span
    class="blob-image-frame"
    :class="attrs.class"
    :style="[attrs.style, state === 'loading' && !hasAspectClass ? { aspectRatio: '4 / 3', minHeight: '6rem' } : undefined]"
    :data-image-loading="state === 'loading'"
    :data-image-error="state === 'failed'"
    :aria-busy="state === 'loading'"
  >
    <ImageLoadingSkeleton v-if="state === 'loading'" data-image-skeleton class="absolute inset-0" />
    <img
      :key="retryKey"
      ref="image"
      v-bind="attrs"
      :src="url"
      :alt="alt"
      :loading="eager ? 'eager' : 'lazy'"
      decoding="async"
      draggable="false"
      class="relative z-0 block max-w-full"
      @load="loaded"
      @error="failed"
    />
    <button
      v-if="state === 'failed'"
      type="button"
      data-image-retry
      class="absolute bottom-2 right-2 z-10 rounded-md border border-gray-300 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-gray-800 shadow-sm hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500 dark:border-dark-600 dark:bg-dark-900/95 dark:text-gray-100"
      @click.stop="retry"
    >{{ t('common.retry') }}</button>
  </span>
</template>
