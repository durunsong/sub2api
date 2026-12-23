<template>
  <AppLayout>
    <div class="space-y-5 text-sm text-gray-900 dark:text-gray-100">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-gray-600 dark:text-gray-300">{{ t('upstream.scope') }}</p>
        <button class="btn btn-primary" @click="editing = null">{{ t('upstream.add') }}</button>
      </div>
      <button v-if="failed" class="btn btn-secondary" @click="load">
        {{ t('upstream.retry') }}
      </button>
      <p v-else-if="loading && !suppliers.length">{{ t('common.loading') }}</p>
      <p v-else-if="!suppliers.length" class="card p-8 text-center">{{ t('upstream.empty') }}</p>
      <template v-else>
        <UpstreamReport
          :suppliers="suppliers"
          :revision="revision"
          @edit="editing = $event"
          @period="days = $event"
        />
        <details class="card divide-y dark:divide-dark-700">
          <summary class="cursor-pointer p-4 font-medium">
            {{ t('upstream.archive') }} · {{ suppliers.length }}
          </summary>
          <div v-for="s in suppliers" :key="s.id" class="flex items-center gap-4 p-4">
            <div class="min-w-0 flex-1 break-all">
              <strong>{{ s.name }}</strong> · {{ t('upstream.selected') }} {{ s.accounts.length }}
              <div class="mt-1 text-gray-500 dark:text-gray-300">
                {{ s.accounts.map((a) => `${a.name} #${a.id}`).join(' · ') }}
              </div>
            </div>
            <button class="btn btn-secondary" @click="editing = s">{{ t('common.edit') }}</button>
          </div>
        </details>
      </template>
    </div>
    <SupplierEditor
      v-if="editing !== undefined"
      :supplier="editing"
      :days="days"
      @saved="saved"
      @reconcile="load"
      @close="editing = undefined"
    />
  </AppLayout>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import UpstreamReport from '@/components/admin/upstreams/UpstreamReport.vue'
import SupplierEditor from '@/components/admin/upstreams/SupplierEditor.vue'
import { upstreams, type Supplier } from '@/api/admin/upstreams'

const { t } = useI18n()
const editing = ref<Supplier | null>()
const suppliers = ref<Supplier[]>([])
const failed = ref(false)
const loading = ref(true)
const revision = ref(0)
const days = ref(30)
let request = 0
async function load() {
  const seq = ++request
  loading.value = true
  failed.value = false
  try {
    const result = await upstreams.list()
    if (seq === request) suppliers.value = result
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}
async function saved() {
  editing.value = undefined
  await load()
  revision.value++
}
onMounted(load)
</script>
