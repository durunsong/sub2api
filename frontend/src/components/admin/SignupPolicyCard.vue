<template>
  <section class="card" aria-labelledby="signup-title">
    <header class="flex items-center justify-between gap-4 border-b border-gray-100 px-6 py-4 dark:border-dark-700">
      <div>
        <h2 id="signup-title" class="text-lg font-semibold text-gray-900 dark:text-white">{{ t('admin.signup.title') }}</h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ t('admin.signup.scope') }}</p>
      </div>
      <Toggle v-model="policy.enabled" aria-labelledby="signup-title" />
    </header>
    <div v-if="policy.enabled" class="space-y-5 p-6">
      <div class="flex flex-wrap gap-2" role="group" :aria-label="t('admin.signup.mode')">
        <button v-for="mode in modes" :key="mode" type="button" class="btn" :class="policy.mode === mode ? 'btn-primary' : 'btn-secondary'"
          :aria-pressed="policy.mode === mode" @click="policy.mode = mode">{{ label(mode) }}</button>
      </div>
      <p class="text-sm text-gray-600 dark:text-gray-300">{{ label(policy.mode + 'Hint') }}</p>
      <p v-if="!provider || policy.captcha === 'off'" class="text-sm text-amber-700 dark:text-amber-400">{{ label('passive') }}</p>
      <p v-else-if="policy.captcha === 'all'" class="text-sm text-gray-500">{{ label('allHint') }}</p>
      <div class="divide-y divide-gray-100 dark:divide-dark-700">
        <div v-for="key in dimensions" :key="key" class="grid grid-cols-2 items-center gap-3 py-4 md:grid-cols-[minmax(13rem,2fr)_1fr_1fr_1.4fr]">
          <div class="col-span-2 flex items-center justify-between gap-3 md:col-span-1 md:justify-start">
            <Toggle :id="`rule-${key}`" v-model="policy[key].enabled" />
            <label :for="`rule-${key}`" class="text-sm font-medium">{{ label(key) }}</label>
          </div>
          <template v-if="policy[key].enabled">
            <label class="text-xs text-gray-500 dark:text-gray-400">{{ label('minutes') }}
              <input v-model.number="policy[key].minutes" type="number" class="input mt-1" required min="1" max="43200" />
            </label>
            <label class="text-xs text-gray-500 dark:text-gray-400">{{ label('limit') }}
              <input v-model.number="policy[key].limit" type="number" class="input mt-1" required min="1" max="10000" />
            </label>
            <label class="col-span-2 text-xs text-gray-500 md:col-span-1 dark:text-gray-400">{{ label('action') }}
              <select v-model="policy[key].action" class="input mt-1">
                <option value="record">{{ label('record') }}</option>
                <option value="verify">{{ label('verify') }}</option>
                <option v-if="key === 'browser' || key === 'pair'" value="deny">{{ label('deny') }}</option>
              </select>
            </label>
          </template>
        </div>
      </div>
      <label v-if="policy.mode === 'strict'" class="block max-w-xs text-sm">{{ label('holdMinutes') }}
        <input v-model.number="policy.hold_minutes" type="number" class="input mt-1" required min="1" max="1440" />
      </label>
      <h3 class="text-sm font-medium">{{ label('record') }}</h3>
      <div v-for="key in observations" :key="key" class="flex items-center justify-between gap-4 text-sm">
        <label :for="`observe-${key}`">{{ label(key) }}</label><Toggle :id="`observe-${key}`" v-model="policy[key]" />
      </div>
      <p class="text-xs leading-5 text-gray-500 dark:text-gray-400">{{ label('retention') }}</p>
    </div>
  </section>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Toggle from '@/components/common/Toggle.vue'
import { dimensions, type SignupPolicy } from '@/utils/signupProtection'
const policy = defineModel<SignupPolicy>({ required: true })
defineProps<{ provider: boolean }>()
const { t } = useI18n()
const label = (key: string) => t(`admin.signup.${key}`)
const modes = ['observe', 'gentle', 'strict'] as const
const observations = ['missing', 'unusual', 'fast_key'] as const
</script>
