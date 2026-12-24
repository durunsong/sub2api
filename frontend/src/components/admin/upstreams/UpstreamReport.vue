<template>
  <section class="min-w-0 space-y-4 tabular-nums">
    <div class="flex flex-wrap items-center gap-2">
      <select v-model="days" class="input !w-auto" :aria-label="t('upstream.trend')">
        <option v-for="n in [1, 7, 14, 30]" :key="n" :value="n">
          {{ n === 1 ? t('upstream.today') : t('upstream.days', { n }) }}
        </option>
      </select>
      <select
        v-model="supplier"
        data-supplier
        class="input !w-auto max-w-full"
        :aria-label="t('upstream.all')"
      >
        <option value="">{{ t('upstream.all') }}</option>
        <option v-for="s in suppliers" :key="s.id" :value="String(s.id)">{{ s.name }}</option>
      </select>
      <select v-model="vendor" class="input !w-auto" :aria-label="t('upstream.vendor')">
        <option value="">{{ t('upstream.vendor') }}</option>
        <option v-for="v in Object.keys(icons)" :key="v" :value="v">{{ vendorName(v) }}</option>
      </select>
      <input
        v-model="q"
        type="search"
        class="input min-w-0 w-full sm:w-auto sm:flex-1"
        maxlength="120"
        :aria-label="t('upstream.query')"
        :placeholder="t('upstream.query')"
      />
      <button class="btn btn-secondary" data-reset @click="reset">{{ t('common.reset') }}</button>
    </div>
    <button v-if="failed" data-retry class="btn btn-secondary" @click="load">
      {{ t('upstream.retry') }}
    </button>
    <div v-else-if="!report" class="p-6 text-center" role="status">{{ t('common.loading') }}</div>
    <div v-else-if="!report.total.requests" class="card p-8 text-center">
      {{ t('common.noData') }}
    </div>
    <template v-else>
      <div class="card overflow-hidden">
        <div class="grid grid-cols-1 border-b sm:grid-cols-3 border-gray-200 dark:border-dark-700">
          <button
            v-for="k in metrics"
            :key="k"
            :aria-pressed="metric === k"
            class="min-w-0 break-words border-b-2 px-3 py-4 text-left"
            :class="
              metric === k
                ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30'
                : 'border-transparent'
            "
            @click="metric = k"
          >
            {{ t('upstream.' + k)
            }}<strong class="mt-1 block text-xl">{{ display(report.total, k) }}</strong>
          </button>
        </div>
        <div class="grid grid-cols-1 gap-6 p-5 lg:grid-cols-3">
          <div class="min-w-0 lg:col-span-2">
            <h3 class="font-semibold">{{ t('upstream.trend') }} · {{ t('upstream.' + metric) }}</h3>
            <div class="relative mt-3 h-48 min-w-0">
              <Line :data="chart" :options="chartOptions" :aria-label="t('upstream.trend')" />
            </div>
          </div>
          <div>
            <h3 class="mb-2 font-semibold">{{ t('upstream.share') }}</h3>
            <button
              v-for="v in report.vendors"
              :key="v.key"
              :data-vendor="v.key"
              class="block w-full py-2 text-left"
              :aria-pressed="vendor === v.key"
              @click="vendor = vendor === v.key ? '' : v.key"
            >
              <span class="flex items-center gap-2"
                ><ModelIcon :model="icons[v.key]" />{{ vendorName(v.name)
                }}<span class="ml-auto">{{ display(v, metric) }} · {{ percent(v) }}%</span></span
              >
              <span class="mt-1 block h-1 rounded bg-gray-100 dark:bg-dark-700"
                ><span
                  class="block h-full rounded bg-primary-500"
                  :style="{ width: percent(v) + '%' }"
              /></span>
            </button>
          </div>
        </div>
      </div>
    </template>
    <div class="card space-y-2 p-4">
      <h3 class="font-semibold">{{ t('upstream.breakdown') }}</h3>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="g in groups"
          :key="g"
          :data-group="g"
          class="btn btn-sm"
          :class="group === g ? 'btn-primary' : 'btn-secondary'"
          :aria-pressed="group === g"
          @click="group = g"
        >
          {{ t('upstream.' + g) }}
        </button>
      </div>
      <UpstreamDetails
        v-if="report && report.total.requests"
        :report="report"
        :filter="filter"
        @sort="changeSort"
        @page="page = $event"
        @drill="drill"
        @edit="edit"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Chart, CategoryScale, LinearScale, PointElement, LineElement, Tooltip } from 'chart.js'
import { Line } from 'vue-chartjs'
import UpstreamDetails from './UpstreamDetails.vue'
import { costText } from './purchase'
import ModelIcon from '@/components/common/ModelIcon.vue'
import {
  upstreams,
  type Supplier,
  type UsageReport,
  type ReportRow,
  type ReportGroup,
  type ReportSort,
  type Totals
} from '@/api/admin/upstreams'

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip)
const props = defineProps<{ suppliers: Supplier[]; revision?: number }>()
const emit = defineEmits<{ edit: [supplier: Supplier]; period: [days: number] }>()
const { t } = useI18n()
const icons: Record<string, string> = {
  OpenAI: 'gpt-5',
  Anthropic: 'claude',
  Google: 'gemini',
  unknown: 'unknown'
}
const vendorName = (v: string) => (v === 'unknown' ? t('upstream.unknown') : v)
const days = ref(30),
  supplier = ref(''),
  vendor = ref(''),
  q = ref('')
const groups = ['supplier', 'account', 'model'] as const
const group = ref<ReportGroup>('supplier'),
  sort = ref<ReportSort>('tokens'),
  page = ref(1)
const direction = ref<'asc' | 'desc'>('desc')
watch(
  [days, supplier, vendor, q, group, sort, direction],
  () => {
    page.value = 1
  },
  { flush: 'sync' }
)
function changeSort(key: ReportSort) {
  if (sort.value === key) direction.value = direction.value === 'desc' ? 'asc' : 'desc'
  else {
    sort.value = key
    direction.value = 'desc'
  }
}
function drill(id: number) {
  supplier.value = String(id)
  group.value = 'model'
}
const metrics = ['tokens', 'requests', 'cost'] as const
const metric = ref<(typeof metrics)[number]>('tokens')
const report = ref<UsageReport>()
const failed = ref(false)
const filter = computed(() => ({
  days: days.value,
  supplier_id: Number(supplier.value) || undefined,
  vendor: vendor.value,
  q: q.value.trim(),
  group_by: group.value,
  sort: sort.value,
  direction: direction.value,
  page: page.value,
  page_size: 25
}))
const numeric = (v: Totals, k: ReportSort) =>
  k === 'cost' ? (v.cost?.plot == null ? null : Number(v.cost.plot)) : v[k]
const display = (v: Totals, k: ReportSort) =>
  k === 'cost' ? costText(v.cost, t) : v[k].toLocaleString('en-US')
watch(days, (v) => emit('period', v))
function percent(row: ReportRow) {
  const total = report.value ? numeric(report.value.total, metric.value) : 0
  return total ? Math.round((1000 * (numeric(row, metric.value) ?? 0)) / total) / 10 : 0
}
const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: { y: { beginAtZero: true } }
}
const chart = computed(() => ({
  labels: report.value?.trend.map((b) => b.name),
  datasets: [
    {
      label: t('upstream.' + metric.value),
      data: report.value?.trend.map((b) => numeric(b, metric.value)) ?? [],
      borderColor: '#3985e9',
      pointRadius: 2,
      borderWidth: 2
    }
  ]
}))
function reset() {
  days.value = 30
  supplier.value = ''
  vendor.value = ''
  q.value = ''
  group.value = 'supplier'
  sort.value = 'tokens'
  direction.value = 'desc'
  page.value = 1
}
function edit(key: string) {
  const s = props.suppliers.find((s) => s.id === Number(key))
  if (s) emit('edit', s)
}
let seq = 0
let midnight: ReturnType<typeof setTimeout> | undefined
async function load() {
  const id = ++seq
  clearTimeout(midnight)
  failed.value = false
  report.value = undefined
  try {
    const data = await upstreams.usage(filter.value)
    if (id !== seq) return
    report.value = data
    midnight = setTimeout(load, Math.max(1000, Date.parse(data.end) - Date.now() + 100))
  } catch {
    if (id === seq) failed.value = true
  }
}
watch([filter, () => props.revision], load, { immediate: true })
onBeforeUnmount(() => {
  seq++
  clearTimeout(midnight)
})
</script>
