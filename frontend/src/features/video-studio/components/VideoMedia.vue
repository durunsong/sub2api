<script setup lang="ts">
import { onBeforeUnmount, ref, useAttrs, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ImageLoadingSkeleton from '@/components/common/ImageLoadingSkeleton.vue'

const props = defineProps<{ blob: Blob; kind: 'image' | 'video'; alt?: string; controls?: boolean }>()
const emit = defineEmits<{ imageLoad: [image: HTMLImageElement]; imageError: [] }>()
defineOptions({ inheritAttrs: false })
const attrs = useAttrs()
const { t } = useI18n()
const src = ref('')
const image = ref<HTMLImageElement>()
const state = ref<'loading' | 'loaded' | 'failed'>('loading')
const retryKey = ref(0)
function release() {
  if (src.value) URL.revokeObjectURL(src.value)
  src.value = ''
}
function createUrl() {
  state.value = 'loading'
  src.value = URL.createObjectURL(props.blob)
}
function loaded(event: Event) {
  if (event.currentTarget !== image.value) return
  state.value = 'loaded'
  emit('imageLoad', image.value)
}
function failed(event: Event) {
  if (event.currentTarget !== image.value) return
  state.value = 'failed'
  emit('imageError')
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
  <span v-if="kind==='image'" class="media-image-frame" :class="attrs.class" :style="[attrs.style, state === 'loading' ? { aspectRatio: '4 / 3', minHeight: '4rem' } : undefined]" :data-media-image="state" :aria-busy="state === 'loading'">
    <ImageLoadingSkeleton v-if="state === 'loading'" data-media-image-skeleton class="absolute inset-0" />
    <img :key="retryKey" ref="image" v-bind="attrs" :src="src" :alt="alt || ''" class="relative z-0 block max-w-full" @load="loaded" @error="failed" />
    <button v-if="state==='failed'" type="button" data-media-image-error data-media-image-retry class="absolute inset-0 z-10 flex min-h-16 items-center justify-center bg-gray-50/95 px-3 text-sm text-gray-600 dark:bg-dark-900/95 dark:text-gray-300" @click.stop="retry">{{ t('common.retry') }}</button>
  </span>
  <video v-else v-bind="attrs" :src="src" :aria-label="alt" :controls="controls" playsinline preload="metadata" />
</template>
<style scoped>
.media-image-frame { position: relative; display: inline-flex; max-width: 100%; overflow: hidden; }
</style>
