<script setup lang="ts">
import { ref, watch } from 'vue'
const props = defineProps<{ blob: Blob }>()
const url = ref('')
watch(
  () => props.blob,
  (b, _, cleanup) => {
    const src = URL.createObjectURL(b)
    url.value = src
    cleanup(() => URL.revokeObjectURL(src))
  },
  { immediate: true }
)
</script>
<template><audio :src="url" controls preload="metadata" /></template>
