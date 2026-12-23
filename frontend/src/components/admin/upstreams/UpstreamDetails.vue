<template>
  <div class="w-full max-w-full overflow-x-auto">
    <table class="w-full table-fixed text-left text-sm">
      <thead>
        <tr class="border-b border-gray-200 dark:border-dark-700">
          <th scope="col" class="w-[35%] px-2 py-3">{{ t('common.name') }}</th>
          <th
            v-for="key in keys"
            :key="key"
            scope="col"
            class="break-words px-2 text-right"
            :aria-sort="
              filter.sort === key
                ? filter.direction === 'desc'
                  ? 'descending'
                  : 'ascending'
                : 'none'
            "
          >
            <button
              :data-sort="key"
              class="py-2 underline decoration-dotted"
              @click="emit('sort', key)"
            >
              {{ t('upstream.' + key) }}
              {{ filter.sort === key ? (filter.direction === 'desc' ? '↓' : '↑') : '' }}
            </button>
          </th>
          <th scope="col" class="break-words px-2 text-right">{{ t('common.actions') }}</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="r in report.rows" :key="r.key">
          <tr class="border-b border-gray-100 dark:border-dark-700">
            <th scope="row" class="px-2 py-2 font-medium">
              <button
                data-expand
                class="flex items-center gap-2 text-left"
                :aria-expanded="parent === r.key"
                :aria-label="
                  t(parent === r.key ? 'upstream.collapse' : 'upstream.expand', { name: r.name })
                "
                @click="toggle(r.key)"
              >
                <span aria-hidden="true">{{ parent === r.key ? '▾' : '▸' }}</span><ModelIcon
                  v-if="filter.group_by === 'model'"
                  :model="r.key"
                /><span class="break-all">{{ r.name }}</span>
              </button>
            </th>
            <td v-for="key in keys" :key="key" class="break-words px-2 text-right">
              {{ metricValue(r, key) }}
            </td>
            <td class="break-words px-2 text-right">
              <button
                v-if="filter.group_by === 'supplier'"
                class="btn btn-secondary btn-sm"
                @click="emit('edit', r.key)"
              >
                {{ t('common.edit') }}
              </button>
            </td>
          </tr>
          <tr v-if="parent === r.key">
            <td :colspan="keys.length + 2" class="bg-gray-50 p-3 dark:bg-dark-800">
              <button
                v-if="oops"
                data-detail-retry
                class="btn btn-secondary"
                @click="load(r.key, detailPage)"
              >
                {{ t('upstream.retry') }}
              </button>
              <p v-else-if="!data" role="status">{{ t('common.loading') }}</p>
              <template v-else>
                <button
                  v-if="filter.group_by === 'supplier'"
                  data-drill
                  class="btn btn-secondary btn-sm mb-2"
                  @click="emit('drill', Number(r.key))"
                >
                  {{ t('upstream.drill') }}
                </button>
                <div v-if="matrix" class="w-full max-w-full overflow-x-auto">
                  <table data-matrix class="w-full border-collapse text-right">
                    <caption class="py-2 text-left font-medium">
                      {{
                        t('upstream.matrix')
                      }}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" class="p-2 text-left">{{ t('nav.accounts') }}</th>
                        <th
                          v-for="m in data.models"
                          :key="m.key"
                          scope="col"
                          class="whitespace-nowrap p-2"
                        >
                          <ModelIcon class="inline-flex" :model="m.key" /> {{ m.name }}
                        </th>
                        <th scope="col" class="p-2">Token</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr
                        v-for="a in data.accounts"
                        :key="a.key"
                        class="border-t border-gray-200 dark:border-dark-700"
                      >
                        <th scope="row" class="whitespace-nowrap p-2 text-left">{{ a.name }}</th>
                        <td v-for="m in data.models" :key="m.key" class="p-2">
                          {{ cell(a.key, m.key) }}
                        </td>
                        <td class="whitespace-nowrap p-2 font-medium">
                          <span>{{ n(a.tokens) }}</span><span
                            class="block text-xs text-gray-500 dark:text-gray-300"
                            >{{ costText(a.cost, t) }}</span
                          >
                        </td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr class="border-t border-gray-200 dark:border-dark-700">
                        <th scope="row" class="p-2 text-left">{{ t('upstream.total') }}</th>
                        <td v-for="m in data.models" :key="m.key" class="p-2">
                          <span>{{ n(m.tokens) }}</span><span
                            class="block text-xs text-gray-500 dark:text-gray-300"
                            >{{ costText(m.cost, t) }}</span
                          >
                        </td>
                        <td class="p-2 font-semibold">
                          <span>{{ n(data.total.tokens) }}</span><span
                            class="block text-xs text-gray-500 dark:text-gray-300"
                            >{{ costText(data.total.cost, t) }}</span
                          >
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <div v-else class="overflow-x-auto">
                  <p v-if="data.row_count > detailSize" class="mb-2">{{ t('upstream.block') }}</p>
                  <table class="w-full text-right">
                    <thead>
                      <tr class="whitespace-nowrap">
                        <th scope="col" class="text-left">{{ t('common.name') }}</th>
                        <th scope="col">{{ t('upstream.input') }}</th>
                        <th scope="col">{{ t('upstream.output') }}</th>
                        <th scope="col">{{ t('upstream.cache') }}</th>
                        <th scope="col">Token</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr
                        v-for="c in data.rows"
                        :key="`${c.account_id}:${c.model}`"
                        class="border-t border-gray-200 dark:border-dark-700"
                      >
                        <th scope="row" class="p-2 text-left font-medium">
                          {{ c.supplier }} · {{ c.account }} #{{ c.account_id }} ·
                          <ModelIcon class="inline-flex" :model="c.model" /> {{ c.model }}
                        </th>
                        <td class="p-2">{{ n(c.input) }}</td>
                        <td class="p-2">{{ n(c.output) }}</td>
                        <td class="p-2">{{ n(c.write) }} / {{ n(c.read) }}</td>
                        <td class="p-2">
                          <span>{{ n(c.tokens) }}</span
                          ><span class="block text-xs text-gray-500 dark:text-gray-300">{{
                            costText(c.cost, t)
                          }}</span>
                        </td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row" class="p-2 text-left">{{ t('upstream.total') }}</th>
                        <td>{{ n(data.total.input) }}</td>
                        <td>{{ n(data.total.output) }}</td>
                        <td>{{ n(data.total.write) }} / {{ n(data.total.read) }}</td>
                        <td>
                          <span>{{ n(data.total.tokens) }}</span
                          ><span class="block text-xs text-gray-500 dark:text-gray-300">{{
                            costText(data.total.cost, t)
                          }}</span>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                  <div
                    v-if="data.row_count > detailSize"
                    class="mt-2 flex items-center justify-end gap-2"
                  >
                    <button
                      class="btn btn-secondary btn-sm"
                      :disabled="detailPage === 1"
                      @click="load(r.key, detailPage - 1)"
                    >
                      {{ t('common.back') }}
                    </button>
                    <span>{{ detailPage }}</span>
                    <button
                      class="btn btn-secondary btn-sm"
                      :disabled="detailPage * detailSize >= data.row_count"
                      @click="load(r.key, detailPage + 1)"
                    >
                      {{ t('common.next') }}
                    </button>
                  </div>
                </div>
              </template>
            </td>
          </tr>
        </template>
      </tbody>
      <tfoot>
        <tr class="font-semibold">
          <th scope="row" class="p-2">{{ t('upstream.total') }}</th>
          <td v-for="key in keys" :key="key" class="p-2 text-right">
            {{ metricValue(report.total, key) }}
          </td>
          <td />
        </tr>
      </tfoot>
    </table>
  </div>
  <div
    v-if="report.row_count > (filter.page_size ?? 25)"
    class="flex items-center justify-end gap-2"
  >
    <button
      class="btn btn-secondary btn-sm"
      :disabled="(filter.page ?? 1) === 1"
      @click="emit('page', (filter.page ?? 1) - 1)"
    >
      {{ t('common.back') }}
    </button>
    <span>{{ filter.page }}</span>
    <button
      data-next
      class="btn btn-secondary btn-sm"
      :disabled="(filter.page ?? 1) * (filter.page_size ?? 25) >= report.row_count"
      @click="emit('page', (filter.page ?? 1) + 1)"
    >
      {{ t('common.next') }}
    </button>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { costText } from './purchase'
import ModelIcon from '@/components/common/ModelIcon.vue'
import {
  upstreams,
  type UsageDetails,
  type UsageFilter,
  type UsageReport,
  type ReportSort,
  type Totals
} from '@/api/admin/upstreams'

const { t } = useI18n()
const props = defineProps<{ report: UsageReport; filter: UsageFilter }>()
const emit = defineEmits<{
  edit: [key: string]
  sort: [key: ReportSort]
  page: [page: number]
  drill: [id: number]
}>()
const keys = ['requests', 'tokens', 'cost'] as const
const n = (v: number) => v.toLocaleString('en-US')
const metricValue = (v: Totals, key: ReportSort) =>
  key === 'cost' ? costText(v.cost, t) : n(v[key])
const parent = ref(''),
  data = ref<UsageDetails>(),
  oops = ref(false),
  detailPage = ref(1)
const detailSize = 100
const matrix = computed(
  () =>
    props.filter.group_by === 'supplier' &&
    data.value &&
    data.value.row_count <= detailSize &&
    data.value.accounts.length * data.value.models.length <= 1000
)
const cells = computed(
  () => new Map(data.value?.rows.map((c) => [`${c.account_id}:${c.model}`, c]))
)
function cell(id: string, model: string) {
  const value = cells.value.get(`${id}:${model}`)
  return value === undefined ? '—' : `${n(value.tokens)} · ${costText(value.cost, t)}`
}
let seq = 0
function invalidate() {
  seq++
  parent.value = ''
  data.value = undefined
}
watch(() => [props.report, props.filter], invalidate)
onBeforeUnmount(invalidate)
function toggle(key: string) {
  if (parent.value === key) invalidate()
  else void load(key, 1)
}
async function load(key: string, page: number) {
  const current = ++seq
  parent.value = key
  detailPage.value = page
  oops.value = false
  data.value = undefined
  try {
    const result = await upstreams.details({
      ...props.filter,
      parent: key,
      page,
      page_size: detailSize
    })
    if (current === seq) data.value = result
  } catch {
    if (current === seq) oops.value = true
  }
}
</script>
