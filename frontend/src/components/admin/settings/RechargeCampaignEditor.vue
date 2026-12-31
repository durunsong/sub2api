<template>
  <section class="card p-5 sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900 dark:text-white">累计充值活动 <span class="ml-2 text-sm text-primary-600 dark:text-primary-300">{{ view?.config?.ended_early ? '已提前结束' : campaignStates[view?.state ?? ''] }}</span></h2>
        <p v-if="view?.config" class="mt-1 break-words text-sm text-gray-600 dark:text-gray-300">
          <span v-if="view.config.campaign">第 {{ view.config.campaign }} 期 · </span>{{ view.config.name }}
          <span class="block text-xs tabular-nums">{{ campaignDate(view.config.start) }} 至 {{ campaignDate(view.config.end) }}（北京时间）</span>
        </p>
        <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">与日常单笔优惠叠加，赠金独立发放。活动配置单独保存。</p>
      </div>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="load(true)">{{ busy ? '正在读取…' : view?.state === 'ended' ? '复用活动模板' : view?.config?.locked ? '编辑活动' : '配置活动' }}</button>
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
        <details v-if="(!draft.locked || ended) && view.templates?.length" :open="ended" class="space-y-3 rounded-xl bg-gray-50 p-4 dark:bg-dark-900">
          <summary class="cursor-pointer font-semibold">{{ ended ? '本期已结束，用户页面已恢复常态' : '复用往期活动' }}</summary>
          <p class="text-xs leading-5 text-gray-600 dark:text-gray-300">复制档位、抵扣规则、展示位置和文案，替换当前草稿。时间、预算和分组需重新填写，用户进度不继承。请核对文案中的节日和日期。</p>
          <div class="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <label class="min-w-0">往期模板
              <select v-model.number="templateId" class="input mt-1" aria-label="往期模板">
                <option v-for="t in view.templates" :key="t.campaign" :value="t.campaign">第 {{ t.campaign }} 期 · {{ t.name }}</option>
              </select>
            </label>
            <label class="min-w-0">新活动名称<input v-model.trim="newName" class="input mt-1" maxlength="300" aria-label="新活动名称" placeholder="例如：春节充值礼" /></label>
            <button data-reuse type="button" class="btn btn-secondary" :disabled="!newName || busy" @click="reuseTemplate">套用为草稿</button>
          </div>
        </details>
        <p v-if="!draft.locked && view.templates?.length" role="status" class="break-words font-semibold">当前草稿 · {{ draft.name }}</p>
        <template v-if="!ended">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <label class="flex items-center gap-2 font-semibold"><input v-model="draft.enabled" type="checkbox" />启用活动</label>
          <span class="text-xs">关闭后停止新增资格并隐藏活动。已发赠金按原规则使用，历史流水可在「我的订单」查询，支付关闭时请前往「个人资料」。</span>
        </div>
        <p v-if="draft.locked" class="text-amber-700 dark:text-amber-300">{{ started ? '本期已开始，开始时间不可修改。' : '预热期间可调整全部规则。' }}保存后按新版本执行，进度不清零。新充值按最新档位补差，不追发或扣回历史赠金。已发批次保留原分组、比例和有效期。请同步核对文案。</p>
        <fieldset :disabled="busy" class="min-w-0 space-y-4 disabled:opacity-75">
          <legend class="font-semibold">活动规则 · 北京时间</legend>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label v-for="key in dates" :key="key">{{ key === 'start' ? '开始时间（含）' : '截止时间（不含）' }}
              <input class="input mt-1" type="datetime-local" :disabled="key === 'start' && started" :value="campaignDate(draft[key]).replace(' ', 'T')" @input="setTime(key, $event)" />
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
              <input :value="tier.amount" @input="setThreshold(i, $event)" class="input min-w-0" type="number" min="1" :aria-label="`第${i+1}档门槛`" />
              <input v-model.number="tier.gift" class="input min-w-0" type="number" min="1" :aria-label="`第${i+1}档奖励`" />
              <strong class="break-all text-sm">${{ tierCredit(tier, draft) }}</strong>
              <button type="button" :disabled="draft.tiers.length === 1" class="text-red-600 disabled:opacity-30 dark:text-red-300" :aria-label="`移除第${i+1}档`" @click="removeTier(i)">移除</button>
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
          <p class="text-xs leading-5 text-gray-500 dark:text-gray-400">启用后按起止时间自动展示和退场。提前预热只显示活动预告，不提前累计；隐藏倒计时不改变生效时间。关闭使用记录页展示也会隐藏费用拆分。</p>
          <div class="flex flex-wrap gap-4">
            <label class="flex items-center gap-2"><input v-model="draft.hide_countdown" type="checkbox" :true-value="false" :false-value="true" />显示倒计时</label>
            <label v-for="(label,page) in campaignPages" :key="page" class="flex items-center gap-2">
              <input type="checkbox" :data-page="page" :checked="pageEnabled(draft, page)" @change="togglePage(page)" />{{ label }}
            </label>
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
          <strong>启用后预览（倒计时为模拟值）</strong>
          <select v-model="previewPage" class="input w-auto" aria-label="预览页面"><option v-for="(label,page) in campaignPages" :key="page" :value="page">{{ label }}</option></select>
          <select v-model="previewState" class="input w-auto" aria-label="预览状态"><option value="before">预热</option><option value="active">进行中</option><option value="paused">暂停</option><option value="ended">结束</option></select>
          <label class="flex items-center gap-2"><input v-model="previewMobile" type="checkbox" />手机宽度</label>
          <label>模拟累计 ¥ <input v-model.number="previewAmount" class="input inline-block w-28" type="number" min="0" /></label>
        </div>
        <CampaignBanner v-if="preview" :class="{ 'mx-auto max-w-[375px]': previewMobile }" :key="String(draft.expanded)" :view="preview" :checkout="previewPage === 'checkout'" :usage="previewPage === 'usage'" preview />
        <p v-else class="rounded-lg bg-gray-50 p-4 text-sm text-gray-600 dark:bg-dark-900 dark:text-gray-300">此状态下页面正常展示，不显示活动栏、赠金试算或活动费用拆分。</p>
        <p class="text-xs">仅计入发布后、活动期内系统确认成功的人民币在线余额充值，不追溯历史。非人民币、折扣模式和倍率不匹配的订单不参与。预算用完停止发放。</p>
        </template>
      </div>
      <template #footer>
        <div class="flex w-full flex-wrap items-center justify-end gap-2">
          <span v-if="error" role="alert" class="mr-auto text-sm text-red-600 dark:text-red-300">{{ error }}</span>
          <button v-if="draft.locked && !ended" type="button" class="btn mr-auto text-red-600 dark:text-red-400" :disabled="busy" @click="finishEarly">提前结束</button>
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="close">取消</button>
          <button v-if="!ended" type="button" class="btn btn-primary" :disabled="busy" @click="save">{{ draft.enabled ? (view.config?.enabled && draft.locked ? '保存修改' : '保存并启用') : draft.locked ? (view.config?.enabled ? '保存并暂停' : '保存修改') : '保存草稿' }}</button>
        </div>
      </template>
    </BaseDialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRaw } from 'vue'
import { campaignAPI, campaignDate, campaignPages, pageEnabled, campaignRemaining, campaignStates, campaignVisible, tierCredit, type CampaignPage, type CampaignConfig, type CampaignView } from '@/api/rechargeCampaign'
import BaseDialog from '@/components/common/BaseDialog.vue'
import CampaignBanner from '@/components/payment/CampaignBanner.vue'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'
const app = useAppStore()
const view = ref<CampaignView>()
const draft = ref<CampaignConfig>()
const busy = ref(false)
const error = ref('')
const previewPage = ref<CampaignPage>('checkout')
const templateId = ref<number>()
const newName = ref('')
const ended = computed(() => draft.value?.locked && view.value?.state === 'ended')
const started = computed(() => {
  const v = view.value
  return !!draft.value?.locked && !!v?.config && (v.server_now
    ? Date.parse(v.server_now) >= Date.parse(v.config.start) : v.state !== 'before')
})
function setThreshold(index: number, event: Event) {
  const c = draft.value
  if (!c) return
  const amount = Number((event.target as HTMLInputElement).value)
  if (c.focus === c.tiers[index].amount) c.focus = amount
  c.tiers[index].amount = amount
}
function removeTier(index: number) {
  const c = draft.value
  if (!c || c.tiers.length < 2) return
  const [removed] = c.tiers.splice(index, 1)
  if (removed.amount === c.focus) c.focus = c.tiers[0].amount
}
function togglePage(page: CampaignPage) {
  const c = draft.value
  if (!c) return
  if (page === 'dashboard' || page === 'checkout') c[page] = !c[page]
  else c[`hide_${page}`] = !c[`hide_${page}`]
}
const previewAmount = ref(0)
const previewState = ref('active')
const previewMobile = ref(false)
const flags = { preheat: '提前预热', expanded: '默认展开说明' } as const
const dates = ['start', 'end'] as const
const copy = { name: '活动名称', action: '按钮文案', title: '主标题', progress: '进度文案', cap: '封顶文案', intro: '使用说明', note: '补充规则', before_text: '预热文案', details_text: '规则按钮', wallet_text: '明细按钮' } as const
const preview = computed(() => {
  if (!draft.value || !view.value) return
  const c = { ...draft.value, enabled: true, locked: true }
  const simulation = { ...view.value, config: c, state: previewState.value, next_transition: undefined }
  if (!campaignVisible(simulation, previewPage.value)) return
  const tier = [...c.tiers].reverse().find(t => t.amount <= previewAmount.value)
  const target = Date.parse(previewState.value === 'before' ? c.start : c.end)
  const duration = previewState.value === 'before' ? 3600000 : Math.min(90000000, target - Date.parse(c.start))
  const server_now = Number.isFinite(target - duration) && duration > 0 ? new Date(target - duration).toISOString() : undefined
  return { ...simulation, server_now, used: 0, today_used: 0, available: tier ? tierCredit(tier, c) : 0, next_expiry: undefined, principal_fen: Math.round(previewAmount.value * 100), granted: tier ? tierCredit(tier, c) : 0 }
})
function setTime(key: 'start' | 'end', event: Event) {
  const value = (event.target as HTMLInputElement).value
  if (draft.value) draft.value[key] = value ? `${value}:00+08:00` : ''
}
function close() { if (!busy.value) { draft.value = undefined; error.value = '' } }
function resetPreview(c: CampaignConfig) {
  previewAmount.value = 0
  previewState.value = 'active'
  previewPage.value = c.checkout ? 'checkout' : (Object.keys(campaignPages) as CampaignPage[]).find(page => pageEnabled(c, page)) ?? 'dashboard'
}
function reuseTemplate() {
  const source = view.value?.templates?.find(t => t.campaign === templateId.value)
  const current = view.value?.config
  if (!source || !current || !newName.value || (draft.value?.locked && !ended.value)) return
  draft.value = {
    ...structuredClone(toRaw(source)), revision: current.revision, campaign: current.campaign,
    enabled: false, locked: false, ended_early: false, name: newName.value, start: '', end: '', budget: undefined, groups: [],
  }
  resetPreview(draft.value)
  newName.value = ''
  error.value = ''
}
let disposed = false
let boundary: ReturnType<typeof setTimeout> | undefined
function scheduleBoundary(data: CampaignView) {
  clearTimeout(boundary)
  const delay = campaignRemaining(data)
  if (delay !== undefined && delay > 0) boundary = setTimeout(() => { if (!busy.value) void load(false) }, Math.min(delay, 2147483647))
}
async function load(edit: boolean) {
  busy.value = true
  error.value = ''
  try {
    const { data } = await campaignAPI.admin()
    if (disposed) return
    view.value = data
    scheduleBoundary(data)
    if (edit && data.config) {
      templateId.value = data.templates?.[0]?.campaign
      newName.value = ''
      draft.value = { hide_countdown: false, ...structuredClone(data.config) }
      resetPreview(draft.value)
    }
  } catch (e) { error.value = extractApiErrorMessage(e, '活动配置加载失败，请重试') }
  finally { busy.value = false }
}
async function save() {
  const c = draft.value
  if (!c || busy.value || ended.value) return
  if (!c.start || !c.end || Date.parse(c.start) >= Date.parse(c.end)) {
    error.value = '请填写正确的开始时间和截止时间'
    return
  }
  if ((c.enabled || c.locked) && (!c.groups.length || !c.budget || c.budget < tierCredit(c.tiers[c.tiers.length - 1], c))) {
    error.value = '请选择可抵扣分组，并填写至少能覆盖一份最高档奖励的预算'
    return
  }
  if (c.locked && view.value && (c.budget ?? 0) * 100 < Math.round((view.value.granted + view.value.revoked) * 100)) {
    error.value = '预算不能低于本期累计已发放金额（含已过期、已收回赠金）'
    return
  }
  if (c.enabled || c.locked) {
    const action = !c.enabled ? '保存并暂停' : c.locked && view.value?.config?.enabled ? '更新' : '启用'
    if (!window.confirm(`确认${action}「${c.name}」？预算 $${c.budget}，每笔最高抵扣 ${c.percent}%。${c.enabled ? '按验付时的规则发放真实赠金。' : '暂停后不再新增资格。'}历史批次不变。`)) return
  }
  await persist(c)
}
function finishEarly() {
  const c = view.value?.config
  if (!c?.locked || busy.value || ended.value || c.revision !== draft.value?.revision) return
  if (!window.confirm(`确认立即结束「${c.name}」？本期无法恢复，未保存的修改将丢弃，已发赠金仍按原规则使用。如需暂时关闭，请改用暂停。`)) return
  void persist({ ...c, enabled: false, ended_early: true })
}
async function persist(c: CampaignConfig) {
  busy.value = true
  error.value = ''
  try {
    await campaignAPI.save({ ...c, budget: Number(c.budget || 0) })
    draft.value = undefined
    app.showSuccess('累计充值活动已保存')
    if (!disposed) await load(false)
  } catch (e) { error.value = extractApiErrorMessage(e, '活动保存失败，请核对配置') }
  finally { busy.value = false }
}
onMounted(() => load(false))
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(boundary)
})
</script>
