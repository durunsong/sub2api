<template>
  <template v-if="view">
    <CampaignBanner v-if="visible" :view="view" :checkout="checkout" :amount="amount" :blocked="!eligible" :usage="usage" @select="select" @ledger="openLedger" @wallet="openWallet">
      <button v-if="!usage" type="button" class="font-semibold underline underline-offset-4" @click="openWallet">可用赠金 ${{ money(view.available) }} <span v-if="view.next_expiry"> · 最早到期 {{ campaignDate(view.next_expiry) }}</span> · {{ view.config?.wallet_text }} →</button>
    </CampaignBanner>
    <div v-else-if="view.has_history" class="flex flex-wrap items-center gap-3 text-sm">
      <button type="button" class="btn btn-secondary" @click="openWallet">活动赠金 ${{ money(view.available) }}<span v-if="view.next_expiry"> · 最早到期 {{ campaignDate(view.next_expiry) }}</span> · 查看明细</button>
      <template v-if="usage">
        <span>今日抵扣 ${{ money(view.today_used ?? 0) }} · 累计抵扣 ${{ money(view.used) }}</span>
        <button type="button" class="underline underline-offset-4" @click="openLedger('spend')">抵扣记录</button>
      </template>
      <button type="button" class="underline underline-offset-4" @click="openLedger('')">全部赠金流水 ↗</button>
    </div>
    <p v-if="visible && checkout && !eligible" class="text-sm text-amber-700 dark:text-amber-300">当前支付方式不计入活动，请选择人民币充值渠道。</p>
    <BaseDialog v-if="wallet" :show="wallet" title="活动赠金明细" width="wide" @close="wallet = false">
      <div class="space-y-5 text-sm text-gray-700 dark:text-gray-200">
        <div class="flex flex-wrap gap-4"><strong>可用 ${{ money(view.available) }}</strong><span>已用 ${{ money(view.used) }}</span><span>过期 ${{ money(view.expired) }}</span><span>收回 ${{ money(view.revoked) }}</span></div>
        <div class="flex flex-wrap gap-3">
          <button type="button" class="btn btn-secondary" @click="openLedger('')">全部赠金流水 ↗</button>
          <button type="button" class="underline underline-offset-4" @click="openLedger('spend')">抵扣记录</button>
        </div>
        <p class="text-xs text-gray-500 dark:text-gray-400">独立于普通余额，不可提现。按到期先后抵扣，时间为北京时间。各显示最近 100 条。</p>
        <div>
          <h4 class="font-semibold">充值与发放</h4>
          <p v-if="!view.orders" role="status" class="py-3">正在加载明细…</p>
          <p v-else-if="!view.orders.length" class="py-3">暂无活动充值记录</p>
          <article v-for="o in view.orders" :key="o.order_id" class="space-y-1 border-b border-gray-200 py-3 dark:border-dark-700">
            <div class="flex flex-wrap justify-between gap-1"><strong>{{ o.name }} · #{{ o.order_id }}</strong><span>{{ campaignDate(o.created_at) }}</span></div>
            <p>充值 ¥{{ o.principal / 100 }} · 计入 ¥{{ (o.principal - o.refunded) / 100 }} · 获赠 ${{ money(o.granted) }}</p>
            <p v-if="o.withheld" class="text-amber-700 dark:text-amber-300">活动预算不足，未发放 ${{ money(o.withheld) }}</p>
            <template v-if="o.granted">
              <p>已用 ${{ money(o.used) }} · 已收回 ${{ money(o.revoked) }} · {{ o.expired ? '已过期' : o.frozen ? '退款处理中，暂时冻结' : `剩余 $${money(o.granted - o.used - o.revoked)}` }}</p>
              <p class="text-xs">{{ campaignDate(o.expires_at) }} 到期 · 抵扣上限 {{ o.percent }}% · {{ o.groups.join('、') || '暂无可用分组，暂不可抵扣' }}</p>
            </template>
          </article>
        </div>
        <div>
          <h4 class="font-semibold">使用记录</h4>
          <p v-if="view.spends && !view.spends.length" class="py-3">暂无抵扣记录</p>
          <div v-for="(s, i) in view.spends" :key="i" class="flex flex-wrap justify-between gap-2 py-2">
            <span>{{ campaignDate(s.created_at) }} · {{ view.group_names?.[s.group_id] || `分组 #${s.group_id}` }} · 批次 #{{ s.order_id }}</span><strong>−${{ money(s.amount) }}</strong>
          </div>
        </div>
      </div>
    </BaseDialog>
  </template>
  <button v-else-if="failed" type="button" class="text-sm text-gray-500 underline" @click="load">活动进度暂不可用，点击重试</button>
  <CampaignLedgerDialog v-if="ledgerKind !== null" :kind="ledgerKind" @close="ledgerKind = null" />
</template>
<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { campaignAPI, campaignDate, campaignRemaining, type CampaignView, type LedgerKind } from '@/api/rechargeCampaign'
import { campaignMoney as money } from '@/utils/campaignMoney'
import BaseDialog from '@/components/common/BaseDialog.vue'
import CampaignLedgerDialog from './CampaignLedgerDialog.vue'
import CampaignBanner from './CampaignBanner.vue'
const props = withDefaults(defineProps<{ usage?: boolean; checkout?: boolean; eligible?: boolean; amount?: number }>(), { eligible: true })
const emit = defineEmits<{ select: [number]; change: [CampaignView | undefined] }>()
const route = useRoute()
const router = useRouter()
const view = ref<CampaignView>()
const wallet = ref(false)
const failed = ref(false)
const ledgerKind = ref<LedgerKind | '' | null>(null)
function openLedger(kind: LedgerKind | '') {
  wallet.value = false
  ledgerKind.value = kind
}
const visible = computed(() => {
  const c = view.value?.config
  if (!c) return false
  if (props.usage) return !c.hide_usage && view.value?.state !== 'ended'
  return props.checkout ? c.checkout : view.value?.state !== 'ended' && c.dashboard
})
let request = 0
let refresh: ReturnType<typeof setTimeout> | undefined
let boundary: ReturnType<typeof setTimeout> | undefined
function syncBoundary() {
  if (view.value) view.value = { ...view.value, state: 'syncing' }
  void load()
}
function select(gap: number) {
  const v = view.value
  if (!v?.config || !props.eligible || v.state !== 'active') return
  if (props.checkout) emit('select', gap)
  else void router.push({ path: '/purchase', query: { tab: 'recharge', campaign: v.config.campaign, tier: Math.round(v.principal_fen + gap * 100) / 100 } })
}
function openWallet() { wallet.value = true; void load() }
let prefill = true
async function load() {
  const id = ++request
  clearTimeout(refresh)
  try {
    const sentAt = performance.now()
    const { data: snapshot } = await campaignAPI.mine(wallet.value)
    if (id !== request) return
    clearTimeout(boundary)
    // Subtract the full round trip conservatively. A slow response must never
    // make an old quote look valid for longer or start the event locally.
    const elapsed = Math.floor(performance.now() - sentAt)
    const serverTime = Date.parse(snapshot.server_now ?? '')
    const data = Number.isFinite(serverTime)
      ? { ...snapshot, server_now: new Date(serverTime + elapsed).toISOString() }
      : snapshot
    failed.value = false
    const remaining = campaignRemaining(data)
    if (remaining === 0) {
      view.value = { ...data, state: 'syncing' }
      refresh = setTimeout(load, 500)
      return
    }
    view.value = data
    const c = data.config
    if (prefill && props.checkout && c && props.eligible && data.state === 'active' && !props.amount && String(c.campaign) === route.query.campaign) {
      const tier = c.tiers.find(t => String(t.amount) === route.query.tier)
      if (tier && !data.unfunded?.includes(tier.amount) && tier.amount * 100 > data.principal_fen) select((tier.amount * 100 - data.principal_fen) / 100)
    }
    prefill = false
    // Keep the boundary guard alive even if a refresh is still in flight.
    if (remaining !== undefined && remaining <= 2147483647) {
      boundary = setTimeout(syncBoundary, Math.max(1, remaining))
    }
    if ((['before', 'active', 'paused', 'incompatible'].includes(data.state) || props.usage && data.has_history) && (remaining ?? Infinity) > 60000) {
      refresh = setTimeout(load, 60000)
    }
  } catch {
    if (id !== request) return
    clearTimeout(boundary)
    view.value = undefined
    wallet.value = false
    failed.value = true
    refresh = setTimeout(load, 60000)
  }
}
watch([view, () => props.eligible], () => emit('change', props.eligible ? view.value : undefined))
function resume() {
  if (!document.hidden) void load()
}
defineExpose({ refresh: load })
onMounted(() => {
  void load()
  window.addEventListener('focus', resume)
  document.addEventListener('visibilitychange', resume)
})
onBeforeUnmount(() => {
  request++
  clearTimeout(refresh)
  clearTimeout(boundary)
  window.removeEventListener('focus', resume)
  document.removeEventListener('visibilitychange', resume)
  emit('change', undefined)
})
</script>
