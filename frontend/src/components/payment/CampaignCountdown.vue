<template>
  <div v-if="seconds > 0" role="timer" aria-live="off" class="countdown">
    <span>{{ label }}</span>
    <strong>{{ display }}</strong>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { campaignRemaining, type CampaignView } from '@/api/rechargeCampaign'

const props = defineProps<{ view: CampaignView }>()
const label = computed(() => props.view.state === 'before'
  ? props.view.config?.start_label?.trim() || '距开始'
  : props.view.config?.end_label?.trim() || '距结束')
const seconds = ref(0)
const display = computed(() => {
  const s = seconds.value
  const days = Math.floor(s / 86400)
  const clock = [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
  return days ? `${days} 天 ${clock}` : clock
})

// Recompute from a monotonic deadline after throttled or delayed ticks.
watch(() => [props.view.server_now, props.view.state, props.view.config?.start, props.view.config?.end], (_, __, cleanup) => {
  const deadline = performance.now() + (campaignRemaining(props.view) ?? 0)
  let timer: ReturnType<typeof setTimeout>
  function tick() {
    const ms = Math.max(0, deadline - performance.now())
    seconds.value = Math.ceil(ms / 1000)
    if (ms > 0) timer = setTimeout(tick, Math.ceil(ms % 1000 || 1000))
  }
  tick()
  cleanup(() => clearTimeout(timer))
}, { immediate: true })
</script>

<style scoped>
.countdown { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 8px 14px; border: 1px solid #ffe2a652; border-radius: 10px; background: #240c122e; color: #ffe7b0; font-size: 13px; }
.countdown strong { white-space: nowrap; font-size: 19px; font-variant-numeric: tabular-nums; letter-spacing: .04em; }
@container (max-width: 480px) { .countdown { flex: 1 0 auto; max-width: 100%; justify-content: space-between; } }
</style>
