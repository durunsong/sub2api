<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
const root = ref<HTMLElement>()
const hidden = ref(false)
const inView = ref(true)
let observer: IntersectionObserver | undefined
function syncVisibility() { hidden.value = document.hidden }
onMounted(() => {
  syncVisibility()
  document.addEventListener('visibilitychange', syncVisibility)
  if (typeof IntersectionObserver !== 'undefined' && root.value) {
    observer = new IntersectionObserver(([entry]) => { inView.value = entry?.isIntersecting ?? true })
    observer.observe(root.value)
  }
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', syncVisibility)
  observer?.disconnect()
})
</script>

<template>
  <span ref="root" aria-hidden="true" class="image-loading-skeleton" :data-motion="hidden || !inView ? 'paused' : 'running'" />
</template>

<style scoped>
.image-loading-skeleton {
  display: block;
  background: linear-gradient(105deg, rgb(229 231 235 / 72%) 30%, rgb(243 244 246 / 96%) 48%, rgb(229 231 235 / 72%) 66%);
  background-size: 220% 100%;
  animation: image-shimmer 1.35s ease-in-out infinite;
  animation-play-state: var(--image-skeleton-play-state, running);
}
.image-loading-skeleton[data-motion='paused'] { --image-skeleton-play-state: paused; }
.dark .image-loading-skeleton {
  background: linear-gradient(105deg, rgb(31 41 55 / 72%) 30%, rgb(55 65 81 / 90%) 48%, rgb(31 41 55 / 72%) 66%);
  background-size: 220% 100%;
}
@keyframes image-shimmer { to { background-position-x: -220%; } }
@media (prefers-reduced-motion: reduce) { .image-loading-skeleton { animation: none; } }
</style>
