<template>
  <section class="space-y-3 py-3">
    <label class="flex items-center gap-2 text-sm font-medium">
      <input type="checkbox" :checked="modelValue.enabled" class="rounded border-gray-300 text-primary-600" @change="update({ enabled: ($event.target as HTMLInputElement).checked })" />
      {{ t('tokenQuota.enable') }}
    </label>
    <p class="input-hint">{{ t('tokenQuota.modeHint') }}</p>
    <template v-if="modelValue.enabled">
      <label class="block"><span class="input-label">{{ t('tokenQuota.packSize') }}</span>
        <input :value="modelValue.total_tokens" type="number" min="1" max="1000000000000" step="1" required class="input" @input="update({ total_tokens: Number(($event.target as HTMLInputElement).value) })" />
      </label>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-sm font-medium">{{ t('tokenQuota.models') }}</span>
        <button type="button" class="btn btn-secondary btn-sm" :disabled="loading" @click="loadModels">{{ t(loading ? 'common.loading' : 'common.refresh') }}</button>
      </div>
      <p v-if="error" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ t('tokenQuota.loadFailed') }}</p>
      <p v-else-if="loading" role="status" class="input-hint">{{ t('common.loading') }}</p>
      <p v-else-if="candidates.length === 0" class="input-hint">{{ t('tokenQuota.emptyModels') }}</p>
      <p class="input-hint">{{ t('tokenQuota.modelEntryHint') }}</p>
      <label class="block"><span class="input-label">{{ t('tokenQuota.baseModel') }}</span>
        <Select :model-value="modelValue.base_model" :options="modelOptions" searchable creatable :creatable-prefix="t('tokenQuota.useModelID')" :aria-label="t('tokenQuota.baseModel')" :placeholder="t('tokenQuota.selectModel')" @update:model-value="setBase(String($event))" />
      </label>
      <div v-for="model in configuredModels" :key="model" class="flex flex-wrap items-center gap-2">
        <label class="min-w-0 flex-1 break-all text-sm">{{ model }}
          <span v-if="!candidates.includes(model) && !loading" class="block text-xs text-amber-700 dark:text-amber-400">{{ t('tokenQuota.unavailable') }}</span>
          <input :aria-label="t('tokenQuota.multiplierFor', { model })" :value="modelValue.model_multipliers[model]" :disabled="model === modelValue.base_model" type="number" min="0.000001" max="1000000" step="any" required class="input mt-1" @input="setMultiplier(model, Number(($event.target as HTMLInputElement).value))" />
        </label>
        <button v-if="model !== modelValue.base_model" type="button" class="btn btn-secondary btn-sm" :aria-label="t('tokenQuota.removeModel', { model })" @click="removeModel(model)">{{ t('common.delete') }}</button>
      </div>
      <Select :model-value="''" :options="addOptions" searchable creatable :creatable-prefix="t('tokenQuota.useModelID')" :aria-label="t('tokenQuota.addModel')" :placeholder="t('tokenQuota.addModel')" @update:model-value="addModel(String($event))" />
      <p class="input-hint">{{ t('tokenQuota.multiplierHint') }}</p>
      <p v-if="modelEntryError" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ t(`tokenQuota.${modelEntryError}`) }}</p>
      <p v-if="validationError" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ t(`tokenQuota.${validationError}`) }}</p>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import Select from '@/components/common/Select.vue'
import type { GroupPlatform, TokenQuotaConfig } from '@/types'
import { isExactTokenQuotaModel, validateTokenQuota } from '@/utils/tokenQuota'
const props = defineProps<{ modelValue: TokenQuotaConfig; groupId: number; platform: GroupPlatform }>()
const emit = defineEmits<{ 'update:modelValue': [value: TokenQuotaConfig] }>()
const { t } = useI18n()
const candidates = ref<string[]>([])
const loading = ref(false)
const error = ref(false)
const modelEntryError = ref('')
let request = 0
const configuredModels = computed(() => Object.keys(props.modelValue.model_multipliers))
const modelOptions = computed(() => [...new Set([...candidates.value, ...configuredModels.value])].filter(canConfigureModel).map(value => ({ value, label: value })))
const addOptions = computed(() => candidates.value.filter(model => canConfigureModel(model) && !configuredModels.value.includes(model)).map(value => ({ value, label: value })))
const validationError = computed(() => validateTokenQuota(props.modelValue))
function update(patch: Partial<TokenQuotaConfig>) { emit('update:modelValue', { ...props.modelValue, ...patch }) }
function canConfigureModel(model: string) { return configuredModels.value.includes(model) || configuredModels.value.length < 500 }
function setMultiplier(model: string, value: number) {
  if (!model || !canConfigureModel(model) || (!candidates.value.includes(model) && !configuredModels.value.includes(model))) return
  update({ model_multipliers: { ...props.modelValue.model_multipliers, [model]: value } })
}
function acceptModel(model: string): boolean {
  modelEntryError.value = !isExactTokenQuotaModel(model) ? 'modelsInvalid' : !canConfigureModel(model) ? 'modelCountInvalid' : ''
  return !modelEntryError.value
}
function addModel(value: string) {
  const model = value.trim()
  if (!acceptModel(model) || configuredModels.value.includes(model)) return
  update({ model_multipliers: { ...props.modelValue.model_multipliers, [model]: 1 } })
}
function setBase(value: string) {
  const model = value.trim()
  if (!acceptModel(model)) return
  update({ base_model: model, model_multipliers: { ...props.modelValue.model_multipliers, [model]: 1 } })
}
function removeModel(model: string) {
  const next = { ...props.modelValue.model_multipliers }
  delete next[model]
  update({ model_multipliers: next })
}
async function loadModels() {
  const current = ++request
  loading.value = true
  error.value = false
  try {
    const result = await adminAPI.groups.getModelAllowlistCandidates(props.groupId, props.platform)
    if (current === request) candidates.value = result.filter(isExactTokenQuotaModel)
  } catch { if (current === request) error.value = true }
  finally { if (current === request) loading.value = false }
}
watch(() => [props.groupId, props.platform, props.modelValue.enabled], () => {
  request++
  modelEntryError.value = ''
  candidates.value = []
  loading.value = false
  if (props.modelValue.enabled) void loadModels()
}, { immediate: true })
onBeforeUnmount(() => { request++ })
</script>
