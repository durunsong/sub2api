<template>
  <div v-if="loading || !profile" class="card p-8 text-center text-sm text-gray-500" role="status">
    {{ t(loading ? 'invoice.loading' : 'invoice.loadError') }}
    <button v-if="!loading" class="btn btn-secondary ml-2" @click="load">{{ t('invoice.retry') }}</button>
  </div>
  <div v-else :class="{ 'self-service': !admin }" class="invoice-grid text-sm text-gray-800 dark:text-dark-100">
    <form class="card min-w-0 space-y-5 p-5 sm:p-6" autocomplete="off" @submit.prevent="save">
      <div class="flex items-center justify-between gap-2 border-b border-gray-100 pb-4 dark:border-dark-700">
        <h2 class="text-lg font-semibold">{{ t('invoice.info') }}</h2>
        <span class="text-xs" :class="dirty ? 'text-amber-600 dark:text-amber-400' : 'text-gray-500 dark:text-dark-300'" role="status">
          {{ t(dirty ? 'invoice.dirty' : profile.version ? 'invoice.saved' : 'invoice.empty') }}
        </span>
      </div>
      <label class="block">
        <span class="mb-1.5 flex items-center gap-2 font-medium">{{ t('invoice.account') }}
          <span class="inline-flex items-center gap-1 text-xs font-normal text-gray-500 dark:text-dark-300"><Icon name="lock" size="xs" />{{ t('invoice.automatic') }}</span>
        </span>
        <input class="input bg-gray-50 text-gray-600 dark:bg-dark-900 dark:text-dark-300" :value="profile.account" readonly />
      </label>
      <fieldset v-for="group in groups" :key="group.title" :disabled="saving" class="min-w-0">
        <legend class="mb-3 flex items-center gap-2 font-semibold">
          <Icon :name="group.icon" class="text-teal-600 dark:text-teal-400" size="sm" />{{ t(group.title) }}
        </legend>
        <div class="grid gap-4 sm:grid-cols-2">
          <label v-for="key in group.keys" :key="key" class="min-w-0" :class="{ 'sm:col-span-2': key === 'bank_address' }">
            <span class="mb-1.5 block font-medium">{{ label(key) }}</span>
            <input v-model="draft[key]" class="input" type="text" :name="key" :maxlength="invoiceLimits[key]"
              :placeholder="t('invoice.placeholder', { field: label(key) })" :inputmode="key === 'phone' ? 'tel' : 'text'" />
          </label>
        </div>
      </fieldset>
      <p v-if="conflict" class="text-amber-700 dark:text-amber-300" role="alert">
        {{ t('invoice.conflict') }} <button type="button" class="underline" @click="load">{{ t('invoice.retry') }}</button>
      </p>
      <div class="flex flex-wrap justify-end gap-3 border-t border-gray-100 pt-4 dark:border-dark-700">
        <button type="button" class="btn btn-ghost" :disabled="!dirty || saving" @click="reset">{{ t('invoice.undo') }}</button>
        <button type="submit" class="btn invoice-primary" :disabled="!dirty || !hasData || saving || conflict">
          <Icon name="check" size="sm" />{{ t(saving ? 'invoice.saving' : 'invoice.save') }}
        </button>
      </div>
    </form>

    <section class="card flex min-w-0 flex-col overflow-hidden">
      <div class="flex items-center justify-between gap-2 bg-gradient-to-r from-teal-50 to-teal-100 px-5 py-4 dark:from-teal-950 dark:to-teal-900 sm:px-6">
        <div>
          <h2 class="text-lg font-semibold text-teal-950 dark:text-teal-50">{{ t('invoice.preview') }}</h2>
          <p class="mt-1.5 text-xs leading-5 text-teal-800 dark:text-teal-100">{{ t(admin ? 'invoice.adminHint' : 'invoice.hint') }}</p>
        </div>
        <img src="@/assets/invoice-receipt.svg" alt="" class="w-20 shrink-0 sm:w-24" />
      </div>
      <dl class="flex flex-1 flex-col px-5 py-3 sm:px-6">
        <div v-for="row in rows" :key="row.key" class="preview-row">
          <dt class="text-xs text-gray-500 dark:text-dark-300">{{ label(row.key) }}</dt>
          <dd class="min-w-0 break-words font-medium [overflow-wrap:anywhere]">{{ row.value || t('invoice.empty') }}</dd>
          <dd><button type="button" class="btn-ghost btn-icon rounded-lg disabled:opacity-40" :aria-label="t('invoice.copy', { field: label(row.key) })"
            :disabled="!row.value" @click="copyToClipboard(row.value)"><Icon name="copy" size="sm" /></button></dd>
        </div>
      </dl>
      <div class="copy-actions">
        <button type="button" class="btn btn-secondary flex-1" data-copy-all :disabled="!hasData" @click="copyToClipboard(text)">
          <Icon name="copy" size="sm" />{{ t('invoice.all') }}
        </button>
        <button v-if="!admin" type="button" class="btn invoice-primary flex-1" data-issue @click="contactOpen = true">
          <Icon name="chat" size="sm" />{{ t('invoice.issue') }}
        </button>
      </div>
    </section>

    <BaseDialog v-if="!admin" :show="contactOpen" :title="t('invoice.contact')" @close="contactOpen = false">
      <div class="space-y-3 text-center text-sm text-gray-700 dark:text-dark-200">
        <template v-if="qrCode || contact">
          <img v-if="qrCode" :src="qrCode" :alt="t('nav.supportWechat')" class="mx-auto h-44 w-44 rounded-xl object-contain" />
          <button v-if="contact" class="btn btn-ghost max-w-full break-all" @click="copyToClipboard(contact)">{{ contact }}<Icon name="copy" size="sm" /></button>
          <p>{{ t('invoice.guidance') }}</p>
        </template>
        <p v-else>{{ t('invoice.unavailable') }}</p>
        <pre class="whitespace-pre-wrap break-all rounded-xl bg-gray-50 p-4 text-left font-sans text-sm leading-6 dark:bg-dark-900">{{ text }}</pre>
        <button class="btn invoice-primary w-full" :disabled="!hasData" @click="copyToClipboard(text)"><Icon name="copy" size="sm" />{{ t('invoice.all') }}</button>
      </div>
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { getInvoice, saveInvoice, invoiceLimits, invoiceKeys, type InvoiceProfile, type InvoiceFields } from '@/api/invoice'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useAppStore } from '@/stores'
import { sanitizeUrl } from '@/utils/url'

const props = defineProps<{ userId: number; admin?: boolean }>()
const adminId = props.admin ? props.userId : undefined
const { t } = useI18n()
const app = useAppStore()
const { copyToClipboard } = useClipboard()
const groups = [
  { title: 'invoice.company', icon: 'user', keys: ['account_name', 'credit_code', 'company_address', 'phone'] },
  { title: 'invoice.bank', icon: 'creditCard', keys: ['bank_name', 'bank_account', 'bank_address'] }
] as const
const label = (key: string) => t(`invoice.${key}`)
const controller = new AbortController()
const profile = ref<InvoiceProfile>()
const draft = ref<InvoiceFields>({ account_name: '', bank_name: '', bank_account: '', credit_code: '', bank_address: '', company_address: '', phone: '' })
const loading = ref(true)
const saving = ref(false)
const conflict = ref(false)
const contactOpen = ref(false)
const qrCode = computed(() => sanitizeUrl(app.contactQrCode, { allowRelative: true, allowDataUrl: true }))
const contact = computed(() => app.contactInfo.trim())
const dirty = computed(() => !!profile.value && invoiceKeys.some(k => profile.value?.[k] !== draft.value[k]))
const hasData = computed(() => invoiceKeys.some(k => draft.value[k].trim()))
const rows = computed(() => [
  ...(props.admin ? [] : [{ key: 'account', value: profile.value?.account || '' }]),
  ...invoiceKeys.map(key => ({ key, value: draft.value[key].trim() }))
])
const text = computed(() => rows.value.map(row => `${label(row.key)}：${row.value}`).join('\n'))

function reset() {
  if (profile.value) for (const k of invoiceKeys) draft.value[k] = profile.value[k]
}
async function load() {
  loading.value = true
  try {
    const data = await getInvoice(controller.signal, adminId)
    if (controller.signal.aborted || data.user_id !== props.userId) return
    profile.value = data
    conflict.value = false
    reset()
  } catch {
    if (!controller.signal.aborted) app.showError(t('invoice.loadError'))
  } finally {
    loading.value = false
  }
}
async function save() {
  if (!profile.value || saving.value || !dirty.value || !hasData.value || conflict.value) return
  const fields = { ...draft.value }
  for (const k of invoiceKeys) {
    if (/\p{Cc}|[\u2028\u2029]/u.test(fields[k])) return app.showError(t('invoice.invalid'))
    fields[k] = fields[k].trim()
  }
  saving.value = true
  try {
    const { version } = await saveInvoice({ ...fields, user_id: props.userId, version: profile.value.version }, controller.signal, adminId)
    if (controller.signal.aborted) return
    profile.value = { ...profile.value, ...fields, version }
    reset()
    app.showSuccess(t('invoice.success'))
  } catch (error) {
    if (controller.signal.aborted) return
    if ((error as { status?: number }).status === 409) conflict.value = true
    else app.showError(t('invoice.failed'))
  } finally {
    saving.value = false
  }
}
useEventListener(window, 'beforeunload', event => {
  if (dirty.value) {
    event.preventDefault()
    event.returnValue = true
  }
})
defineExpose({ dirty, saving })
onMounted(load)
onBeforeUnmount(() => controller.abort())
</script>

<style scoped>
.invoice-grid { display: grid; gap: 1.25rem; grid-template-columns: minmax(0, 1fr); }
.invoice-primary { @apply bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50; }
.preview-row { @apply grid flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 py-2; }
.preview-row dd:last-child { grid-column: 2; grid-row: 1 / 3; }
.copy-actions { @apply flex flex-wrap gap-2 border-t border-dashed border-gray-200 p-4 dark:border-dark-700 sm:p-6; }
@media (min-width: 640px) {
  .preview-row { grid-template-columns: 7rem minmax(0, 1fr) auto; }
  .preview-row dd:last-child { grid-column: auto; grid-row: auto; }
}
@media (min-width: 1180px) {
  .invoice-grid { grid-template-columns: minmax(0, 1.4fr) minmax(390px, 1fr); }
}
@media (max-width: 639px) {
  .self-service { padding-bottom: calc(4.5rem + env(safe-area-inset-bottom)); }
  .invoice-grid input { scroll-margin-bottom: 6rem; font-size: 16px; }
  .self-service .copy-actions { @apply fixed inset-x-0 bottom-0 z-20 border-solid bg-white p-3 shadow-lg dark:bg-dark-800; padding-bottom: calc(.75rem + env(safe-area-inset-bottom)); }
  .copy-actions button { @apply min-h-11 px-2 text-xs; }
}
</style>
