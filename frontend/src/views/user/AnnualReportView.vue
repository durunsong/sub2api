<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore, useAuthStore } from '@/stores'
import { useAnnualReportStore } from '@/stores/annualReport'
import type { AnnualReport } from '@/api/annualReport'
import AnnualStory from '@/components/annual/AnnualStory.vue'
import { sanitizeUrl } from '@/utils/url'

const { t } = useI18n()
const auth = useAuthStore()
const app = useAppStore()
const annual = useAnnualReportStore()
const logo = computed(() => sanitizeUrl(app.siteLogo || '', { allowRelative: true, allowDataUrl: true }) || '/logo.svg')
const report = ref<AnnualReport>()
const loading = ref(false)
const failed = ref(false)
let request = 0
async function load() {
  const version = ++request
  report.value = undefined
  failed.value = false
  loading.value = true
  try {
    const result = await annual.act('open')
    if (version === request) report.value = result
  } catch {
    if (version === request) failed.value = true
  } finally {
    if (version === request) loading.value = false
  }
}
watch(() => auth.user?.id, load, { immediate: true, flush: 'sync' })
</script>

<template>
  <div id="annual-top" class="annual">
    <header>
      <div><img :src="logo" alt=""><b>{{ app.siteName }}</b><h1>2026 {{ t('annualReport.title') }}</h1></div>
      <RouterLink class="back" :to="auth.isAdmin ? '/admin/dashboard' : '/dashboard'">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12H4m7-7-7 7 7 7" /></svg>
        {{ t('annualReport.back') }}
      </RouterLink>
    </header>
    <AnnualStory v-if="report" :report="report" />
    <div v-else class="message" role="status">
      {{ t(loading ? 'annualReport.loading' : failed ? 'annualReport.error' : 'annualReport.empty') }}
      <button v-if="failed" @click="load">{{ t('annualReport.retry') }}</button>
    </div>
  </div>
</template>

<style scoped>
.annual {
  --paper: #fff5d9;
  --ink: #221c16;
  font: 16px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif;
  background: var(--paper);
  color: var(--ink);
  min-height: 100svh;
  color-scheme: light;
}
header, header div, .back { display: flex; align-items: center; }
header { width: min(88%,1440px); margin: auto; padding-top: clamp(22px,4svh,56px); justify-content: space-between; gap: 12px; }
header div { min-width: 0; font-size: 19px; letter-spacing: -.045em; }
header b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
header img { width: 34px; height: 34px; object-fit: contain; margin-right: 6px; flex: none; }
h1 { flex: none; font-size: 13px; letter-spacing: .04em; font-weight: 520; border-left: 1px solid #221c1655; padding-left: 16px; margin-left: 16px; }
.back { flex: none; width: auto; height: 44px; white-space: nowrap; padding: 0 17px; border-radius: 99px; font-size: 14px; font-weight: 550; gap: 7px; border: 1px solid #221c1648; }
.back:hover { background: #221c1609; }
.back svg { width: 1.2em; }
.message { padding: 30svh 6vw; text-align: center; }
.message button { text-decoration: underline; margin-left: 1em; }
@media (max-width: 760px) {
  header div { font-size: 16px; }
  header img { width: 26px; height: 26px; }
  h1 { font-size: 12px; margin-left: 9px; padding-left: 9px; letter-spacing: 0; }
}
@media (max-width: 480px) {
  .back { font-size: 12px; gap: 4px; padding: 0; border: 0; border-radius: 0; }
}
@media (max-width: 360px) {
  header b { display: none; }
  h1 { padding: 0; border: 0; margin: 0; }
}
</style>
