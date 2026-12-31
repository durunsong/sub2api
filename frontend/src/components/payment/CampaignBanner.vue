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
        <p v-if="active && !next && !usage" class="mt-1 text-xs text-amber-100">累计充值 ¥{{ view.principal_fen / 100 }} · 已抵扣 ${{ view.used }}</p>
        <p v-if="active && !names && !preview" class="mt-1 text-xs text-amber-100">当前账号暂无可抵扣的分组，充值不会开通分组权限。</p>
      </div>
      <CampaignCountdown v-if="!config.hide_countdown && (before || active)" :view="view" />
      <button v-if="usage && (view.granted || view.available)" type="button" class="go" :disabled="preview" @click="emit('wallet')">查看赠金 →</button>
      <button v-else-if="active && config.checkout && next && !unfunded(next) && !checkout" type="button" class="go" :disabled="preview" @click="select(next)">{{ config.action }} →</button>
    </div>
    <template v-if="usage">
      <dl class="wallet-stats mt-4 grid grid-cols-1 gap-2 text-sm tabular-nums">
        <div class="stat"><dt>可用赠金 · 独立账户</dt><dd>${{ campaignMoney(view.available) }}</dd></div>
        <div class="stat"><dt>累计抵扣</dt><dd>${{ campaignMoney(view.used) }}</dd></div>
        <div class="stat"><dt>今日抵扣 · 北京时间</dt><dd>${{ campaignMoney(view.today_used ?? 0) }}</dd></div>
      </dl>
      <div class="mt-3 flex flex-wrap items-center gap-3 text-sm text-amber-100">
        <button type="button" class="go" :disabled="preview" @click="emit('ledger', '')">全部赠金流水 ↗</button>
        <button type="button" class="underline underline-offset-4" :disabled="preview" @click="emit('ledger', 'spend')">抵扣记录</button>
        <span v-if="view.next_expiry">最早到期 {{ campaignDate(view.next_expiry) }}</span>
      </div>
      <p class="mt-3 text-xs leading-relaxed text-amber-50">汇总包含所有活动。仅指定分组可抵扣，普通余额需足够支付整笔费用；赠金不足或用完，剩余费用自动从普通余额扣除。</p>
    </template>
    <div v-if="checkout || expanded" class="tier-grid mt-4 grid grid-cols-2 gap-2">
      <button v-for="t in tiers" :key="t.amount" type="button" class="tier" :data-tier="t.amount"
        :class="{ next: t === next, picked: amount && gap(t) === amount }"
        :aria-pressed="!!amount && gap(t) === amount" :disabled="preview || !config.checkout || !active || !gap(t) || !increase(t) || unfunded(t)" @click="select(t)">
        <span class="text-xs">累计 ¥{{ t.amount }} {{ t.amount === config.focus ? '★' : '' }}</span>
        <strong class="block text-lg">送 ${{ tierCredit(t, config, view) }}</strong>
        <span class="text-xs">{{ unfunded(t) ? '预算不足' : !gap(t) ? '✓ 已达标' : !increase(t) ? '已享更高赠金' : active ? `还差 ¥${gap(t)}` : '累计档位' }}</span>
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
import { campaignMoney } from '@/utils/campaignMoney'
import CampaignCountdown from './CampaignCountdown.vue'
import { campaignDate, campaignStates, tierCredit, type CampaignTier, type CampaignView, type LedgerKind } from '@/api/rechargeCampaign'
const props = defineProps<{ view: CampaignView; usage?: boolean; checkout?: boolean; amount?: number; preview?: boolean }>()
const emit = defineEmits<{ select: [number]; ledger: [LedgerKind | '']; wallet: [] }>()
const config = computed(() => props.view.config)
const expanded = ref(!!config.value?.expanded)
const tiers = computed(() => config.value?.tiers ?? [])
const names = computed(() => config.value?.groups.map(id => props.view.group_names?.[id]).filter(Boolean).join('、'))
const active = computed(() => props.view.state === 'active')
const before = computed(() => props.view.state === 'before')
const gap = (t: CampaignTier) => Math.max(0, t.amount * 100 - props.view.principal_fen) / 100
const unfunded = (tier: CampaignTier) => props.view.unfunded?.includes(tier.amount)
const increase = (t: CampaignTier) => Math.max(0, Math.round((tierCredit(t, config.value!, props.view) - props.view.granted) * 100) / 100)
const reached = computed(() => [...tiers.value].reverse().find(t => !gap(t)))
const next = computed(() => tiers.value.find(t => gap(t) > 0 && increase(t) > 0))
function select(t: CampaignTier) {
  if (active.value && gap(t) > 0 && increase(t) > 0 && !unfunded(t) && config.value?.checkout && !props.preview) emit('select', gap(t))
}
function fill(template: string) {
  const c = config.value!
  const target = tiers.value.find(t => t.amount === c.focus) ?? tiers.value[0]
  const values: Record<string, string> = {
    门槛: `¥${target.amount}`, 赠额: `$${tierCredit(target, c, props.view)}`, 上限: `$${tierCredit(tiers.value[tiers.value.length - 1], c, props.view)}`,
    已充: `¥${props.view.principal_fen / 100}`, 已赠: `$${props.view.granted}`, 还差: `¥${next.value ? gap(next.value) : 0}`,
    再得: `$${next.value ? increase(next.value) : 0}`,
  }
  return (template || '').replace(/\{([^{}]+)\}/g, (original, key) => Object.prototype.hasOwnProperty.call(values, key) ? values[key] : original)
}
const headline = computed(() => {
  if (props.usage && props.view.granted > 0) return `本期赠金已到账 $${campaignMoney(props.view.granted)}`
  return active.value || before.value ? fill(config.value!.title) : `${config.value!.name} · ${campaignStates[props.view.state]}`
})
const summary = computed(() => {
  if (props.view.state === 'syncing') return '正在核对最新进度，请稍候…'
  if (before.value) return fill(config.value!.before_text)
  if (!active.value) return fill(config.value!.closed_text)
  if (reached.value && increase(reached.value) && !unfunded(reached.value)) {
    return `下一笔符合条件的充值可补差 $${increase(reached.value)}，以实际入账为准。`
  }
  if (!next.value && gap(tiers.value[tiers.value.length - 1])) return `已获赠 $${props.view.granted}，已享本期最高赠金额度。`
  if (next.value && unfunded(next.value)) return '剩余预算不足，暂不发放新赠金。'
  return fill(next.value ? config.value!.progress : config.value!.cap)
})
</script>
<style scoped>
.festival { position: relative; isolation: isolate; container-type: inline-size; overflow: hidden; padding: clamp(16px, 2vw, 24px); border-radius: 16px; color: white; background: linear-gradient(115deg,#78162b,#aa2532 62%,#891524); overflow-wrap: anywhere; }
@container (min-width: 480px) { .tier-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@container (min-width: 840px) { .tier-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
.stat { padding: 10px 14px; border-radius: 10px; border: 1px solid #ffedbe40; background: #260b121f; color: #ffe7b0; }
.stat dd { font-size: 18px; font-weight: 700; color: #fff9e9; }
@container (min-width: 541px) { .wallet-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@container (max-width: 540px) { .stat { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px; } }
.festival.jade { background: linear-gradient(115deg,#123d38,#126154 65%,#124b40); }
.festival::before { content: ''; position: absolute; z-index: -1; width: 365px; height: 365px; top: -220px; right: -38px; border-radius: 50%; background: repeating-radial-gradient(transparent 0 10px,#ffda8126 11px 12px); }
.go,.tier { border-radius: 10px; padding: 12px 8px; }
.tier { background: #350d121f; border: 1px solid #fff4; color:#fff9e9; }
.tier.next { border-color:#ffdf98; color:#ffedbe; }
.go,.tier:enabled:hover,.tier.picked { color:#601728; background:#ffe2a6; border-color:#fff1d0; }
.go { padding: 10px 22px; font-weight: 700; }
.festival button:focus-visible { outline: 2px solid white; outline-offset: 2px; }
</style>
