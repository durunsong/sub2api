<template>
  <BaseDialog show title="赠金流水" width="wide" @close="emit('close')">
    <div class="space-y-4 text-sm text-gray-700 dark:text-gray-200">
      <p class="text-xs text-gray-500 dark:text-gray-400">所有活动的发放与抵扣，按北京时间查询，包含起止日期。跨批次抵扣分行展示。</p>
      <form class="flex flex-wrap items-end gap-2" @submit.prevent="search">
        <label class="min-w-0 grow">类型
          <select v-model="draft.kind" class="input mt-1"><option value="">全部</option><option value="grant">赠金到账</option><option value="spend">抵扣记录</option></select>
        </label>
        <label class="min-w-0 grow basis-36">开始日期<input v-model="draft.start_date" class="input mt-1 min-w-0" type="date" /></label>
        <label class="min-w-0 grow basis-36">结束日期<input v-model="draft.end_date" class="input mt-1 min-w-0" type="date" /></label>
        <button class="btn btn-primary" type="submit">查询</button>
        <button class="btn btn-secondary" type="button" @click="reset">重置</button>
      </form>
      <p v-if="invalid" role="alert" class="text-red-600 dark:text-red-400">开始日期不能晚于结束日期</p>
      <p v-if="loading" role="status" class="py-8 text-center">正在加载流水…</p>
      <p v-else-if="failed" role="alert">流水加载失败。<button type="button" class="underline" @click="load(page)">重试</button></p>
      <p v-else-if="!items.length" role="status" class="py-8 text-center">没有符合条件的赠金流水</p>
      <ul v-else class="divide-y divide-gray-200 border-t border-gray-200 dark:divide-dark-700 dark:border-dark-700">
        <li v-for="(item,i) in items" :key="i" class="space-y-1 py-3">
          <div class="flex flex-wrap justify-between gap-1 font-semibold tabular-nums">
            <span>{{ item.kind === 'grant' ? '充值赠金到账' : '请求抵扣' }}</span>
            <span :class="item.kind === 'grant' ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-900 dark:text-gray-100'">{{ item.kind === 'grant' ? '+' : '−' }}${{ campaignMoney(item.amount) }}</span>
          </div>
          <p class="break-all text-xs text-gray-500 dark:text-gray-400">{{ campaignDate(item.created_at, true) }} · {{ item.name }} · 批次 #{{ item.order_id }}</p>
          <p v-if="item.request_id" class="break-all text-xs">Key #{{ item.api_key_id }} · 分组 #{{ item.group_id }} · 请求 {{ item.request_id }}</p>
          <p v-if="item.expires_at" class="text-xs">到期时间 {{ campaignDate(item.expires_at) }}<span v-if="item.revoked"> · 已收回 ${{ campaignMoney(item.revoked) }}</span></p>
        </li>
      </ul>
    </div>
    <template #footer>
      <div class="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
        <span aria-live="polite">共 {{ total }} 条 · {{ page }} / {{ pages }} 页</span>
        <div class="flex gap-2">
          <button type="button" class="btn btn-secondary" :disabled="loading || page <= 1" @click="load(page - 1)">上一页</button>
          <button type="button" class="btn btn-secondary" :disabled="loading || page >= pages" @click="load(page + 1)">下一页</button>
        </div>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { campaignAPI, campaignDate, type CampaignLedgerEntry, type LedgerKind } from '@/api/rechargeCampaign'
import { campaignMoney } from '@/utils/campaignMoney'

const props = defineProps<{ kind: LedgerKind | '' }>()
const emit = defineEmits<{ close: [] }>()
const draft = reactive({ kind: props.kind, start_date: '', end_date: '' })
let filters = { ...draft }
const items = ref<CampaignLedgerEntry[]>([])
const total = ref(0)
const page = ref(1)
const size = 10
const pages = computed(() => Math.max(1, Math.ceil(total.value / size)))
const loading = ref(false)
const failed = ref(false)
const invalid = ref(false)
let sequence = 0
let asOf: string | undefined
async function load(next: number) {
  const id = ++sequence
  loading.value = true
  failed.value = false
  page.value = next
  try {
    const { data } = await campaignAPI.ledger({ ...filters, page: next, page_size: size, as_of: asOf })
    if (id !== sequence) return
    asOf = data.as_of
    items.value = data.items
    total.value = data.total
  } catch {
    if (id === sequence) failed.value = true
  } finally {
    if (id === sequence) loading.value = false
  }
}
function search() {
  invalid.value = !!draft.end_date && draft.start_date > draft.end_date
  if (invalid.value) return
  filters = { ...draft }
  total.value = 0
  asOf = undefined
  void load(1)
}
function reset() {
  Object.assign(draft, { kind: '', start_date: '', end_date: '' })
  search()
}
onMounted(search)
onBeforeUnmount(() => { sequence++ })
</script>
