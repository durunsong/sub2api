<script setup lang="ts">
import { ref } from 'vue'
defineProps<{ accept: string }>()
const emit = defineEmits<{ pick: [file: File] }>()
const input = ref<HTMLInputElement>()
function pick() {
  const file = input.value?.files?.[0]
  if (file) emit('pick', file)
  if (input.value) input.value.value = ''
}
</script>
<template>
  <button type="button" @click="input?.click()"><slot /></button>
  <input ref="input" type="file" hidden :accept="accept" @change="pick" />
</template>
