<template>
  <AppLayout>
    <h1 class="mb-4 text-lg font-semibold dark:text-white lg:hidden">{{ t('invoice.title') }}</h1>
    <InvoiceEditor v-if="auth.user" ref="editor" :key="auth.user.id" :user-id="auth.user.id" />
    <ConfirmDialog
      :show="!!pendingLeave"
      :title="t('invoice.discard')"
      :message="t('invoice.discardHint')"
      :confirm-text="t('invoice.discardAction')"
      @confirm="finishLeave(true)"
      @cancel="finishLeave(false)"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import InvoiceEditor from '@/components/user/InvoiceEditor.vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const { t } = useI18n()
const editor = ref<InstanceType<typeof InvoiceEditor> | null>(null)
const pendingLeave = ref<((proceed: boolean) => void) | null>(null)
function finishLeave(proceed: boolean) {
  pendingLeave.value?.(proceed)
  pendingLeave.value = null
}
onBeforeRouteLeave(() => {
  if (!auth.user || !editor.value?.dirty) return true
  if (editor.value.saving) return false
  finishLeave(false)
  return new Promise<boolean>(resolve => { pendingLeave.value = resolve })
})
</script>
