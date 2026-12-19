<template>
  <fieldset class="min-w-0">
    <legend class="sr-only">{{ t('payment.quickAmounts') }}</legend>
    <div class="grid grid-cols-2 gap-x-2.5 gap-y-4 min-[380px]:grid-cols-4">
      <button
        v-for="amt in filteredAmounts"
        :key="amt"
        type="button"
        class="relative min-h-[74px] min-w-0 rounded-xl border px-1 py-2 text-center transition-colors focus-visible:ring-2 focus-visible:ring-primary-500"
        :class="selectedPreset === amt
          ? 'border-primary-600 bg-primary-50 text-primary-700 ring-1 ring-inset ring-primary-600 dark:bg-primary-900/40 dark:text-primary-300'
          : 'border-gray-200 bg-white text-gray-800 hover:border-primary-400 dark:border-dark-600 dark:bg-dark-800 dark:text-gray-100'"
        :aria-pressed="selectedPreset === amt"
        :data-testid="`quick-amount-${amt}`"
        @click="selectAmount(amt)"
      >
        <span
          v-if="quoteFor(amt).percent > 0"
          class="pointer-events-none absolute -top-2 right-0.5 whitespace-nowrap rounded px-1 text-[10px] font-semibold leading-4 sm:right-1.5"
          :class="selectedPreset === amt ? 'bg-primary-700 text-white' : 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200'"
          data-testid="quick-amount-bonus-badge"
        >{{ badgeText(amt) }}</span>
        <span class="block text-base font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-lg"><span class="mr-0.5 text-sm">{{ currencySymbol }}</span>{{ amt }}</span>
        <span
          v-if="showSecondLine"
          class="mt-0.5 block text-[10px] leading-tight [overflow-wrap:anywhere] sm:text-[11px]"
          :class="selectedPreset === amt ? 'text-primary-700 dark:text-primary-300' : 'text-gray-500 dark:text-gray-400'"
          data-testid="quick-amount-credited"
        >{{ secondLine(amt) }}</span>
      </button>
      <label
        class="flex min-h-[74px] min-w-0 cursor-text flex-col items-center justify-center gap-1 rounded-xl border px-1 text-gray-500 focus-within:border-primary-600 focus-within:ring-2 focus-within:ring-primary-500/30 dark:text-gray-400 sm:px-2"
        :class="customText ? 'border-primary-600 bg-primary-50 dark:bg-primary-900/40' : 'border-dashed border-gray-300 hover:border-primary-400 dark:border-dark-500'"
      >
        <span class="flex w-full min-w-0 items-center justify-center gap-1 text-sm">
          <span aria-hidden="true">{{ currencySymbol }}</span>
          <input
            type="text"
            inputmode="decimal"
            autocomplete="off"
            :value="customText"
            :aria-label="t('payment.customAmount')"
            :placeholder="t('payment.customShort')"
            class="w-full min-w-0 max-w-20 bg-transparent font-semibold text-gray-900 outline-none placeholder:font-medium placeholder:text-gray-500 dark:text-white dark:placeholder:text-gray-400"
            @input="handleInput"
          />
          <Icon v-if="!customText" name="edit" size="sm" class="hidden shrink-0 xl:block" aria-hidden="true" />
        </span>
        <span class="text-center text-[10px] [overflow-wrap:anywhere] sm:text-[11px]">{{ placeholderText }}</span>
      </label>
    </div>
  </fieldset>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { RechargeBonusTier } from '@/types/payment'
import { formatRechargeBonusNumber, quoteRechargeBonus, type RechargeBonusMode } from '@/utils/rechargeBonus'
import { formatPaymentAmount } from './currency'

const props = withDefaults(defineProps<{
  amounts?: number[]
  modelValue: number | null
  min?: number
  max?: number
  currencySymbol?: string
  /** 充值优惠阶梯（按 min_amount 升序）；为空时不显示价签与第二行 */
  bonusTiers?: RechargeBonusTier[]
  /** 阶梯模式：bonus 赠金 / discount 折扣 */
  bonusMode?: RechargeBonusMode
  /** 充值倍率（1 支付币种 = multiplier USD），用于计算到账金额 */
  multiplier?: number
  /** 支付币种（折扣模式第二行实付金额的币种与精度） */
  currency?: string
}>(), {
  amounts: () => [10, 20, 50, 100, 200, 500, 1000],
  min: 0,
  max: 0,
  currencySymbol: '¥',
  bonusTiers: () => [],
  bonusMode: 'bonus',
  multiplier: 1,
  currency: undefined,
})

const emit = defineEmits<{
  'update:modelValue': [value: number | null]
}>()

const { t } = useI18n()

const customText = ref(props.modelValue?.toString() ?? '')
const selectedPreset = computed(() => customText.value === '' ? props.modelValue : null)

// 0 = no limit
const filteredAmounts = computed(() =>
  props.amounts.filter((a) => (props.min <= 0 || a >= props.min) && (props.max <= 0 || a <= props.max))
)

const showSecondLine = computed(() => props.bonusTiers.length > 0)

function currencyDigits(): number {
  if (!props.currency) return 2
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: props.currency }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

function quoteFor(amt: number) {
  return quoteRechargeBonus(props.bonusTiers, amt, {
    multiplier: props.multiplier,
    mode: props.bonusMode,
    currencyDigits: currencyDigits(),
  })
}

// 价签文案：赠金「+20%」，折扣「20% OFF」
function badgeText(amt: number): string {
  const percent = formatRechargeBonusNumber(quoteFor(amt).percent)
  return props.bonusMode === 'discount' ? `${percent}% OFF` : `+${percent}%`
}

function secondLine(amt: number): string {
  const quote = quoteFor(amt)
  if (props.bonusMode === 'discount') {
    return t('payment.rechargeBonus.payShort', { amount: formatPaymentAmount(quote.payBase, props.currency) })
  }
  return t('payment.rechargeBonus.creditedShort', { amount: '$' + quote.credited.toFixed(2) })
}

const placeholderText = computed(() => {
  if (props.min > 0 && props.max > 0) return `${props.currencySymbol} ${props.min} - ${props.max}`
  if (props.min > 0) return `${props.currencySymbol} ≥ ${props.min}`
  if (props.max > 0) return `${props.currencySymbol} 1 - ${props.max}`
  return t('payment.enterAmount')
})

const currencySymbol = computed(() => props.currencySymbol)

const AMOUNT_PATTERN = /^\d*(\.\d{0,2})?$/

function selectAmount(amt: number) {
  customText.value = ''
  emit('update:modelValue', amt)
}

function handleInput(e: Event) {
  const input = e.target as HTMLInputElement
  const val = input.value
  if (!AMOUNT_PATTERN.test(val)) {
    input.value = customText.value
    return
  }
  if (val === '') {
    customText.value = val
    emit('update:modelValue', null)
    return
  }
  const num = parseFloat(val)
  if (!isNaN(num) && num > 0) {
    if (props.max > 0 && num > props.max) {
      input.value = customText.value
      return
    }
    customText.value = val
    emit('update:modelValue', num)
  } else {
    customText.value = val
    emit('update:modelValue', null)
  }
}

watch(() => props.modelValue, (v) => {
  // Preserve decimal editing (e.g. 12.50); a preset occupies its own tile.
  if (v !== null && parseFloat(customText.value) !== v) {
    customText.value = filteredAmounts.value.includes(v) ? '' : String(v)
  }
})
</script>
