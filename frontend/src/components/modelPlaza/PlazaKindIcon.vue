<template>
  <svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path v-if="kind === 'image'" d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 17l5-5 4 4 4-5 5 6M9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z" />
    <path v-else-if="kind === 'video'" d="M4 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM16 10l6-4v12l-6-4" />
    <path v-else-if="kind === 'text'" d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16" />
    <path v-else d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />
  </svg>
</template>

<script setup lang="ts">
import type { PlazaType } from '@/api/modelPlaza'
defineProps<{ kind: PlazaType | 'all' }>()
</script>
