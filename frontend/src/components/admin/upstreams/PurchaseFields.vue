<template>
  <fieldset
    :disabled="disabled"
    class="space-y-2 border-t border-gray-200 pt-4 dark:border-dark-700"
  >
    <legend class="font-semibold">{{ t('upstream.cost') }}</legend>
    <div class="grid gap-2 sm:grid-cols-2">
      <label
        >{{ t('upstream.paid')
        }}<input
          data-paid
          class="input mt-1"
          inputmode="decimal"
          maxlength="19"
          :value="modelValue?.paid ?? ''"
          @input="update('paid', $event)"
      /></label>
      <label
        >{{ t('upstream.points')
        }}<input
          data-points
          class="input mt-1"
          inputmode="numeric"
          maxlength="19"
          :value="modelValue?.points ?? ''"
          @input="update('points', $event)"
      /></label>
    </div>
    <label class="flex items-start gap-2"
      ><input
        data-unit
        type="checkbox"
        class="mt-1"
        :checked="modelValue?.unit === 'kiro_credits'"
        @change="chooseUnit"
      />{{ t('upstream.kiro') }}</label
    >
    <button
      type="button"
      data-clear-purchase
      class="btn btn-secondary btn-sm"
      @click="emit('update:modelValue', empty())"
    >
      {{ t('upstream.clearPrice') }}
    </button>
    <p v-if="!valid" role="status" class="text-amber-700 dark:text-amber-300">
      {{ t('upstream.priceInvalid') }}
    </p>
    <p v-else-if="error" role="status">
      <button type="button" class="underline" @click="load">
        {{ t('upstream.previewFailed') }}
      </button>
    </p>
    <div
      v-else-if="quote"
      data-quote
      role="status"
      class="rounded-lg bg-gray-100 p-3 dark:bg-dark-700"
    >
      <p>
        {{ t('upstream.rate') }} <strong>{{ quote.unit_price || '—' }}</strong>
      </p>
      <p>{{ t('upstream.quote') }} · {{ costText(quote.cost, t) }}</p>
    </div>
    <p class="text-gray-600 dark:text-gray-300">{{ t('upstream.estimate') }}</p>
  </fieldset>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { upstreams, type PurchaseDraft, type PurchaseQuote } from '@/api/admin/upstreams'
import { costText, validPurchaseDraft } from './purchase'

const { t } = useI18n()
const props = defineProps<{
  modelValue?: PurchaseDraft
  supplierId: number
  accounts: number[]
  days: number
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [p: PurchaseDraft] }>()
const empty = (): PurchaseDraft => ({ paid: null, points: null, unit: null })
const valid = computed(() => validPurchaseDraft(props.modelValue))
const quote = ref<PurchaseQuote>()
const error = ref(false)
let active: AbortController | undefined
function update(key: 'paid' | 'points', event: Event) {
  const value = (event.target as HTMLInputElement).value.trim() || null
  const next = { ...(props.modelValue ?? empty()), [key]: value }
  emit('update:modelValue', next.paid === null && next.points === null ? empty() : next)
}
function chooseUnit(event: Event) {
  emit('update:modelValue', {
    ...(props.modelValue ?? empty()),
    unit: (event.target as HTMLInputElement).checked ? 'kiro_credits' : null
  })
}
async function load() {
  active?.abort()
  quote.value = undefined
  error.value = false
  if (!valid.value || !props.modelValue?.paid || !props.accounts.length) return
  const controller = new AbortController()
  active = controller
  try {
    const result = await upstreams.preview(
      {
        supplier_id: props.supplierId,
        days: props.days,
        account_ids: [...props.accounts],
        purchase: props.modelValue
      },
      controller.signal
    )
    if (!controller.signal.aborted) quote.value = result
  } catch {
    if (!controller.signal.aborted) error.value = true
  }
}
watch(() => [props.modelValue, props.accounts, props.days], load, { immediate: true })
onBeforeUnmount(() => active?.abort())
</script>
