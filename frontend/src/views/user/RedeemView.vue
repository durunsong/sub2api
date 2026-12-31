<template>
  <AppLayout>
    <div class="mx-auto max-w-2xl space-y-6">
      <RechargeCampaignPanel v-if="!authStore.isSimpleMode" :key="authStore.user?.id" page="redeem" />
      <!-- Current Balance Card -->
      <div class="card overflow-hidden">
        <div class="bg-gradient-to-br from-primary-500 to-primary-600 px-6 py-8 text-center">
          <div
            class="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm"
          >
            <Icon name="creditCard" size="xl" class="text-white" />
          </div>
          <p class="text-sm font-medium text-primary-100">{{ t('redeem.currentBalance') }}</p>
          <p class="mt-2 text-4xl font-bold text-white">
            ${{ user?.balance?.toFixed(2) || '0.00' }}
          </p>
          <p class="mt-2 text-sm text-primary-100">
            {{ t('redeem.concurrency') }}: {{ user?.concurrency || 0 }} {{ t('redeem.requests') }}
          </p>
        </div>
      </div>

      <!-- Redeem Form -->
      <div class="card">
        <div class="p-6">
          <form @submit.prevent="handleRedeem" class="space-y-5">
            <div>
              <label for="code" class="input-label">
                {{ t('redeem.redeemCodeLabel') }}
              </label>
              <div class="relative mt-1">
                <div class="pointer-events-none absolute left-0 top-0 flex items-start pl-4 pt-3">
                  <Icon name="gift" size="md" class="text-gray-400 dark:text-dark-500" />
                </div>
                <textarea
                  id="code"
                  v-model="redeemCode"
                  rows="6"
                  :placeholder="t('redeem.redeemCodePlaceholder')"
                  :disabled="submitting"
                  class="input min-h-36 resize-y py-3 pl-12 font-mono leading-6"
                ></textarea>
              </div>
              <p class="input-hint">
                {{ t('redeem.redeemCodeHint') }}
              </p>
              <p v-if="parsedCodes.length > MAX_REDEEM_BATCH" class="input-error-text">
                {{ t('redeem.tooManyCodes', { max: MAX_REDEEM_BATCH }) }}
              </p>
              <p v-else-if="parsedCodes.length > 1" class="input-hint">
                {{ t('redeem.recognizedCount', { count: parsedCodes.length }) }}
              </p>
            </div>

            <button
              type="submit"
              :disabled="submitting || parsedCodes.length === 0 || parsedCodes.length > MAX_REDEEM_BATCH"
              class="btn btn-primary w-full py-3"
            >
              <svg
                v-if="submitting"
                class="-ml-1 mr-2 h-5 w-5 animate-spin"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  class="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  stroke-width="4"
                ></circle>
                <path
                  class="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                ></path>
              </svg>
              <Icon v-else name="checkCircle" size="md" class="mr-2" />
              {{
                submitting
                  ? redeemTotal > 1
                    ? t('redeem.redeemingProgress', { current: redeemCurrent, total: redeemTotal })
                    : t('redeem.redeeming')
                  : parsedCodes.length > 1
                    ? t('redeem.redeemButtonCount', { count: parsedCodes.length })
                    : t('redeem.redeemButton')
              }}
            </button>
          </form>
        </div>
      </div>

      <!-- Success Message -->
      <transition name="fade">
        <div
          v-if="redeemResult"
          class="card border-emerald-200 bg-emerald-50 dark:border-emerald-800/50 dark:bg-emerald-900/20"
        >
          <div class="p-6">
            <div class="flex items-start gap-4">
              <div
                class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-900/30"
              >
                <Icon name="checkCircle" size="md" class="text-emerald-600 dark:text-emerald-400" />
              </div>
              <div class="flex-1">
                <h3 class="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                  {{ t('redeem.redeemSuccess') }}
                </h3>
                <div class="mt-2 text-sm text-emerald-700 dark:text-emerald-400">
                  <p>{{ redeemResult.message }}</p>
                  <div class="mt-3 space-y-1">
                    <p v-if="redeemResult.type === 'balance'" class="font-medium">
                      {{ t('redeem.added') }}: ${{ redeemResult.value.toFixed(2) }}
                    </p>
                    <p v-else-if="redeemResult.type === 'concurrency'" class="font-medium">
                      {{ t('redeem.added') }}: {{ redeemResult.value }}
                      {{ t('redeem.concurrentRequests') }}
                    </p>
                    <p v-else-if="redeemResult.type === 'subscription' || redeemResult.type === 'reset_card'" class="font-medium">
                      {{ addedLabel(redeemResult) }}
                    </p>
                    <p v-if="redeemResult.group?.token_quota?.enabled">{{ t('tokenQuota.redeemHint') }}</p>
                    <p v-if="redeemResult.new_balance !== undefined">
                      {{ t('redeem.newBalance') }}:
                      <span class="font-semibold">${{ redeemResult.new_balance.toFixed(2) }}</span>
                    </p>
                    <p v-if="redeemResult.new_concurrency !== undefined">
                      {{ t('redeem.newConcurrency') }}:
                      <span class="font-semibold"
                        >{{ redeemResult.new_concurrency }} {{ t('redeem.requests') }}</span
                      >
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </transition>

      <div v-if="batchOutcomes.length" class="card">
        <div class="p-6">
          <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
            {{
              batchSuccessCount > 0 && batchFailedCount + batchSkippedCount > 0
                ? t('redeem.batchPartialSuccess')
                : batchSuccessCount > 0
                  ? t('redeem.batchAllSuccess')
                  : t('redeem.redeemFailed')
            }}
          </h3>
          <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">
            {{ t('redeem.batchSummary', { success: batchSuccessCount, failed: batchFailedCount }) }}
          </p>
          <p v-if="batchSkippedCount" class="mt-1 text-sm text-amber-700 dark:text-amber-300">
            {{ t('redeem.batchStopped') }}
          </p>
          <ul class="mt-4 space-y-2">
            <li
              v-for="item in batchOutcomes"
              :key="item.code"
              class="rounded-xl px-4 py-3 text-sm"
              :class="
                item.status === 'success'
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300'
                  : item.status === 'failed'
                    ? 'bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-300'
                    : 'bg-gray-50 text-gray-600 dark:bg-dark-800 dark:text-gray-300'
              "
            >
              <p class="break-all font-mono text-xs">{{ item.code }}</p>
              <p v-if="item.status === 'skipped' || item.message" class="mt-1">
                {{ item.status === 'skipped' ? t('redeem.notAttempted') : item.message }}
              </p>
              <p v-if="item.result" class="mt-1 font-medium">{{ addedLabel(item.result) }}</p>
            </li>
          </ul>
        </div>
      </div>

      <!-- Error Message -->
      <transition name="fade">
        <div
          v-if="errorMessage"
          class="card border-red-200 bg-red-50 dark:border-red-800/50 dark:bg-red-900/20"
        >
          <div class="p-6">
            <div class="flex items-start gap-4">
              <div
                class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/30"
              >
                <Icon
                  name="exclamationCircle"
                  size="md"
                  class="text-red-600 dark:text-red-400"
                />
              </div>
              <div class="flex-1">
                <h3 class="text-sm font-semibold text-red-800 dark:text-red-300">
                  {{ t('redeem.redeemFailed') }}
                </h3>
                <p class="mt-2 text-sm text-red-700 dark:text-red-400">
                  {{ errorMessage }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </transition>

      <!-- Information Card -->
      <div
        class="card border-primary-200 bg-primary-50 dark:border-primary-800/50 dark:bg-primary-900/20"
      >
        <div class="p-6">
          <div class="flex items-start gap-4">
            <div
              class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-primary-100 dark:bg-primary-900/30"
            >
              <Icon name="infoCircle" size="md" class="text-primary-600 dark:text-primary-400" />
            </div>
            <div class="flex-1">
              <h3 class="text-sm font-semibold text-primary-800 dark:text-primary-300">
                {{ t('redeem.aboutCodes') }}
              </h3>
              <ul
                class="mt-2 list-inside list-disc space-y-1 text-sm text-primary-700 dark:text-primary-400"
              >
                <li>{{ t('redeem.codeRule1') }}</li>
                <li>{{ t('redeem.codeRule2') }}</li>
                <li>
                  {{ t('redeem.codeRule3') }}
                  <span
                    v-if="contactInfo"
                    class="ml-1.5 inline-flex items-center rounded-md bg-primary-200/50 px-2 py-0.5 text-xs font-medium text-primary-800 dark:bg-primary-800/40 dark:text-primary-200"
                  >
                    {{ contactInfo }}
                  </span>
                </li>
                <li>{{ t('redeem.codeRule4') }}</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <!-- Recent Activity -->
      <div class="card">
        <div class="border-b border-gray-100 px-6 py-4 dark:border-dark-700">
          <h2 class="text-lg font-semibold text-gray-900 dark:text-white">
            {{ t('redeem.recentActivity') }}
          </h2>
        </div>
        <div class="p-6">
          <!-- Loading State -->
          <div v-if="loadingHistory" class="flex items-center justify-center py-8">
            <svg class="h-6 w-6 animate-spin text-primary-500" fill="none" viewBox="0 0 24 24">
              <circle
                class="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                stroke-width="4"
              ></circle>
              <path
                class="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              ></path>
            </svg>
          </div>

          <!-- History List -->
          <div v-else-if="history.length > 0" class="space-y-3">
            <div
              v-for="item in history"
              :key="item.id"
              class="flex items-center justify-between rounded-xl bg-gray-50 p-4 dark:bg-dark-800"
            >
              <div class="flex items-center gap-4">
                <div
                  :class="[
                    'flex h-10 w-10 items-center justify-center rounded-xl',
                    isBalanceType(item.type)
                      ? item.value >= 0
                        ? 'bg-emerald-100 dark:bg-emerald-900/30'
                        : 'bg-red-100 dark:bg-red-900/30'
                      : isSubscriptionType(item.type)
                        ? 'bg-purple-100 dark:bg-purple-900/30'
                        : item.value >= 0
                          ? 'bg-blue-100 dark:bg-blue-900/30'
                          : 'bg-orange-100 dark:bg-orange-900/30'
                  ]"
                >
                  <!-- 余额类型图标 -->
                  <Icon
                    v-if="isBalanceType(item.type)"
                    name="dollar"
                    size="md"
                    :class="
                      item.value >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    "
                  />
                  <!-- 订阅类型图标 -->
                  <Icon
                    v-else-if="isSubscriptionType(item.type)"
                    name="badge"
                    size="md"
                    class="text-purple-600 dark:text-purple-400"
                  />
                  <!-- 并发类型图标 -->
                  <Icon
                    v-else
                    name="bolt"
                    size="md"
                    :class="
                      item.value >= 0
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-orange-600 dark:text-orange-400'
                    "
                  />
                </div>
                <div>
                  <p class="text-sm font-medium text-gray-900 dark:text-white">
                    {{ getHistoryItemTitle(item) }}
                  </p>
                  <p class="text-xs text-gray-500 dark:text-dark-400">
                    {{ formatDateTime(item.used_at) }}
                  </p>
                </div>
              </div>
              <div class="text-right">
                <p
                  :class="[
                    'text-sm font-semibold',
                    isBalanceType(item.type)
                      ? item.value >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                      : isSubscriptionType(item.type)
                        ? 'text-purple-600 dark:text-purple-400'
                        : item.value >= 0
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-orange-600 dark:text-orange-400'
                  ]"
                >
                  {{ formatHistoryValue(item) }}
                </p>
                <p
                  v-if="!isAdminAdjustment(item.type)"
                  class="font-mono text-xs text-gray-400 dark:text-dark-500"
                >
                  {{ item.code.slice(0, 8) }}...
                </p>
                <p v-else class="text-xs text-gray-400 dark:text-dark-500">
                  {{ t('redeem.adminAdjustment') }}
                </p>
                <!-- Display notes for admin adjustments -->
                <p
                  v-if="item.notes"
                  class="mt-1 text-xs text-gray-500 dark:text-dark-400 italic max-w-[200px] truncate"
                  :title="item.notes"
                >
                  {{ item.notes }}
                </p>
              </div>
            </div>
          </div>

          <!-- Empty State -->
          <div v-else class="empty-state py-8">
            <div
              class="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-100 dark:bg-dark-800"
            >
              <Icon name="clock" size="xl" class="text-gray-400 dark:text-dark-500" />
            </div>
            <p class="text-sm text-gray-500 dark:text-dark-400">
              {{ t('redeem.historyWillAppear') }}
            </p>
          </div>
          <div class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span>{{ t('common.total') }}: {{ historyTotal }} {{ t('pagination.results') }}</span>
            <label>
              {{ t('pagination.perPage') }}
              <select
                v-model="historyPageSize"
                class="input w-20"
                :disabled="loadingHistory || submitting"
                @change="fetchHistory(1)"
              >
                <option v-for="size in [20, 50, 100]" :key="size" :value="size">{{ size }}</option>
              </select>
            </label>
            <button
              class="btn btn-secondary"
              :disabled="loadingHistory || submitting || historyPage <= 1"
              @click="fetchHistory(historyPage - 1)"
            >{{ t('pagination.previous') }}</button>
            <button
              class="btn btn-secondary"
              :disabled="loadingHistory || submitting || historyPage * historyPageSize >= historyTotal"
              @click="fetchHistory(historyPage + 1)"
            >{{ t('pagination.next') }}</button>
          </div>
        </div>
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { groupDisplayLabel } from '@/utils/groupDisplay'
import { formatQuotaTokens } from '@/utils/tokenQuota'
import type { RedeemResult } from '@/api/redeem'
import { ref, computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { redeemAPI, authAPI, type RedeemHistoryItem } from '@/api'
import AppLayout from '@/components/layout/AppLayout.vue'
import RechargeCampaignPanel from '@/components/payment/RechargeCampaignPanel.vue'
import Icon from '@/components/icons/Icon.vue'
import { formatDateTime } from '@/utils/format'
import { MAX_REDEEM_BATCH, parseRedeemCodes } from './redeemCodes'

const { t } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()
const subscriptionStore = useSubscriptionStore()

const user = computed(() => authStore.user)


type BatchOutcome = {
  code: string
  status: 'success' | 'failed' | 'skipped'
  message: string
  result?: RedeemResult
}

const redeemCode = ref('')
const submitting = ref(false)
const redeemResult = ref<RedeemResult | null>(null)
const errorMessage = ref('')
const batchOutcomes = ref<BatchOutcome[]>([])
const redeemTotal = ref(0)
const redeemCurrent = ref(0)
const parsedCodes = computed(() => parseRedeemCodes(redeemCode.value))
const batchSuccessCount = computed(() => batchOutcomes.value.filter((item) => item.status === 'success').length)
const batchFailedCount = computed(() => batchOutcomes.value.filter((item) => item.status === 'failed').length)
const batchSkippedCount = computed(() => batchOutcomes.value.filter((item) => item.status === 'skipped').length)

// History data
const history = ref<RedeemHistoryItem[]>([])
const loadingHistory = ref(false)
const historyPage = ref(1)
const historyPageSize = ref(20)
const historyTotal = ref(0)
let historyRequest = 0
let loadedHistoryPageSize = 20
const contactInfo = ref('')
let redeemGeneration = 0

// Helper functions for history display
const isBalanceType = (type: string) => {
  return type === 'balance' || type === 'admin_balance'
}

const isSubscriptionType = (type: string) => {
  return type === 'subscription' || type === 'reset_card'
}

const isAdminAdjustment = (type: string) => {
  return type === 'admin_balance' || type === 'admin_concurrency'
}

const getHistoryItemTitle = (item: RedeemHistoryItem) => {
  if (item.type === 'balance') {
    return t('redeem.balanceAddedRedeem')
  } else if (item.type === 'admin_balance') {
    return item.value >= 0 ? t('redeem.balanceAddedAdmin') : t('redeem.balanceDeductedAdmin')
  } else if (item.type === 'concurrency') {
    return t('redeem.concurrencyAddedRedeem')
  } else if (item.type === 'admin_concurrency') {
    return item.value >= 0 ? t('redeem.concurrencyAddedAdmin') : t('redeem.concurrencyReducedAdmin')
  } else if (item.type === 'subscription') {
    return t('redeem.subscriptionAssigned')
  } else if (item.type === 'reset_card') {
    return t('redeem.resetCardAssigned')
  }
  return t('common.unknown')
}

const formatHistoryValue = (item: RedeemHistoryItem) => {
  if (isBalanceType(item.type)) {
    const sign = item.value >= 0 ? '+' : ''
    return `${sign}$${item.value.toFixed(2)}`
  } else if (isSubscriptionType(item.type)) {
    const groupName = groupDisplayLabel(item.group?.name || '', item.group?.display_multiplier)
    if (item.group?.token_quota?.enabled) {
      return `${formatQuotaTokens(item.value)} ${t('tokenQuota.baselineTokens')} · ${t('tokenQuota.permanent')} - ${groupName}`
    }
    const days = item.validity_days || Math.round(item.value)
    return groupName ? `${days}${t('redeem.days')} - ${groupName}` : `${days}${t('redeem.days')}`
  } else {
    const sign = item.value >= 0 ? '+' : ''
    return `${sign}${item.value} ${t('redeem.requests')}`
  }
}

const fetchHistory = async (page = 1) => {
  const request = ++historyRequest
  const pageSize = historyPageSize.value
  loadingHistory.value = true
  try {
    const result = await redeemAPI.getHistory(page, pageSize)
    if (request !== historyRequest) return
    history.value = result.items
    historyTotal.value = result.total
    historyPage.value = page
    historyPageSize.value = pageSize
    loadedHistoryPageSize = pageSize
  } catch (error) {
    if (request !== historyRequest) return
    historyPageSize.value = loadedHistoryPageSize
    appStore.showError(t('redeem.historyLoadFailed'))
    console.error('Failed to fetch history:', error)
  } finally {
    if (request === historyRequest) loadingHistory.value = false
  }
}

const redeemErrorText = (error: any) => {
  const message = error?.message || error?.response?.data?.message || error?.response?.data?.detail
  return typeof message === 'string' && message.trim() ? message : t('redeem.failedToRedeem')
}

const shouldStopBatch = (error: any) => {
  if (error?.reason === 'REDEEM_RATE_LIMITED') return true
  const status = typeof error?.status === 'number' ? error.status : error?.response?.status
  return status === 429 || status === 401 || status === 0 || (typeof status === 'number' && status >= 500)
}

const addedLabel = (result: RedeemResult) => {
  if (result.type === 'balance' && typeof result.value === 'number') {
    return `${t('redeem.added')}: $${result.value.toFixed(2)}`
  }
  if (result.type === 'concurrency' && typeof result.value === 'number') {
    return `${t('redeem.added')}: ${result.value} ${t('redeem.concurrentRequests')}`
  }
  if (result.type === 'subscription' || result.type === 'reset_card') {
    const name = groupDisplayLabel(result.group_name || result.group?.name || '', result.group?.display_multiplier)
    const days = result.group?.token_quota?.enabled
      ? `${formatQuotaTokens(result.value)} ${t('tokenQuota.baselineTokens')} · ${t('tokenQuota.permanent')}`
      : result.validity_days ? t('redeem.subscriptionDays', { days: result.validity_days }) : ''
    return result.type === 'reset_card'
      ? [t('redeem.resetCardAssigned'), name ? `- ${name}` : '', days].filter(Boolean).join(' ')
      : [t('redeem.subscriptionAssigned'), name ? `- ${name}` : '', days].filter(Boolean).join(' ')
  }
  return result.message || t('redeem.codeRedeemSuccess')
}

const handleRedeem = async () => {
  if (submitting.value) return
  const codes = parsedCodes.value
  if (codes.length === 0) {
    appStore.showError(t('redeem.pleaseEnterCode'))
    return
  }
  if (codes.length > MAX_REDEEM_BATCH) {
    appStore.showError(t('redeem.tooManyCodes', { max: MAX_REDEEM_BATCH }))
    return
  }

  const generation = ++redeemGeneration
  submitting.value = true
  errorMessage.value = ''
  redeemResult.value = null
  batchOutcomes.value = []
  redeemTotal.value = codes.length
  redeemCurrent.value = 0

  const outcomes: BatchOutcome[] = []
  try {
    for (let index = 0; index < codes.length; index += 1) {
      if (generation !== redeemGeneration) return
      const code = codes[index]
      redeemCurrent.value = index + 1
      try {
        const result = await redeemAPI.redeem(code)
        if (generation !== redeemGeneration) return
        outcomes.push({ code, status: 'success', message: result.message || t('redeem.codeRedeemSuccess'), result })
      } catch (error: any) {
        if (generation !== redeemGeneration) return
        outcomes.push({ code, status: 'failed', message: redeemErrorText(error) })
        if (codes.length > 1 && shouldStopBatch(error)) {
          for (const rest of codes.slice(index + 1)) {
            outcomes.push({ code: rest, status: 'skipped', message: t('redeem.batchStopped') })
          }
          break
        }
      }
    }
    if (generation !== redeemGeneration) return

    const successes = outcomes.filter((item) => item.status === 'success')
    const unfinished = outcomes.filter((item) => item.status !== 'success')
    if (codes.length === 1) {
      const only = outcomes[0]
      if (only?.status === 'success' && only.result) {
        redeemResult.value = only.result
        redeemCode.value = ''
        appStore.showSuccess(t('redeem.codeRedeemSuccess'))
      } else {
        errorMessage.value = only?.message || t('redeem.failedToRedeem')
        appStore.showError(t('redeem.redeemFailed'))
      }
    } else {
      batchOutcomes.value = outcomes
      if (unfinished.length === 0) {
        redeemCode.value = ''
        appStore.showSuccess(t('redeem.batchAllSuccess'))
      } else {
        redeemCode.value = unfinished.map((item) => item.code).join('\n')
        if (successes.length > 0) appStore.showWarning(t('redeem.batchPartialSuccess'))
        else appStore.showError(t('redeem.redeemFailed'))
      }
    }

    if (successes.length > 0) {
      try {
        await authStore.refreshUser()
      } catch (error) {
        console.error('Failed to refresh user after redeem:', error)
        appStore.showWarning(t('redeem.userRefreshFailed'))
      }
      if (successes.some((item) => item.result?.type === 'subscription' || item.result?.type === 'reset_card')) {
        try {
          await subscriptionStore.fetchActiveSubscriptions(true)
        } catch (error) {
          console.error('Failed to refresh subscriptions after redeem:', error)
          appStore.showWarning(t('redeem.subscriptionRefreshFailed'))
        }
      }
      await fetchHistory()
    }
  } finally {
    if (generation === redeemGeneration) {
      submitting.value = false
      redeemTotal.value = 0
      redeemCurrent.value = 0
    }
  }
}

onBeforeUnmount(() => {
  redeemGeneration += 1
})

onMounted(async () => {
  fetchHistory()
  try {
    const settings = await authAPI.getPublicSettings()
    contactInfo.value = settings.contact_info || ''
  } catch (error) {
    console.error('Failed to load contact info:', error)
  }
})
</script>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: all 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
