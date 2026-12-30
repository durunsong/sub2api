<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AnnualReport } from '@/api/annualReport'
import { useAppStore } from '@/stores'
import AnnualArt from './AnnualArt.vue'

const { report } = defineProps<{ report: AnnualReport }>()
const app = useAppStore()
const { t, locale } = useI18n()
const scenes = ['year', 'requests', 'tokens', 'models'] as const
type Scene = typeof scenes[number]
const switches = { year: 'switchYear', requests: 'switchRequests', tokens: 'switchTokens', models: 'switchModels' }
const tokenTypes = ['input', 'output', 'read', 'write']
const colors = {
  tokens: ['#ff5925', '#ffad12', '#ff7479', '#218563'],
  models: ['#ff4935', '#ff821c', '#8661dd', '#218563']
}
const fmt = (n: number) => n.toLocaleString('en-US')
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const short = (n: number) => n < 10000 ? fmt(n) : compact.format(n)
function percent(n: number, total: number) {
  if (!total || !n) return '0%'
  const value = 100 * n / total
  if (value < .1) return '<0.1%'
  if (n < total && value > 99.9) return '>99.9%'
  return `${value.toFixed(1)}%`
}
const month = (i: number) => locale.value === 'en'
  ? new Date(report.year, i, 1).toLocaleString('en-US', { month: 'short' })
  : t('annualReport.month', { n: i + 1 })
const total = report.tokens.reduce((a, b) => a + b, 0)
const models = report.models.slice()
const others = report.model_count - models.length
if (others > 0) models.push({ name: '', requests: report.requests - models.reduce((a, m) => a + m.requests, 0) })
const values = {
  year: report.months.map(m => m.retained ? m.days : -1),
  requests: report.months.map(m => m.retained ? m.requests : -1),
  tokens: report.tokens,
  models: models.map(m => m.requests)
}
const peak = values.requests.indexOf(Math.max(...values.requests))
const peakAverage = fmt(Math.round(values.requests[peak] / Math.max(1, report.months[peak].days)))
const selected = ref({ year: -1, requests: peak, tokens: -1, models: 0 })
function heading(scene: Scene) {
  if (scene !== 'year') return t(`annualReport.${scene}`)
  return t(report.member_days ? 'annualReport.year' : 'annualReport.activeYear', { site: app.siteName })
}
const numbers = { year: report.member_days ?? report.days, requests: report.requests, tokens: total, models: report.model_count }
const units = computed(() => ({
  year: t('annualReport.day', numbers.year),
  requests: t('annualReport.count', report.requests),
  tokens: 'Tokens',
  models: t('annualReport.types', report.model_count)
}))
const labels = computed(() => ({
  tokens: tokenTypes.map(k => t(`annualReport.${k}`)),
  models: models.map((m, i) => i === 3 ? t('annualReport.other', { n: others }) : m.name || t('annualReport.unknown'))
}))
const stamp = (date: string) => date.slice(0, 16).replace('T', ' ')
const partial = !report.from.startsWith(`${report.year}-01-01T00:00:00`)
function select(scene: Scene, event: MouseEvent) {
  const hit = (event.target as Element).closest('[data-n]')?.getAttribute('data-n')
  selected.value[scene] = hit == null ? (selected.value[scene] + 1) % values[scene].length : Number(hit)
}
function detail(scene: Scene) {
  const i = selected.value[scene]
  if (scene === 'year' || scene === 'requests') {
    if (i < 0) return t('annualReport.streak', { days: report.days, n: report.streak })
    const m = report.months[i]
    if (!m.retained) return t('annualReport.missing', { month: month(i) })
    return t(scene === 'year' ? 'annualReport.activity' : 'annualReport.monthly', { month: month(i), days: m.days, n: fmt(m.requests) })
  }
  if (i < 0) return t('annualReport.average', { n: fmt(Math.round(total / Math.max(report.days, 1))) })
  const n = values[scene][i]
  return t(scene === 'tokens' ? 'annualReport.breakdown' : 'annualReport.share', {
    label: labels.value[scene][i], n: fmt(n), pct: percent(n, scene === 'tokens' ? total : report.requests)
  })
}
</script>

<template>
  <main>
    <section v-for="scene in scenes" :id="scene" :key="scene" :aria-label="heading(scene)">
      <svg v-if="scene !== 'year'" class="wave" viewBox="0 0 1440 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 28Q180 -11 360 26T720 27T1080 28T1440 26V60H0Z" /></svg>
      <div class="story">
        <div class="picture">
          <button class="art" :aria-label="t(`annualReport.${switches[scene]}`)" @click="select(scene, $event)">
            <AnnualArt :scene="scene" :values="values[scene]" :selected="selected[scene]" :colors="scene === 'tokens' || scene === 'models' ? colors[scene] : undefined" />
          </button>
        </div>
        <article>
          <div v-if="scene === 'year' && (report.preview || partial)" class="range">
            <span v-if="report.preview">{{ t('annualReport.preview', { date: stamp(report.until) }) }}</span>
            <span v-if="partial">{{ t('annualReport.range', { from: stamp(report.from) }) }}</span>
          </div>
          <p>{{ heading(scene) }}</p>
          <h2 :title="fmt(numbers[scene])" :aria-label="`${fmt(numbers[scene])} ${units[scene]}`">
            {{ scene === 'tokens' || numbers[scene] >= 100000 ? short(numbers[scene]) : fmt(numbers[scene]) }}<em>{{ units[scene] }}</em>
          </h2>
          <div v-if="(scene === 'tokens' && total >= 10000) || (scene === 'requests' && report.requests >= 100000)" class="exact">
            {{ fmt(numbers[scene]) }} {{ units[scene] }}
          </div>
          <template v-if="scene === 'requests'">
            <div class="hint">{{ t('annualReport.peak', { month: month(peak), n: peakAverage }) }}</div>
            <div class="month">
              <button v-for="(m,i) in report.months" :key="i" :class="{ missing: !m.retained }" :aria-pressed="selected.requests === i" @click="selected.requests = i">{{ month(i) }}</button>
            </div>
          </template>
          <output aria-live="polite">{{ detail(scene) }}<span v-if="scene === 'year' && selected.year < 0" class="petal-tip">{{ t('annualReport.petalTip') }}</span></output>
          <div v-if="scene === 'year'" class="summary">
            <a href="#requests"><b>{{ report.requests >= 100000 ? short(report.requests) : fmt(report.requests) }}</b> {{ t('annualReport.calls', report.requests) }} ↓</a>
            <a href="#tokens"><b>{{ short(total) }}</b> Tokens ↓</a>
          </div>
          <div v-else-if="scene === 'tokens' || scene === 'models'" :class="scene === 'tokens' ? 'parts' : 'models'">
            <button v-for="(value, i) in values[scene]" :key="i" :aria-pressed="selected[scene] === i" :title="`${labels[scene][i]} · ${fmt(value)}`" @click="selected[scene] = i">
              <i :style="{ '--color': colors[scene][i] }" /><span>{{ labels[scene][i] }}</span>
              <strong>{{ scene === 'tokens' ? short(value) : `${fmt(value)} ${t('annualReport.count', value)}` }}</strong>
            </button>
          </div>
        </article>
      </div>
      <a v-if="scene === 'year'" class="down" href="#requests">{{ t('annualReport.down') }} ↓</a>
    </section>
  </main>
  <footer><a href="#annual-top">{{ t('annualReport.top') }} ↑</a></footer>
</template>

<style scoped>
button, a {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  color: inherit;
  transition: transform .22s;
}
button:hover, a:hover { transform: translateY(-2px); }
:focus-visible { outline: 3px solid currentColor; outline-offset: 4px; }
footer { display: flex; }
.picture { grid-column: 2; grid-row: 1; display: flex; align-items: center; justify-content: center; min-width: 0; }
@keyframes pop {
  from { opacity: 0; transform: scale(.83) rotate(-6deg); }
}
@keyframes rise {
  from { opacity: 0; transform: translateY(10px); }
}
article { container-type: inline-size; width: 100%; grid-row: 1; grid-column: 1; min-width: 0; }
article>* { animation: rise .48s both; }
.petal-tip { display: inline-block; }
.petal-tip::before { content: '·'; margin: 0 .35em; }
@media (max-width: 380px) {
  .petal-tip { display: block; }
  .petal-tip::before { content: none; }
}
#year p { overflow-wrap: anywhere; text-wrap: balance; }
p { font-size: clamp(22px,2.4vw,40px); margin: 0; letter-spacing: -.025em; font-weight: 620; }
h2 {
  font: 750 min(9.5vw,22cqw,144px)/1.02 'Helvetica Neue',Arial,sans-serif;
  letter-spacing: -.04em;
  margin: 1.4vh 0 1.8vh;
  white-space: nowrap;
  display: flex;
  align-items: baseline;
  gap: .12em;
}
h2 em { font: 560 .245em/1.1 -apple-system,'PingFang SC',sans-serif; letter-spacing: 0; }
main { position: relative; }
main::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: .12;
  mix-blend-mode: multiply;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='170' height='170'%3E%3Cfilter id='t'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.74' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23t)'/%3E%3C/svg%3E");
}
section { position: relative; background: var(--paper); padding: clamp(54px,7vw,112px) 6% clamp(80px,9vw,144px); }
#year { padding-top: clamp(24px,3vw,52px); padding-bottom: clamp(72px,7vw,105px); }
#requests { --paper: #ffc84e; }
#tokens { --paper: #c6efda; }
#models, footer { --paper: #ffc0c4; }
.wave {
  position: absolute;
  bottom: calc(100% - 1px);
  height: clamp(22px,3.6vw,65px);
  width: 100%;
  left: 0;
  fill: var(--paper);
  pointer-events: none;
}
section:nth-child(odd) .wave { transform: scaleX(-1); }
.story {
  max-width: 1360px;
  margin: auto;
  display: grid;
  grid-template-columns: 48% 52%;
  align-items: center;
  padding: 0 4%;
}
section:nth-child(even) .picture { grid-column: 1; }
section:nth-child(even) article { grid-column: 2; padding-left: 10%; }
.art { width: min(100%,65svh,604px); aspect-ratio: 1; isolation: isolate; touch-action: manipulation; }
.art>svg { display: block; width: 100%; height: 100%; animation: pop .64s cubic-bezier(.19,.84,.36,1) both; }
.down { display: flex; width: max-content; margin: 12px auto 0; gap: 8px; font-size: 14px; font-weight: 550; }
footer { background: var(--paper); padding: 0 8% 44px; width: 100%; justify-content: center; }
#models { padding-bottom: 36px; }
.art { cursor: pointer; }
.art:hover, .art:active { transform: none; }
#year h2 { font-size: min(13vw,34cqw,207px); }
#models h2 { font-size: min(12vw,24cqw,187px); }
#requests h2, #tokens h2 { letter-spacing: -.005em; }
#tokens h2 em { font: 650 .222em/1 Arial,sans-serif; letter-spacing: -.035em; }
.hint, output {
  display: block;
  text-align: left;
  font-size: clamp(15px,1.35vw,21px);
  font-weight: 500;
  line-height: 1.5;
}
.summary, .parts, .models {
  margin-top: clamp(22px,4svh,40px);
  width: min(100%,445px);
  display: flex;
  gap: 8px 1.4em;
  flex-wrap: wrap;
}
.summary a, .parts button, .models button {
  gap: 7px;
  font-size: clamp(14px,1.15vw,19px);
  font-weight: 550;
  white-space: nowrap;
}
.summary a { gap: .35em; border-bottom: 1px solid #221c1640; padding: 4px 0; }
.summary b { font: 700 1.28em Arial; letter-spacing: -.025em; }
.month {
  display: grid;
  grid-template-columns: repeat(6,1fr);
  gap: 6px 1%;
  width: min(100%,390px);
  margin: 18px 0 10px;
}
.month button { height: 36px; font-size: 14px; border-radius: 30px; white-space: nowrap; }
.month button[aria-pressed=true] { background: var(--ink); color: #fff5d9; }
#requests output { font-variant-numeric: tabular-nums; font-weight: 650; }
.parts, .models {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 12px 7%;
  width: min(95%,440px);
}
.parts button, .models button { justify-content: flex-start; min-height: 36px; }
.parts i, .models i { width: .76em; height: .76em; border-radius: 50%; background: var(--color); flex-shrink: 0; }
.parts strong, .models strong { margin-left: auto; font: bold 1.16em Arial; letter-spacing: -.03em; }
.parts [aria-pressed=true] i, .models [aria-pressed=true] i { outline: 1.5px solid; outline-offset: 2px; }
.models { grid-template-columns: minmax(0,1fr); gap: 3px; width: min(95%,360px); margin-top: 2.2vh; }
.models button { border-bottom: 1px solid #221c1626; min-height: 38px; }
.models strong { font-size: 1em; flex: none; }
.models span { overflow: hidden; text-overflow: ellipsis; }
.parts span { white-space: normal; text-align: left; }
.month .missing:not([aria-pressed=true]) { color: #785328; text-decoration: line-through; }
output { overflow-wrap: anywhere; }
.exact { margin-bottom: 8px; font-size: 14px; font-variant-numeric: tabular-nums; color: #493922; }
.range {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  font-size: 13px;
  color: #735737;
  margin-bottom: 20px;
  line-height: 1.5;
}
@media (max-aspect-ratio:1/1),(max-width:760px) {
  .range { justify-content: center; margin-bottom: 10px; font-size: 12px; }
  .picture { width: 100%; }
  article { text-align: center; }
  p { font-size: clamp(18px,4.9vw,31px); }
  .story { display: flex; flex-direction: column; gap: 18px; padding: 0; }
  section:nth-child(even) article { padding: 0; }
  .art { width: min(82vw,44svh,460px); }
  #year h2, #models h2, #requests h2, #tokens h2 {
    justify-content: center;
    font-size: min(20vw,11svh);
    margin: .9svh 0 1.2svh;
  }
  #requests h2, #tokens h2 { font-size: min(17vw,10.5svh); }
  .hint, output { text-align: center; font-size: clamp(14px,3.65vw,19px); }
  .summary, .parts, .models, .month { margin: min(2.2svh,25px) auto 0; justify-content: center; }
  .month { margin-bottom: 12px; }
  .down { margin-top: 36px; }
  .parts { gap: 4px 6%; width: min(100%,415px); }
  .models { width: min(88%,344px); gap: 0; }
  .models button { min-height: 40px; }
  #models .art { width: min(78vw,36svh,432px); }
  .parts button, .models button, .summary a { font-size: clamp(13px,3.5vw,17px); gap: 5px; }
  .summary { gap: 8px 6vw; }
}
@container (max-width: 350px) {
  .parts { column-gap: 12px; }
  .parts button { font-size: 12px; gap: 4px; }
  .summary { gap: 8px 12px; }
  .summary a { font-size: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  :global(html:has(#annual-top)) { scroll-behavior: auto; }
  *, *::after { animation: none !important; transition: none !important; }
}
</style>
