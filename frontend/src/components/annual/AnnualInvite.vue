<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore, useAuthStore, useAnnouncementStore, useAdminComplianceStore, useOnboardingStore } from '@/stores'
import { useAnnualReportStore } from '@/stores/annualReport'
import type { AnnualReport } from '@/api/annualReport'
import AnnualArt from './AnnualArt.vue'
import AnnualIcon from './AnnualIcon.vue'

const auth = useAuthStore()
const app = useAppStore()
const annual = useAnnualReportStore()
const announcements = useAnnouncementStore()
const compliance = useAdminComplianceStore()
const tour = useOnboardingStore()
const { t } = useI18n()
const dialog = ref<HTMLDialogElement>()
const report = ref<AnnualReport>()
const days = computed(() => report.value?.member_days ?? report.value?.days ?? 0)
const saving = ref(false)
const blocked = computed(() => announcements.presentedPopup || compliance.shouldShow || !!tour.getDriverInstance())
const ready = computed(() => annual.status?.invite && announcements.readyForInvite && !blocked.value &&
  (!auth.isAdmin || (compliance.initialized && !compliance.loading)))
let disposed = false
let skipped = false
function close() {
  if (dialog.value?.open) dialog.value.close()
  report.value = undefined
}
watch(() => auth.user?.id, () => { close(); skipped = false }, { flush: 'sync' })
watch(blocked, active => {
  if (active) { skipped = true; close() }
}, { immediate: true })
function unobstructed() {
  return !disposed && !skipped && !document.hidden && announcements.readyForInvite && !blocked.value &&
    !document.querySelector('dialog[open], [aria-modal="true"]')
}
watch(ready, (canShow, _, cleanup) => {
  if (!canShow || skipped) return
  // Give the dashboard's delayed onboarding a chance to start first.
  const timer = setTimeout(async () => {
    if (!unobstructed() || !dialog.value?.showModal) return
    try {
      const result = await annual.act('claim')
      if (!result || !unobstructed()) return
      report.value = result
      await nextTick()
      if (unobstructed()) dialog.value?.showModal()
    } catch {
      // No automatic retries in this dashboard visit. The menu remains usable.
    }
  }, 1500)
  cleanup(() => clearTimeout(timer))
}, { immediate: true })
onBeforeUnmount(() => { disposed = true; close() })

async function save(action: 'later' | 'dismiss') {
  if (saving.value) return
  saving.value = true
  try {
    await annual.act(action)
    close()
  } catch {
    app.showError(t('annualReport.saveError'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="annual.status?.banner" class="notice">
    <AnnualIcon />
    <div><b>{{ t('annualReport.ready') }}</b><span>{{ t('annualReport.revisit') }}</span></div>
    <RouterLink to="/annual-report">{{ t('annualReport.go') }} →</RouterLink>
    <button :aria-label="t('annualReport.close')" :disabled="saving" @click="save('dismiss')">×</button>
  </div>
  <Teleport to="body">
    <dialog ref="dialog" class="annual-invite" aria-labelledby="annual-heading" aria-describedby="annual-description" @cancel.prevent="close" @click.self="close">
      <button id="close" :aria-label="t('annualReport.close')" @click="close"><svg viewBox="0 0 20 20" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m4 4 12 12m0-12L4 16" /></svg></button>
      <div class="cover">
        <svg class="letter" viewBox="0 0 390 248" aria-hidden="true">
          <g fill="#241d15"><path class="twinkle" d="M69 53Q73 78 92 81Q73 84 69 109Q65 84 46 81Q65 78 69 53"/><path class="twinkle" d="M315 88Q318 106 331 108Q318 110 315 128Q312 110 299 108Q312 106 315 88"/></g>
          <path d="M43 139l15 6m245-93 11-12m-28-2 3-12" stroke="#f55823" stroke-width="7" stroke-linecap="round"/>
          <path d="M96 131L186 56Q195 49 204 56L294 131V229H96Z" fill="#d8411e"/>
          <g v-if="report" class="bloom">
            <AnnualArt x="83" y="-5" width="224" height="224" scene="year" :values="report.months.map(m => m.days)" />
          </g>
          <path d="M96 131L195 191L294 131V224Q294 235 283 235H107Q96 235 96 224Z" fill="#ff8551"/>
          <path d="M98 230L183 171Q195 162 207 171L292 230Q290 235 282 235H108Q100 235 98 230" fill="#ff5927"/>
          <path d="M114 224H276" stroke="#ffe3ad" stroke-width="1.6" stroke-dasharray="6 5"/>
          <circle cx="195" cy="179" r="19" fill="#fff4d6"/><path d="M195 190Q172 175 185 170Q190 168 195 175Q200 168 205 170Q218 175 195 190" fill="#ff4831"/>
        </svg>
      </div>
      <div v-if="report" class="copy">
        <h2 id="annual-heading">{{ t('annualReport.invite') }}</h2>
        <p id="annual-description">
          <i18n-t :keypath="report.member_days ? 'annualReport.intro' : 'annualReport.activeIntro'" tag="span" scope="global">
            <template #site>{{ app.siteName }}</template>
            <template #days><strong>{{ days.toLocaleString('en-US') }} {{ t('annualReport.day', days) }}</strong></template>
          </i18n-t><br>{{ t('annualReport.question') }}
        </p>
        <RouterLink class="view" to="/annual-report" autofocus @click="close">{{ t('annualReport.open') }} →</RouterLink>
        <button class="secondary" :disabled="saving" @click="save('later')">{{ t('annualReport.later') }}</button>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
:global(body:has(dialog.annual-invite[open])) { overflow: hidden; }
dialog { margin: auto; color-scheme: light; }
.notice, .view, .secondary { display: flex; align-items: center; }
.notice { background: #fff2d7; border-radius: 12px; padding: 13px 18px; gap: 12px; color: #603e19; }
.notice svg { width: 45px; flex: none; }
.notice b { display: block; margin-bottom: 4px; }
.notice span { font-size: 13px; }
.notice a { margin-left: auto; white-space: nowrap; font-weight: 600; font-size: 14px; }
.notice button { font-size: 20px; min-width: 30px; height: 34px; }
.notice a:hover { text-decoration: underline; }
dialog {
  border: 0;
  width: min(430px,calc(100% - 32px));
  max-width: none;
  max-height: calc(100dvh - 28px);
  padding: 0;
  border-radius: 30px;
  text-align: center;
  background: #fff6db;
  color: #271e15;
  box-shadow: 0 26px 90px #13191340;
  overflow-x: hidden;
}
dialog[open] { animation: cardIn .38s cubic-bezier(.2,.9,.3,1.12) both; }
dialog::backdrop { background: rgba(19,33,38,.45); backdrop-filter: blur(4px); }
@keyframes cardIn {
  from { opacity: 0; transform: translateY(16px) scale(.94); }
}
#close {
  position: absolute;
  top: 15px;
  right: 15px;
  border-radius: 50%;
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  background: #fff8e7c9;
  z-index: 2;
}
#close svg { width: 17px; }
.cover { position: relative; isolation: isolate; overflow: clip; padding: 22px 0 0; }
.cover:before {
  position: absolute;
  content: '';
  z-index: -1;
  background: #ffce55;
  inset: 0 -20% 15%;
  border-radius: 0 0 50% 50%;
}
.letter { display: block; width: min(100%,390px,48svh); margin: auto; overflow: visible; }
.letter .bloom { transform-origin: 195px 142px; animation: unfold .76s ease-out both; }
@keyframes unfold {
  from { transform: translateY(44px) scale(.64) rotate(12deg); }
}
.copy { padding: 12px 34px 22px; }
h2 { font-size: clamp(21px,6.4vw,29px); letter-spacing: -.04em; margin: 2px 0 12px; font-weight: 750; }
.copy p { overflow-wrap: anywhere; text-wrap: pretty; margin: 0 0 25px; color: #705540; font-size: 15px; line-height: 1.7; }
.copy p strong { white-space: nowrap; color: #bf4515; font-weight: 720; }
.view, .secondary { width: 100%; justify-content: center; gap: 12px; font-weight: 610; }
.view {
  height: 53px;
  border-radius: 99px;
  color: #fff9e9;
  background: #271e15;
  font-size: 16px;
  transition: transform .2s;
}
.bloom :deep(.twinkle) { display: none; }
.view:focus-visible { outline: 2px solid #a57329; outline-offset: 3px; }
.view:hover { transform: translateY(-2px); }
.secondary { height: 42px; margin-top: 6px; font-weight: 500; font-size: 14px; color: #745a42; }
@media (max-width:800px) {
  .notice { padding: 13px 12px; gap: 8px; }
  .notice span, .notice b { font-size: 12px; }
  .notice svg { width: 30px; }
  .notice a { font-size: 12px; }
  .copy { padding: 10px 20px 14px; }
  .copy p { font-size: 14px; margin-bottom: 20px; }
  .letter { width: min(96%,43svh); }
  #close { top: 10px; right: 10px; }
}
@media (max-height:675px) {
  .cover { padding-top: 10px; }
  .letter { width: 36svh; }
  .copy { padding: 6px 15px 10px; }
  .copy p { margin-bottom: 14px; font-size: 13px; }
  .view { height: 46px; }
  .secondary { margin-top: 2px; height: 38px; }
}
@media (max-height:460px) {
  .cover { display: none; }
  .copy { padding: 40px 24px 10px; }
}
@media (prefers-reduced-motion:reduce) {
  *, *::before { animation: none !important; transition: none !important; }
}
</style>
