<template>
  <section v-if="config && tiers.length" class="festival" :class="{ jade: config.theme === 'jade' }" :aria-label="config.name">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="min-w-0 flex-1 basis-60">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-amber-100">
          <strong class="tracking-wider">{{ config.name }}</strong>
          <span>{{ campaignStates[view.state] }} · {{ before ? '开始' : '截止' }} {{ campaignDate(before ? config.start : config.end) }} 北京时间</span>
        </div>
        <h2 class="my-2 text-xl font-bold leading-snug sm:text-2xl">{{ headline }}</h2>
        <p class="text-sm text-amber-50">{{ summary }}</p>
        <p v-if="active && !next" class="mt-1 text-xs text-amber-100">累计充值 ¥{{ view.principal_fen / 100 }} · 已抵扣 ${{ view.used }}</p>
        <p v-if="active && !names && !preview" class="mt-1 text-xs text-amber-100">当前账号暂无可抵扣的分组，充值不会开通分组权限。</p>
      </div>
      <CampaignCountdown v-if="!config.hide_countdown && (before || active)" :view="view" />
      <button v-if="active && next && !unfunded(next) && !checkout" type="button" class="go" :disabled="preview" @click="select(next)">{{ config.action }} →</button>
    </div>
    <div v-if="checkout || expanded" class="tier-grid mt-4 grid grid-cols-2 gap-2">
      <button v-for="t in tiers" :key="t.amount" type="button" class="tier" :data-tier="t.amount"
        :class="{ next: t === next, picked: amount && gap(t) === amount }"
        :aria-pressed="!!amount && gap(t) === amount" :disabled="preview || blocked || !active || !gap(t) || unfunded(t)" @click="select(t)">
        <span class="text-xs">累计 ¥{{ t.amount }} {{ t.amount === config.focus ? '★' : '' }}</span>
        <strong class="block text-lg">送 ${{ tierCredit(t, config, view) }}</strong>
        <span class="text-xs">{{ unfunded(t) ? '预算不足' : !gap(t) ? '✓ 已达标' : active ? `还差 ¥${gap(t)}` : '累计档位' }}</span>
      </button>
    </div>
    <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
      <button type="button" class="py-1 underline underline-offset-4" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? '收起说明 ↑' : `${config.details_text} ↓` }}</button>
      <slot />
    </div>
    <div v-if="expanded" class="mt-3 space-y-1 border-t border-white/25 pt-3 text-sm leading-relaxed text-amber-50">
      <p>{{ config.intro }}</p>
      <p>可用分组：{{ names || '暂无可用分组' }}。每笔最多抵扣 {{ config.percent }}%，到账后 {{ config.days }} 天有效。</p>
      <p>同一活动按最高达标档补差，不逐档相加。仅人民币在线充值，日常赠送另算，手续费不累计。预算有限，以支付成功时的活动资格和最终入账为准。</p>
      <p>{{ config.note }}</p>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import CampaignCountdown from './CampaignCountdown.vue'
import { campaignDate, campaignStates, tierCredit, type CampaignTier, type CampaignView } from '@/api/rechargeCampaign'
const props = defineProps<{ view: CampaignView; checkout?: boolean; amount?: number; preview?: boolean; blocked?: boolean }>()
const emit = defineEmits<{ select: [number] }>()
const config = computed(() => props.view.config)
const expanded = ref(!!config.value?.expanded)
const tiers = computed(() => config.value?.tiers ?? [])
const names = computed(() => config.value?.groups.map(id => props.view.group_names?.[id]).filter(Boolean).join('、'))
const active = computed(() => props.view.state === 'active')
const before = computed(() => props.view.state === 'before')
const gap = (t: CampaignTier) => Math.max(0, t.amount * 100 - props.view.principal_fen) / 100
const unfunded = (tier: CampaignTier) => props.view.unfunded?.includes(tier.amount)
const next = computed(() => tiers.value.find(t => gap(t) > 0))
function select(t: CampaignTier) {
  if (active.value && gap(t) > 0 && !unfunded(t) && !props.blocked && !props.preview) emit('select', gap(t))
}
function fill(template: string) {
  const c = config.value!
  const target = tiers.value.find(t => t.amount === c.focus) ?? tiers.value[0]
  const values: Record<string, string> = {
    门槛: `¥${target.amount}`, 赠额: `$${tierCredit(target, c, props.view)}`, 上限: `$${tierCredit(tiers.value[tiers.value.length - 1], c, props.view)}`,
    已充: `¥${props.view.principal_fen / 100}`, 已赠: `$${props.view.granted}`, 还差: `¥${next.value ? gap(next.value) : 0}`,
    再得: `$${next.value ? Math.max(0, Math.round((tierCredit(next.value, c, props.view) - props.view.granted) * 100) / 100) : 0}`,
  }
  return (template || '').replace(/\{([^{}]+)\}/g, (original, key) => Object.prototype.hasOwnProperty.call(values, key) ? values[key] : original)
}
const headline = computed(() => active.value || before.value ? fill(config.value!.title) : `${config.value!.name} · ${campaignStates[props.view.state]}`)
const summary = computed(() => {
  if (props.view.state === 'syncing') return '正在核对最新进度，请稍候…'
  if (before.value) return fill(config.value!.before_text)
  if (!active.value) return fill(config.value!.closed_text)
  if (next.value && unfunded(next.value)) return '剩余预算不足，暂不发放新赠金。'
  return fill(next.value ? config.value!.progress : config.value!.cap)
})
</script>
<style scoped>
.festival { position: relative; isolation: isolate; container-type: inline-size; overflow: hidden; padding: clamp(16px, 2vw, 24px); border-radius: 16px; color: white; background: linear-gradient(115deg,#78162b,#aa2532 62%,#891524); overflow-wrap: anywhere; }
@container (min-width: 480px) { .tier-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@container (min-width: 840px) { .tier-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
.festival.jade { background: linear-gradient(115deg,#123d38,#126154 65%,#124b40); }
.festival::before { content: ''; position: absolute; z-index: -1; width: 365px; height: 365px; top: -220px; right: -38px; border-radius: 50%; background: repeating-radial-gradient(transparent 0 10px,#ffda8126 11px 12px); }
.go,.tier { border-radius: 10px; padding: 12px 8px; }
.tier { background: #350d121f; border: 1px solid #fff4; color:#fff9e9; }
.tier.next { border-color:#ffdf98; color:#ffedbe; }
.go,.tier:enabled:hover,.tier.picked { color:#601728; background:#ffe2a6; border-color:#fff1d0; }
.go { padding: 10px 22px; font-weight: 700; }
.festival button:focus-visible { outline: 2px solid white; outline-offset: 2px; }
</style>
