<template>
  <nav :aria-label="label('title')" class="mb-4 flex shrink-0 flex-wrap gap-1 border-b border-gray-200 dark:border-dark-700">
    <button v-for="key in tabs" :key="key" type="button" class="border-b-2 px-3 py-2 text-sm font-medium"
      :class="tab === key ? 'border-primary-600 text-primary-600 dark:text-primary-400' : 'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-white'"
      :aria-current="tab === key ? 'page' : undefined" @click="navigate(key)">{{ label(key) }}</button>
  </nav>
  <section v-if="tab !== 'rules'" class="card min-h-0 overflow-auto p-4" :aria-busy="busy">
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <template v-if="tab !== 'allowlist'">
        <input v-model.trim="search" class="input max-w-md" :aria-label="label('search')" :placeholder="label('search')" @keydown.enter="navigate(tab, search)" />
        <button class="btn btn-primary" @click="navigate(tab, search)">{{ label('find') }}</button>
      </template>
      <button v-else class="btn btn-primary" @click="edit('ip', '')">{{ label('add') }}</button>
      <button class="btn btn-secondary" :disabled="busy" @click="load">{{ t('common.refresh') }}</button>
    </div>
    <p class="mb-4 text-xs leading-5 text-gray-500 dark:text-gray-400">{{ label(tab === 'allowlist' ? 'exceptionHint' : 'retention') }}</p>
    <p v-if="failed" role="alert" class="py-4 text-sm text-red-600">{{ label('failed') }}</p>
    <p v-else-if="!rows.length" class="py-12 text-center text-sm text-gray-500">{{ busy ? t('common.loading') : label('empty') }}</p>
    <div v-else class="overflow-x-auto">
      <table class="w-full whitespace-nowrap text-left text-sm">
        <thead class="bg-gray-50 text-xs text-gray-500 dark:bg-dark-800 dark:text-gray-300">
          <tr><th v-for="col in columns" :key="col" scope="col" class="px-3 py-3">{{ label(col) }}</th></tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-dark-700">
          <tr v-for="row in rows" :key="row.id || row.kind + row.digest">
            <template v-if="tab === 'allowlist'">
              <td class="p-3">{{ label(row.kind) }}</td>
              <td class="p-3 font-mono" :title="row.digest">{{ short(row.digest) }}</td>
              <td class="max-w-xs whitespace-normal break-words p-3">{{ row.note === 'auto' ? label('auto') : row.note }}</td>
              <td class="p-3">{{ row.until ? date(row.until) : label('permanent') }}</td>
              <td class="p-3"><button class="btn btn-secondary" :disabled="saving" @click="remove(row)">{{ label(['hold', 'pair'].includes(row.kind) ? 'release' : 'remove') }}</button></td>
            </template>
            <template v-else>
              <td class="p-3">{{ date(row.at) }}</td>
              <td v-if="tab !== 'devices'" class="p-3">{{ row.account || '—' }}</td>
              <td v-for="key in visibleSignals" :key="key" class="p-3">
                <div v-if="row[key]" class="flex items-center gap-2">
                  <button class="font-mono text-primary-600 hover:underline dark:text-primary-400" :title="row[key]" @click="navigate('registrations', row[key])">{{ short(row[key]) }}</button>
                  <button class="btn btn-secondary px-2 py-1 text-xs" @click="edit(key, row[key])">{{ label('allow') }}</button>
                </div><span v-else>—</span>
              </td>
              <template v-if="tab === 'devices'">
                <td class="p-3">{{ row.accounts }}</td><td class="p-3">{{ row.networks }}</td>
              </template>
              <template v-else>
                <td class="p-3">{{ row.hits ? row.hits.split(',').map(label).join(' · ') : '—' }}</td>
                <td class="p-3" :class="row.outcome === 'denied' ? 'text-red-600' : 'text-emerald-600'">{{ label(row.outcome) }}</td>
              </template>
              <td class="p-3"><button v-if="row.browser" class="btn btn-secondary" @click="edit('hold', row.browser)">{{ label('hold') }}</button></td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="page > 1 || more" class="mt-4 flex items-center justify-end gap-3">
      <button class="btn btn-secondary" :disabled="page === 1 || busy" @click="page--; load()">{{ label('prev') }}</button>
      <span>{{ page }}</span><button class="btn btn-secondary" :disabled="!more || busy" @click="page++; load()">{{ label('next') }}</button>
    </div>
    <BaseDialog :show="opened" :title="label(kind === 'hold' ? 'hold' : 'add')" @close="opened = false">
      <form class="space-y-4" @submit.prevent="save">
        <label class="block text-sm">{{ label(kind) }}
          <input v-model.trim="digest" class="input mt-1 font-mono text-sm" required :readonly="locked" :placeholder="label('ipAddress')" />
        </label>
        <label class="block text-sm">{{ label('note') }}<input v-model.trim="note" required maxlength="100" class="input mt-1" /></label>
        <label class="block text-sm">{{ label('until') }}
          <select v-model.number="hours" class="input mt-1">
            <option v-for="h in (kind === 'hold' ? [1, 6, 24] : [1, 24, 168, 720, 0])" :key="h" :value="h">{{ h ? h + ' ' + label('hours') : label('permanent') }}</option>
          </select>
        </label>
        <p class="text-xs text-gray-500">{{ label('exceptionHint') }}</p>
        <button type="submit" class="btn btn-primary" :disabled="saving || !note">{{ t('common.save') }}</button>
      </form>
    </BaseDialog>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { apiClient } from '@/api/client'
import { useAppStore } from '@/stores/app'

type Signal = 'ip' | 'browser' | 'device'
type Row = Record<Signal, string> & {
  id: number; at: string; account: string; outcome: string; hits: string; accounts: number; networks: number
  kind: string; note: string; digest: string; until?: string
}
const tab = defineModel<string>({ required: true })
const { t } = useI18n()
const app = useAppStore()
const tabs = ['rules', 'registrations', 'risks', 'devices', 'allowlist']
const label = (key: string) => t(`admin.signup.${key}`)
const short = (v: string) => `${v.slice(0, 12)}…`
const date = (v: string) => new Date(v).toLocaleString()
const rows = ref<Row[]>([])
const page = ref(1)
const more = ref(false)
const search = ref('')
const busy = ref(false)
const failed = ref(false)
const saving = ref(false)
const opened = ref(false)
const kind = ref('ip')
const digest = ref('')
const note = ref('')
const hours = ref(24)
const locked = ref(false)
const visibleSignals = computed<Signal[]>(() => tab.value === 'devices' ? ['browser'] : ['ip', 'browser', 'device'])
const columns = computed(() => {
  if (tab.value === 'allowlist') return ['kind', 'digest', 'note', 'until', 'action']
  if (tab.value === 'devices') return ['last', 'browser', 'accounts', 'networks', 'action']
  return ['at', 'account', ...visibleSignals.value, 'hits', 'outcome', 'action']
})
let version = 0
let filter = ''
async function load() {
  const v = ++version
  busy.value = true
  failed.value = false
  try {
    const { data } = await apiClient.get<{ items: Row[]; more?: boolean }>('/admin/ip-bans/signup-events', {
      params: { tab: tab.value, page: page.value, filter: filter || undefined }
    })
    if (v === version) { rows.value = data.items; more.value = !!data.more }
  } catch { if (v === version) failed.value = true }
  finally { if (v === version) busy.value = false }
}
async function navigate(next: string, query = '') {
  tab.value = next
  page.value = 1
  rows.value = []
  more.value = false
  search.value = filter = query
  version++
  if (next !== 'rules') {
    await nextTick()
    await load()
  }
}
function edit(type: string, value: string) {
  kind.value = type
  digest.value = value
  locked.value = !!value
  note.value = ''
  hours.value = type === 'hold' ? 1 : 24
  opened.value = true
}
async function remove(row: Row) {
  if (window.confirm(label('confirm'))) await update({ kind: row.kind, digest: row.digest, remove: true })
}
async function save() {
  await update({ kind: kind.value, digest: digest.value, note: note.value,
    until: hours.value ? new Date(Date.now() + hours.value * 3600000).toISOString() : null })
}
async function update(payload: Record<string, unknown>) {
  if (saving.value) return
  saving.value = true
  try {
    await apiClient.post('/admin/ip-bans/signup-exceptions', payload)
    opened.value = false
    app.showSuccess(label('saved'))
    await navigate('allowlist')
  } catch { app.showError(label('failed')) }
  finally { saving.value = false }
}
</script>
