<template>
  <BaseDialog
    show
    :title="t(supplier ? 'upstream.edit' : 'upstream.add')"
    :show-close-button="!saving"
    @close="close"
  >
    <form id="supplier-editor" class="space-y-4 text-sm" @submit.prevent="save">
      <label class="block"
        >{{ t('upstream.name') }}
        <input v-model="name" class="input mt-1" maxlength="120" required :disabled="saving" />
      </label>
      <fieldset :disabled="saving">
        <legend class="mb-2">{{ t('upstream.selected') }} · {{ selected.length }}</legend>
        <input
          v-model="search"
          class="input"
          type="search"
          :aria-label="t('upstream.search')"
          :placeholder="t('upstream.search')"
        />
        <div
          class="mt-2 max-h-56 overflow-y-auto rounded-lg border border-gray-200 dark:border-dark-600"
        >
          <p v-if="loading" class="p-3">{{ t('common.loading') }}</p>
          <button v-else-if="failed" type="button" class="btn btn-secondary" @click="load">
            {{ t('upstream.retry') }}
          </button>
          <p v-else-if="!options.length" class="p-3">{{ t('common.noData') }}</p>
          <label
            v-for="a in options"
            :key="a.id"
            class="flex cursor-pointer items-center gap-2 px-3 py-2 hover:bg-gray-50 dark:hover:bg-dark-700"
          >
            <input v-model="selected" type="checkbox" :value="a.id" />
            <span class="flex-1 break-all">{{ a.name }} · #{{ a.id }}</span
            >{{ a.platform }}
          </label>
        </div>
        <div class="mt-2 flex items-center justify-end gap-2">
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="page === 1 || loading"
            @click="page--"
          >
            ‹
          </button>
          {{ page }}
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="options.length < size || loading"
            @click="page++"
          >
            ›
          </button>
        </div>
      </fieldset>
      <PurchaseFields
        v-model="purchase"
        :supplier-id="id"
        :accounts="selected"
        :days="days ?? 30"
        :disabled="saving"
      />
      <p v-if="error" role="alert" class="text-red-600 dark:text-red-400">{{ error }}</p>
    </form>
    <template #footer>
      <button type="button" data-cancel class="btn btn-secondary" :disabled="saving" @click="close">
        {{ t('common.cancel') }}
      </button>
      <button
        form="supplier-editor"
        class="btn btn-primary"
        :disabled="saving || !name.trim() || !selected.length || !validPurchase"
      >
        {{ t('common.save') }}
      </button>
    </template>
  </BaseDialog>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import PurchaseFields from './PurchaseFields.vue'
import { validPurchaseDraft } from './purchase'
import BaseDialog from '@/components/common/BaseDialog.vue'
import {
  upstreams,
  type Supplier,
  type SupplierAccount,
  type PurchaseDraft
} from '@/api/admin/upstreams'

const { t } = useI18n()
const props = defineProps<{ supplier: Supplier | null; days?: number }>()
const emit = defineEmits<{ close: []; saved: []; reconcile: [] }>()
const id = props.supplier?.id ?? 0
const purchase = ref<PurchaseDraft | undefined>(
  props.supplier?.purchase ? { ...props.supplier.purchase } : undefined
)
const validPurchase = computed(() => validPurchaseDraft(purchase.value))
const selected = ref(props.supplier?.accounts.map((a) => a.id) ?? [])
const name = ref(props.supplier?.name ?? '')
const search = ref('')
const page = ref(1)
const size = 25
const options = ref<SupplierAccount[]>([])
const loading = ref(false)
const failed = ref(false)
const error = ref('')
const saving = ref(false)
let sequence = 0
async function load() {
  const request = ++sequence
  loading.value = true
  options.value = []
  failed.value = false
  try {
    const result = await upstreams.options(id, search.value.trim(), page.value, size)
    if (request === sequence) options.value = result
  } catch {
    if (request === sequence) failed.value = true
  } finally {
    if (request === sequence) loading.value = false
  }
}
watch(
  search,
  () => {
    page.value = 1
  },
  { flush: 'sync' }
)
watch([search, page], load, { immediate: true })
function close() {
  if (!saving.value) emit('close')
}
async function save() {
  if (saving.value || !name.value.trim() || !selected.value.length || !validPurchase.value) return
  saving.value = true
  error.value = ''
  try {
    await upstreams.save(id, {
      name: name.value.trim(),
      version: props.supplier?.version ?? 0,
      account_ids: selected.value,
      purchase: purchase.value
    })
    emit('saved')
  } catch (e) {
    error.value = t(
      (e as { status?: number }).status === 409 ? 'upstream.conflict' : 'upstream.failed'
    )
    emit('reconcile')
  } finally {
    saving.value = false
  }
}
</script>
