<template>
  <fieldset class="mt-3 min-w-0 space-y-1.5 text-xs">
    <legend class="font-medium text-gray-600 dark:text-gray-300">{{ t('admin.channels.form.plaza') }}</legend>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <label class="flex min-h-8 cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          class="h-4 w-4 accent-primary-600"
          :aria-label="t('admin.channels.form.plazaSelectAll')"
          :checked="selected.size === models.length"
          :indeterminate="selected.size > 0 && selected.size < models.length"
          @change="selected = new Set(($event.target as HTMLInputElement).checked ? models : [])"
        />
        {{ t('common.selectAll') }}
      </label>
      <span class="tabular-nums text-gray-600 dark:text-gray-300" aria-live="polite">
        {{ t('admin.channels.form.plazaSelected', { count: selected.size, total: models.length }) }}
      </span>
      <button
        v-if="selected.size"
        type="button"
        class="min-h-8 text-primary-700 hover:underline dark:text-primary-400"
        @click="selected.clear()"
      >{{ t('admin.channels.form.plazaClear') }}</button>
      <select
        class="input w-full max-w-full py-1 text-xs disabled:cursor-not-allowed sm:ml-auto sm:w-auto"
        :aria-label="t('admin.channels.form.plazaBatch')"
        :disabled="!selected.size"
        value="batch"
        @change="applyBatch($event.target as HTMLSelectElement)"
      >
        <option value="batch" disabled>{{ t('admin.channels.form.plazaBatch') }}</option>
        <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
      </select>
    </div>
    <div class="max-h-80 divide-y divide-gray-200 overflow-y-auto border-y border-gray-200 dark:divide-dark-600 dark:border-dark-600">
      <div
        v-for="model in models"
        :key="model"
        class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1"
        :class="selected.has(model) ? 'bg-primary-50 dark:bg-primary-900/25' : 'hover:bg-gray-100 dark:hover:bg-dark-700'"
      >
        <label class="flex min-h-8 min-w-0 flex-[1_1_13rem] cursor-pointer items-center gap-2">
          <input
            v-model="selected"
            type="checkbox"
            class="h-4 w-4 shrink-0 accent-primary-600"
            :value="model"
            :data-plaza-select="model"
          />
          <span class="break-all font-mono">{{ model }}</span>
        </label>
        <select
          class="input w-full max-w-full py-1 text-xs sm:w-auto sm:ml-auto"
          :aria-label="model"
          :data-plaza-model="model"
          :value="modeFor(model) || ''"
          @change="emit('change', model, ($event.target as HTMLSelectElement).value)"
        >
          <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </div>
    </div>
    <p class="text-gray-500 dark:text-gray-400">{{ t('admin.channels.form.plazaHint') }}</p>
  </fieldset>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  models: string[]
  modeFor: (model: string) => string | undefined
}>()
const emit = defineEmits<{ change: [model: string, mode: string] }>()
const { t } = useI18n()
const options = computed(() => [
  { value: '', label: t('admin.channels.form.plazaInherit') },
  { value: 'actual', label: t('admin.channels.form.plazaActual') },
  { value: 'official', label: t('admin.channels.form.plazaOfficial') },
  { value: 'hidden', label: t('admin.channels.form.plazaHidden') }
])
const selected = ref(new Set<string>())
watch(() => props.models, models => {
  selected.value = new Set(models.filter(model => selected.value.has(model)))
})

function applyBatch(select: HTMLSelectElement) {
  for (const model of selected.value) emit('change', model, select.value)
  select.value = 'batch'
}
</script>
