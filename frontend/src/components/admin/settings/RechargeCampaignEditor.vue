<template>
  <section class="card p-5 sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900 dark:text-white">累计充值活动 <span class="ml-2 text-sm text-primary-600 dark:text-primary-300">{{ campaignStates[view?.state ?? ''] }}</span></h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ view?.config?.name }} · 与日常单笔优惠叠加，活动赠金独立发放。此处单独保存。</p>
      </div>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="load(true)">{{ busy ? '正在读取…' : '配置活动' }}</button>
    </div>
    <div v-if="view?.config?.locked" class="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm tabular-nums">
      <span>总发放 ${{ (view.granted + view.revoked).toFixed(2) }} / ${{ view.config.budget }}</span>
      <span>未过期且未冻结 ${{ view.available.toFixed(2) }}</span><span>已用 ${{ view.used.toFixed(2) }}</span>
      <span>过期 ${{ view.expired.toFixed(2) }}</span><span>收回 ${{ view.revoked.toFixed(2) }}</span>
      <span v-if="view.withheld" class="text-amber-700 dark:text-amber-300">预算不足未发记录合计 ${{ view.withheld.toFixed(2) }}</span>
    </div>
    <p v-if="error && !draft" role="alert" class="mt-3 text-sm text-red-600">{{ error }}</p>
    <BaseDialog v-if="draft && view" :show="true" title="累计充值活动配置" width="extra-wide" @close="close">
      <div class="space-y-6 text-sm text-gray-800 dark:text-gray-100">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <label class="flex items-center gap-2 font-semibold"><input v-model="draft.enabled" type="checkbox" />启用活动</label>
          <span class="text-xs">关闭只暂停新资格，已发赠金仍按原规则抵扣。</span>
          <button v-if="view.state === 'ended' && draft.locked" class="btn btn-secondary" type="button" @click="nextCampaign">另开下一期</button>
        </div>
        <p v-if="draft.locked" class="text-amber-700 dark:text-amber-300">已发布，经济规则已锁定。可调整展示或暂停，结束后可另开下一期。</p>
        <fieldset :disabled="draft.locked" class="min-w-0 space-y-4 disabled:opacity-75">
          <legend class="font-semibold">活动规则 · 北京时间</legend>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label v-for="key in dates" :key="key">{{ key === 'start' ? '开始时间（含）' : '截止时间（不含）' }}
              <input class="input mt-1" type="datetime-local" :value="campaignDate(draft[key]).replace(' ', 'T')" @input="setTime(key, $event)" />
            </label>
            <label>总发放预算（美元，不循环）<input v-model.number="draft.budget" class="input mt-1" type="number" min="1" placeholder="启用前必填" /></label>
            <label>到账有效期（天）<input v-model.number="draft.days" class="input mt-1" type="number" min="1" max="365" /></label>
            <label>每笔抵扣上限（1–99%）<input v-model.number="draft.percent" class="input mt-1" type="number" min="1" max="99" /></label>
            <label>奖励倍率（与充值倍率一致）<input v-model.number="draft.multiplier" class="input mt-1" type="number" min="0.000001" step="0.000001" /></label>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <strong>累计档位 · 升档只补差额</strong>
            <button type="button" class="btn btn-secondary btn-sm" :disabled="draft.tiers.length >= 12" @click="draft.tiers.push({ amount: 0, gift: 0 })">＋ 添加档位</button>
          </div>
          <div class="grid grid-cols-[1fr_1fr_1fr_3rem] items-center gap-2 text-xs">
            <span>累计充值 ¥</span><span>奖励等值 ¥</span><span>累计赠金 $</span><span></span>
            <template v-for="(tier,i) in draft.tiers" :key="i">
              <input v-model.number="tier.amount" class="input min-w-0" type="number" min="1" :aria-label="`第${i+1}档门槛`" />
              <input v-model.number="tier.gift" class="input min-w-0" type="number" min="1" :aria-label="`第${i+1}档奖励`" />
              <strong class="break-all text-sm">${{ tierCredit(tier, draft) }}</strong>
              <button type="button" :disabled="draft.tiers.length === 1" class="text-red-600 disabled:opacity-30 dark:text-red-300" :aria-label="`移除第${i+1}档`" @click="draft.tiers.splice(i,1)">移除</button>
            </template>
          </div>
          <div>
            <strong>可抵扣分组</strong>
            <p class="my-2 text-xs text-gray-500 dark:text-gray-400">仅显示有效普通组。订阅、永久包及媒体请求不参与。勾选不会授予用户访问权限。</p>
            <div class="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
              <label v-for="(name,id) in view.group_names" :key="id" class="flex items-center gap-2 break-all"><input v-model="draft.groups" type="checkbox" :value="Number(id)" />{{ name }} · #{{ id }}</label>
              <span v-if="!Object.keys(view.group_names ?? {}).length">暂无有效普通分组</span>
            </div>
          </div>
        </fieldset>
        <div class="space-y-4 border-t border-gray-200 pt-4 dark:border-dark-700">
          <strong>展示与文案</strong>
          <div class="flex flex-wrap gap-4">
            <label class="flex items-center gap-2"><input v-model="draft.hide_countdown" type="checkbox" :true-value="false" :false-value="true" />显示倒计时</label>
            <label class="flex items-center gap-2"><input type="checkbox" :checked="!draft.hide_usage" @change="draft.hide_usage = !draft.hide_usage" />使用记录页</label>
            <label v-for="(label,key) in flags" :key="key" class="flex items-center gap-2"><input v-model="draft[key]" type="checkbox" />{{ label }}</label>
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <label>主题<select v-model="draft.theme" class="input mt-1"><option value="ruby">新春红金</option><option value="jade">青玉金</option></select></label>
            <label>主推档位<select v-model="draft.focus" class="input mt-1"><option v-for="(t,i) in draft.tiers" :key="i" :value="t.amount">¥{{ t.amount }} → ${{ tierCredit(t, draft) }}</option></select></label>
            <template v-if="!draft.hide_countdown">
              <label>预热倒计时标签<input v-model.trim="draft.start_label" class="input mt-1" placeholder="距开始" maxlength="16" /></label>
              <label>活动倒计时标签<input v-model.trim="draft.end_label" class="input mt-1" placeholder="距结束" maxlength="16" /></label>
            </template>
            <label v-for="(label,key) in copy" :key="key">{{ label }}
              <textarea v-if="key === 'intro' || key === 'note'" v-model="draft[key]" rows="3" class="input mt-1" maxlength="300"></textarea>
              <input v-else v-model="draft[key]" class="input mt-1" maxlength="300" />
            </label>
          </div>
          <p class="text-xs">请保留各文案中的花括号变量，金额会随规则及个人进度自动更新。</p>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <strong>发布预览（倒计时为模拟值）</strong>
          <select v-model="previewPage" class="input w-auto" aria-label="预览页面"><option value="dashboard">仪表盘</option><option value="checkout">充值页</option><option value="usage">使用记录页</option></select>
          <select v-model="previewState" class="input w-auto" aria-label="预览状态"><option value="before">预热</option><option value="active">进行中</option><option value="paused">暂停</option><option value="ended">结束</option></select>
          <label class="flex items-center gap-2"><input v-model="previewMobile" type="checkbox" />手机宽度</label>
          <label>模拟累计 ¥ <input v-model.number="previewAmount" class="input inline-block w-28" type="number" min="0" /></label>
        </div>
        <CampaignBanner v-if="preview" :class="{ 'mx-auto max-w-[375px]': previewMobile }" :key="String(draft.expanded)" :view="preview" :checkout="previewPage === 'checkout'" :usage="previewPage === 'usage'" preview />
        <p class="text-xs">仅计入发布后、活动期内系统确认成功的人民币在线余额充值，不追溯历史。非人民币、折扣模式和倍率不匹配的订单不参与。预算用完停止发放。</p>
      </div>
      <template #footer>
        <div class="flex w-full flex-wrap items-center justify-end gap-2">
          <span v-if="error" role="alert" class="mr-auto text-sm text-red-600 dark:text-red-300">{{ error }}</span>
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="close">取消</button>
          <button type="button" class="btn btn-primary" :disabled="busy" @click="save">{{ draft.enabled ? '保存并启用' : draft.locked ? '保存并暂停' : '保存草稿' }}</button>
        </div>
      </template>
    </BaseDialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { campaignAPI, campaignDate, campaignStates, tierCredit, type CampaignConfig, type CampaignView } from '@/api/rechargeCampaign'
import BaseDialog from '@/components/common/BaseDialog.vue'
import CampaignBanner from '@/components/payment/CampaignBanner.vue'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'
const app = useAppStore()
const view = ref<CampaignView>()
const draft = ref<CampaignConfig>()
const busy = ref(false)
const error = ref('')
const previewPage = ref('checkout')
const previewAmount = ref(0)
const previewState = ref('active')
const previewMobile = ref(false)
const flags = { dashboard: '仪表盘', checkout: '余额充值页', preheat: '提前预热', expanded: '默认展开说明' } as const
const dates = ['start', 'end'] as const
const copy = { name: '活动名称', action: '按钮文案', title: '主标题', progress: '进度文案', cap: '封顶文案', intro: '使用说明', note: '补充规则', before_text: '预热文案', closed_text: '结束或暂停文案', details_text: '规则按钮', wallet_text: '明细按钮' } as const
const preview = computed(() => {
  const c = draft.value
  if (!c || !view.value) return
  const tier = [...c.tiers].reverse().find(t => t.amount <= previewAmount.value)
  const target = Date.parse(previewState.value === 'before' ? c.start : c.end)
  const duration = previewState.value === 'before' ? 3600000 : Math.min(90000000, target - Date.parse(c.start))
  const server_now = Number.isFinite(target - duration) && duration > 0 ? new Date(target - duration).toISOString() : undefined
  return { ...view.value, server_now, config: c, state: previewState.value, used: 0, today_used: 0, available: tier ? tierCredit(tier, c) : 0, next_expiry: undefined, principal_fen: Math.round(previewAmount.value * 100), granted: tier ? tierCredit(tier, c) : 0 }
})
function setTime(key: 'start' | 'end', event: Event) {
  const value = (event.target as HTMLInputElement).value
  if (draft.value) draft.value[key] = value ? `${value}:00+08:00` : ''
}
function close() { if (!busy.value) { draft.value = undefined; error.value = '' } }
function nextCampaign() {
  const c = draft.value!
  draft.value = { ...c, enabled: false, locked: false, name: '', start: '', end: '', budget: undefined, groups: [] }
}
async function load(edit: boolean) {
  busy.value = true
  error.value = ''
  try {
    const { data } = await campaignAPI.admin()
    view.value = data
    if (edit && data.config) draft.value = { hide_countdown: false, ...structuredClone(data.config) }
  } catch (e) { error.value = extractApiErrorMessage(e, '活动配置加载失败，请重试') }
  finally { busy.value = false }
}
async function save() {
  const c = draft.value
  if (!c || busy.value) return
  if (!c.start || !c.end || Date.parse(c.start) >= Date.parse(c.end)) {
    error.value = '请填写正确的开始时间和截止时间'
    return
  }
  if (c.enabled && (!c.groups.length || !c.budget || c.budget < tierCredit(c.tiers[c.tiers.length - 1], c))) {
    error.value = '请选择可抵扣分组，并填写至少能覆盖一份最高档奖励的预算'
    return
  }
  if (c.enabled && (!view.value?.config?.enabled || !c.locked) && !window.confirm(`确认启用「${c.name}」？预算 $${c.budget ?? 0}，每笔最高抵扣 ${c.percent}%。启用后将按规则发放真实赠金，并锁定经济参数。`)) return
  busy.value = true
  error.value = ''
  try {
    await campaignAPI.save({ ...c, budget: Number(c.budget || 0) })
    draft.value = undefined
    app.showSuccess('累计充值活动已保存')
    await load(false)
  } catch (e) { error.value = extractApiErrorMessage(e, '活动保存失败，请核对配置') }
  finally { busy.value = false }
}
onMounted(() => load(false))
</script>
