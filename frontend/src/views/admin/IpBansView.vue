<template>
  <AppLayout>
    <SignupRecords v-model="signupTab" />
    <TablePageLayout v-if="signupTab === 'rules'">
      <template #filters>
        <div class="flex flex-wrap items-center gap-3">
          <div class="w-full sm:min-w-48 sm:max-w-80 sm:flex-1">
            <input
              v-model="searchQuery"
              type="text"
              class="input"
              :placeholder="t('admin.ipBans.searchPlaceholder')"
              @input="handleSearch"
            />
          </div>
          <Select
            v-model="filters.rule_type"
            :options="filterRuleTypeOptions"
            class="min-w-0 flex-1 sm:w-44 sm:flex-none"
            :aria-label="t('admin.ipBans.ruleType')"
            @change="reloadFromFirstPage"
          />
          <Select
            v-model="filters.status"
            :options="filterStatusOptions"
            class="min-w-0 flex-1 sm:w-48 sm:flex-none"
            :aria-label="t('admin.ipBans.status')"
            @change="reloadFromFirstPage"
          />
          <div class="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:flex-auto sm:flex-nowrap">
            <button
              class="btn btn-secondary"
              :disabled="loading"
              :title="t('common.refresh')"
              @click="loadBans"
            >
              <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
            </button>
            <button
              class="btn btn-secondary whitespace-nowrap"
              aria-haspopup="dialog"
              :disabled="loadingLimit"
              @click="openRegistrationLimit"
            >
              <Icon :name="loadingLimit ? 'refresh' : 'shield'" size="md" class="mr-1" :class="{ 'animate-spin': loadingLimit }" />
              {{ t('admin.ipBans.registrationLimit') }}
            </button>
            <button class="btn btn-primary whitespace-nowrap" @click="openCreateDialog">
              <Icon name="plus" size="md" class="mr-1" />
              {{ t('admin.ipBans.createRule') }}
            </button>
          </div>
        </div>
      </template>

      <template #table>
        <DataTable
          :columns="columns"
          :data="bans"
          :loading="loading"
          :server-side-sort="true"
          default-sort-key="created_at"
          default-sort-order="desc"
          @sort="handleSort"
        >
          <template #cell-rule_type="{ row }">
            <span class="badge badge-gray">{{ getRuleTypeLabel(row.rule_type) }}</span>
          </template>

          <template #cell-pattern="{ value, row }">
            <code class="rounded bg-gray-100 px-2 py-1 font-mono text-sm text-gray-900 dark:bg-dark-700 dark:text-gray-100">
              {{ value }}
            </code>
            <div
              v-if="row.ua_pattern"
              class="mt-1 font-mono text-xs text-gray-500 dark:text-dark-400"
            >
              UA: {{ row.ua_pattern }}
            </div>
          </template>

          <template #cell-status="{ row }">
            <div class="flex flex-col gap-1">
              <span :class="['badge', getStatusClass(row)]">
                {{ getStatusLabel(row) }}
              </span>
              <span v-if="isExpired(row)" class="text-xs text-red-500">
                {{ t('admin.ipBans.expired') }}
              </span>
            </div>
          </template>

          <template #cell-source="{ value }">
            <span v-if="value === 'admin_login_failure'" class="badge badge-warning">
              {{ t('admin.ipBans.autoAdminLogin') }}
            </span>
            <span v-else>{{ value === 'manual' ? t('admin.ipBans.manualSource') : value }}</span>
          </template>

          <template #cell-reason="{ value, row }">
            <span class="text-sm text-gray-700 dark:text-gray-300">
              {{ row.source === 'admin_login_failure' && value === 'Automatic ban: invalid credentials for an account containing admin'
                ? t('admin.ipBans.autoAdminLoginReason') : (value || '-') }}
            </span>
          </template>

          <template #cell-hit_count="{ value }">
            <span class="font-mono text-sm text-gray-700 dark:text-gray-300">
              {{ formatCompactNumber(value) }}
            </span>
          </template>

          <template #cell-last_hit_at="{ value }">
            <span class="text-sm text-gray-500 dark:text-dark-400">
              {{ value ? formatDateTime(value) : t('admin.ipBans.neverHit') }}
            </span>
          </template>

          <template #cell-expires_at="{ value }">
            <span class="text-sm text-gray-500 dark:text-dark-400">
              {{ value ? formatDateTime(value) : t('admin.ipBans.permanent') }}
            </span>
          </template>

          <template #cell-created_at="{ value }">
            <span class="text-sm text-gray-500 dark:text-dark-400">
              {{ formatDateTime(value) }}
            </span>
          </template>

          <template #cell-actions="{ row }">
            <div class="flex items-center space-x-1">
              <button
                class="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-900/20 dark:hover:text-blue-400"
                :title="t('common.edit')"
                @click="openEditDialog(row)"
              >
                <Icon name="edit" size="sm" />
              </button>
              <button
                class="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-900/20 dark:hover:text-amber-400"
                :title="row.status === 'active' ? t('admin.ipBans.disable') : t('admin.ipBans.enable')"
                @click="toggleStatus(row)"
              >
                <Icon :name="row.status === 'active' ? 'ban' : 'check'" size="sm" />
              </button>
              <button
                class="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20 dark:hover:text-red-400"
                :title="t('common.delete')"
                @click="openDeleteDialog(row)"
              >
                <Icon name="trash" size="sm" />
              </button>
            </div>
          </template>
        </DataTable>
      </template>

      <template #pagination>
        <Pagination
          v-if="pagination.total > 0"
          :page="pagination.page"
          :total="pagination.total"
          :page-size="pagination.page_size"
          @update:page="handlePageChange"
          @update:pageSize="handlePageSizeChange"
        />
      </template>
    </TablePageLayout>

    <BaseDialog
      :show="limit !== null"
      :title="t('admin.ipBans.registrationLimit')"
      width="narrow"
      @close="closeRegistrationLimit"
    >
      <form v-if="limit" id="registration-limit-form" class="space-y-5" @submit.prevent="saveRegistrationLimit">
        <div class="flex items-center justify-between gap-4">
          <span id="limit-label" class="text-sm font-medium text-gray-900 dark:text-gray-100">
            {{ t('admin.ipBans.limitEnabled') }}
          </span>
          <Toggle v-model="limit.enabled" aria-labelledby="limit-label" :disabled="savingLimit" />
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="input-label" for="limit-hours">{{ t('admin.ipBans.limitHours') }}</label>
            <input
              id="limit-hours" v-model.number="limit.window_hours" type="number" class="input"
              required min="1" max="720" step="1" :disabled="savingLimit"
            />
          </div>
          <div>
            <label class="input-label" for="limit-accounts">{{ t('admin.ipBans.limitAccounts') }}</label>
            <input
              id="limit-accounts" v-model.number="limit.max_accounts" type="number" class="input"
              required min="1" max="10000" step="1" :disabled="savingLimit"
            />
          </div>
        </div>
        <p v-if="!validLimit" role="alert" class="text-sm text-red-600 dark:text-red-400">
          {{ t('admin.ipBans.limitInvalid') }}
        </p>
        <div class="space-y-2 text-sm leading-6 text-gray-600 dark:text-gray-300">
          <p>{{ t('admin.ipBans.limitHelp') }}</p>
          <p>{{ t('admin.ipBans.limitNotice') }}</p>
        </div>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button type="button" class="btn btn-secondary" :disabled="savingLimit" @click="closeRegistrationLimit">
            {{ t('common.cancel') }}
          </button>
          <button type="submit" form="registration-limit-form" class="btn btn-primary" :disabled="savingLimit || !validLimit">
            {{ savingLimit ? t('common.saving') : t('common.save') }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <BaseDialog
      :show="showFormDialog"
      :title="editingBan ? t('admin.ipBans.editRule') : t('admin.ipBans.createRule')"
      width="normal"
      @close="closeFormDialog"
    >
      <form id="ip-ban-form" class="space-y-4" @submit.prevent="submitForm">
        <div v-if="!editingBan">
          <label class="input-label">{{ t('admin.ipBans.ruleType') }}</label>
          <Select v-model="form.rule_type" :options="ruleTypeOptions" />
        </div>
        <div v-else>
          <label class="input-label">{{ t('admin.ipBans.ruleType') }}</label>
          <div class="text-sm text-gray-700 dark:text-gray-300">{{ getRuleTypeLabel(form.rule_type) }}</div>
        </div>
        <div>
          <label class="input-label">{{ patternFieldLabel }}</label>
          <input
            v-model="form.pattern"
            type="text"
            required
            class="input font-mono"
            :placeholder="patternFieldPlaceholder"
          />
          <p class="mt-1 text-xs text-gray-500 dark:text-dark-400">
            {{ patternFieldHelp }}
          </p>
        </div>
        <div v-if="showUAPatternField">
          <label class="input-label">{{ t('admin.ipBans.uaPattern') }}</label>
          <input
            v-model="form.ua_pattern"
            type="text"
            required
            class="input font-mono"
            :placeholder="t('admin.ipBans.uaPatternPlaceholder')"
          />
          <p class="mt-1 text-xs text-gray-500 dark:text-dark-400">
            {{ t('admin.ipBans.uaPatternHelp') }}
          </p>
        </div>
        <div v-if="editingBan">
          <label class="input-label">{{ t('admin.ipBans.status') }}</label>
          <Select v-model="form.status" :options="statusOptions" />
        </div>
        <div>
          <label class="input-label">
            {{ t('admin.ipBans.expiresAt') }}
            <span class="ml-1 text-xs font-normal text-gray-400">({{ t('common.optional') }})</span>
          </label>
          <input v-model="form.expires_at_str" type="datetime-local" class="input" />
        </div>
        <div>
          <label class="input-label">
            {{ t('admin.ipBans.reason') }}
            <span class="ml-1 text-xs font-normal text-gray-400">({{ t('common.optional') }})</span>
          </label>
          <textarea
            v-model="form.reason"
            rows="3"
            class="input"
            :placeholder="t('admin.ipBans.reasonPlaceholder')"
          ></textarea>
        </div>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button type="button" class="btn btn-secondary" @click="closeFormDialog">
            {{ t('common.cancel') }}
          </button>
          <button type="submit" form="ip-ban-form" class="btn btn-primary" :disabled="submitting">
            {{ submitting ? t('common.saving') : t('common.save') }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <ConfirmDialog
      :show="showDeleteDialog"
      :title="t('admin.ipBans.deleteRule')"
      :message="t('admin.ipBans.deleteConfirm')"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      danger
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { RegistrationLimit } from '@/api/admin/ipBans'
import SignupRecords from '@/components/admin/SignupRecords.vue'
import Toggle from '@/components/common/Toggle.vue'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import { useAppStore } from '@/stores/app'
import type { AccessBanRuleType, IPBan, IPBanStatus } from '@/types'
import { formatCompactNumber, formatDateTime, parseDateTimeLocalInput } from '@/utils/format'
import type { Column } from '@/components/common/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'

const signupTab = ref('rules')
const { t } = useI18n()
const appStore = useAppStore()

const bans = ref<IPBan[]>([])
const loading = ref(false)
const submitting = ref(false)
const searchQuery = ref('')
const editingBan = ref<IPBan | null>(null)
const deletingBan = ref<IPBan | null>(null)
const showFormDialog = ref(false)
const showDeleteDialog = ref(false)

const limit = ref<RegistrationLimit | null>(null)
const loadingLimit = ref(false)
const savingLimit = ref(false)
const validLimit = computed(() => {
  if (!limit.value) return false
  const { window_hours: hours, max_accounts: accounts } = limit.value
  return Number.isInteger(hours) && hours >= 1 && hours <= 720 &&
    Number.isInteger(accounts) && accounts >= 1 && accounts <= 10000
})

async function openRegistrationLimit() {
  loadingLimit.value = true
  try {
    limit.value = await adminAPI.ipBans.getRegistrationLimit()
  } catch {
    appStore.showError(t('admin.ipBans.limitLoadFailed'))
  } finally {
    loadingLimit.value = false
  }
}

function closeRegistrationLimit() {
  if (!savingLimit.value) limit.value = null
}

async function saveRegistrationLimit() {
  if (!limit.value || !validLimit.value || savingLimit.value) return
  savingLimit.value = true
  try {
    await adminAPI.ipBans.updateRegistrationLimit(limit.value)
    limit.value = null
    appStore.showSuccess(t('admin.ipBans.limitSaved'))
  } catch {
    appStore.showError(t('admin.ipBans.limitSaveFailed'))
  } finally {
    savingLimit.value = false
  }
}

const filters = reactive({ status: '', rule_type: '' })
const pagination = reactive({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0
})
const sortState = reactive({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc'
})
const form = reactive({
  rule_type: 'ip' as AccessBanRuleType,
  pattern: '',
  ua_pattern: '',
  status: 'active' as IPBanStatus,
  expires_at_str: '',
  reason: ''
})

const filterRuleTypeOptions = computed(() => [
  { value: '', label: t('admin.ipBans.allRuleTypes') },
  { value: 'ip', label: t('admin.ipBans.ruleTypes.ip') },
  { value: 'ua', label: t('admin.ipBans.ruleTypes.ua') },
  { value: 'ip_ua', label: t('admin.ipBans.ruleTypes.ip_ua') },
  { value: 'email_suffix', label: t('admin.ipBans.ruleTypes.email_suffix') },
  { value: 'email_regex', label: t('admin.ipBans.ruleTypes.email_regex') }
])

const ruleTypeOptions = computed(() => filterRuleTypeOptions.value.filter((item) => item.value !== ''))

const showUAPatternField = computed(() => form.rule_type === 'ip_ua')

const patternFieldLabel = computed(() => {
  switch (form.rule_type) {
    case 'ua':
      return t('admin.ipBans.uaPattern')
    case 'email_suffix':
      return t('admin.ipBans.emailSuffix')
    case 'email_regex':
      return t('admin.ipBans.emailRegex')
    case 'ip_ua':
      return t('admin.ipBans.pattern')
    default:
      return t('admin.ipBans.pattern')
  }
})

const patternFieldPlaceholder = computed(() => {
  switch (form.rule_type) {
    case 'ua':
      return t('admin.ipBans.uaPatternPlaceholder')
    case 'email_suffix':
      return t('admin.ipBans.emailSuffixPlaceholder')
    case 'email_regex':
      return t('admin.ipBans.emailRegexPlaceholder')
    case 'ip_ua':
      return t('admin.ipBans.patternPlaceholder')
    default:
      return t('admin.ipBans.patternPlaceholder')
  }
})

const patternFieldHelp = computed(() => {
  switch (form.rule_type) {
    case 'ua':
      return t('admin.ipBans.uaPatternHelp')
    case 'email_suffix':
      return t('admin.ipBans.emailSuffixHelp')
    case 'email_regex':
      return t('admin.ipBans.emailRegexHelp')
    case 'ip_ua':
      return t('admin.ipBans.ipUaHelp')
    default:
      return t('admin.ipBans.patternHelp')
  }
})

const filterStatusOptions = computed(() => [
  { value: '', label: t('admin.ipBans.allStatus') },
  { value: 'effective', label: t('admin.ipBans.statusEffective') },
  { value: 'active', label: t('admin.ipBans.statusActive') },
  { value: 'inactive', label: t('admin.ipBans.statusInactive') }
])

const statusOptions = computed(() => [
  { value: 'active', label: t('admin.ipBans.statusActive') },
  { value: 'inactive', label: t('admin.ipBans.statusInactive') }
])

const columns = computed<Column[]>(() => [
  { key: 'rule_type', label: t('admin.ipBans.columns.ruleType') },
  { key: 'pattern', label: t('admin.ipBans.columns.pattern'), sortable: true },
  { key: 'status', label: t('admin.ipBans.columns.status'), sortable: true },
  { key: 'reason', label: t('admin.ipBans.columns.reason') },
  { key: 'source', label: t('admin.ipBans.columns.source') },
  { key: 'hit_count', label: t('admin.ipBans.columns.hitCount'), sortable: true },
  { key: 'last_hit_at', label: t('admin.ipBans.columns.lastHitAt'), sortable: true },
  { key: 'expires_at', label: t('admin.ipBans.columns.expiresAt'), sortable: true },
  { key: 'created_at', label: t('admin.ipBans.columns.createdAt'), sortable: true },
  { key: 'actions', label: t('admin.ipBans.columns.actions') }
])

let abortController: AbortController | null = null
let searchTimeout: ReturnType<typeof setTimeout>

const loadBans = async () => {
  abortController?.abort()
  const currentController = new AbortController()
  abortController = currentController
  loading.value = true
  try {
    const response = await adminAPI.ipBans.list(
      pagination.page,
      pagination.page_size,
      {
        status: filters.status || undefined,
        rule_type: filters.rule_type || undefined,
        search: searchQuery.value || undefined,
        sort_by: sortState.sort_by,
        sort_order: sortState.sort_order
      },
      { signal: currentController.signal }
    )
    if (currentController.signal.aborted || abortController !== currentController) return
    bans.value = response.items
    pagination.total = response.total
  } catch (error: any) {
    if (
      currentController.signal.aborted ||
      abortController !== currentController ||
      error?.name === 'AbortError' ||
      error?.code === 'ERR_CANCELED'
    ) {
      return
    }
    appStore.showError(t('admin.ipBans.failedToLoad'))
  } finally {
    if (abortController === currentController) {
      loading.value = false
      abortController = null
    }
  }
}

const handleSearch = () => {
  clearTimeout(searchTimeout)
  searchTimeout = setTimeout(reloadFromFirstPage, 300)
}

const reloadFromFirstPage = () => {
  pagination.page = 1
  loadBans()
}

const handlePageChange = (page: number) => {
  pagination.page = page
  loadBans()
}

const handlePageSizeChange = (pageSize: number) => {
  pagination.page_size = pageSize
  reloadFromFirstPage()
}

const handleSort = (key: string, order: 'asc' | 'desc') => {
  sortState.sort_by = key
  sortState.sort_order = order
  reloadFromFirstPage()
}

const openCreateDialog = () => {
  editingBan.value = null
  resetForm()
  showFormDialog.value = true
}

const openEditDialog = (ban: IPBan) => {
  editingBan.value = ban
  form.rule_type = ban.rule_type || 'ip'
  form.pattern = ban.pattern
  form.ua_pattern = ban.ua_pattern || ''
  form.status = ban.status
  form.reason = ban.reason || ''
  form.expires_at_str = ban.expires_at ? toDateTimeLocal(ban.expires_at) : ''
  showFormDialog.value = true
}

const closeFormDialog = () => {
  showFormDialog.value = false
  editingBan.value = null
  resetForm()
}

const resetForm = () => {
  form.rule_type = 'ip'
  form.pattern = ''
  form.ua_pattern = ''
  form.status = 'active'
  form.expires_at_str = ''
  form.reason = ''
}

const submitForm = async () => {
  submitting.value = true
  try {
    const expiresAt = parseDateTimeLocalInput(form.expires_at_str)
    if (editingBan.value) {
      await adminAPI.ipBans.update(editingBan.value.id, {
        pattern: form.pattern,
        ua_pattern: form.ua_pattern || undefined,
        status: form.status,
        reason: form.reason || '',
        expires_at: expiresAt ?? 0
      })
      appStore.showSuccess(t('admin.ipBans.ruleUpdated'))
    } else {
      await adminAPI.ipBans.create({
        rule_type: form.rule_type,
        pattern: form.pattern,
        ua_pattern: form.ua_pattern || undefined,
        reason: form.reason || undefined,
        expires_at: expiresAt
      })
      appStore.showSuccess(t('admin.ipBans.ruleCreated'))
    }
    closeFormDialog()
    loadBans()
  } catch (error: any) {
    appStore.showError(getErrorMessage(error, editingBan.value ? t('admin.ipBans.failedToUpdate') : t('admin.ipBans.failedToCreate')))
  } finally {
    submitting.value = false
  }
}

const toggleStatus = async (ban: IPBan) => {
  const nextStatus: IPBanStatus = ban.status === 'active' ? 'inactive' : 'active'
  try {
    await adminAPI.ipBans.update(ban.id, { status: nextStatus })
    appStore.showSuccess(nextStatus === 'active' ? t('admin.ipBans.ruleEnabled') : t('admin.ipBans.ruleDisabled'))
    loadBans()
  } catch (error: any) {
    appStore.showError(getErrorMessage(error, t('admin.ipBans.failedToUpdate')))
  }
}

const openDeleteDialog = (ban: IPBan) => {
  deletingBan.value = ban
  showDeleteDialog.value = true
}

const confirmDelete = async () => {
  if (!deletingBan.value) return
  try {
    await adminAPI.ipBans.delete(deletingBan.value.id)
    appStore.showSuccess(t('admin.ipBans.ruleDeleted'))
    showDeleteDialog.value = false
    deletingBan.value = null
    loadBans()
  } catch (error: any) {
    appStore.showError(getErrorMessage(error, t('admin.ipBans.failedToDelete')))
  }
}

const getRuleTypeLabel = (ruleType?: AccessBanRuleType | string) => {
  const key = ruleType || 'ip'
  return t(`admin.ipBans.ruleTypes.${key}`)
}

const getStatusClass = (ban: IPBan) => {
  if (ban.status !== 'active') return 'badge-gray'
  if (isExpired(ban)) return 'badge-danger'
  return 'badge-success'
}

const getStatusLabel = (ban: IPBan) => {
  return ban.status === 'active' ? t('admin.ipBans.statusActive') : t('admin.ipBans.statusInactive')
}

const isExpired = (ban: IPBan) => {
  return Boolean(ban.expires_at && new Date(ban.expires_at) <= new Date())
}

const toDateTimeLocal = (value: string) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

const getErrorMessage = (error: any, fallback: string) => {
  return error?.response?.data?.message || error?.response?.data?.detail || fallback
}

onMounted(loadBans)

onUnmounted(() => {
  clearTimeout(searchTimeout)
  abortController?.abort()
})
</script>
