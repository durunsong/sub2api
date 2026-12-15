<script setup lang="ts">
import { computed } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { fitFrame, framing } from './framing'

const props = defineProps<{ value: string }>()
const frame = computed(() => framing(props.value))
</script>

<template>
  <span class="grid h-4 w-4 shrink-0 place-items-center" aria-hidden="true">
    <span v-if="frame" class="group-aria-pressed:bg-current rounded-[2px] border border-current" :style="fitFrame(frame.aspect)" />
    <Icon v-else :name="value === '__custom' ? 'cog' : 'sparkles'" size="sm" />
  </span>
</template>
