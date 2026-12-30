<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  scene: 'year' | 'requests' | 'tokens' | 'models'
  values: number[]
  selected?: number
  colors?: string[]
}>()
const stars = [[74, 88, .79, -12], [417, 65, .56, 5], [453, 100, .32, 0], [50, 369, .5, 0], [401, 419, .87, 13]]
const rays = computed(() => {
  const peak = Math.max(1, ...props.values)
  return props.values.map(value => value < 0 ? 0 : value / peak)
})

function point(angle: number, radius: number) {
  const radians = angle * Math.PI / 180
  return `${250 + Math.cos(radians) * radius} ${270 + Math.sin(radians) * radius}`
}
const slices = computed(() => {
  const total = props.values.reduce((sum, n) => sum + n, 0)
  let angle = -102
  return props.values.map(value => {
    if (!value || !total) return null
    // Leave a narrow seam even for a single 100% slice. Never invert tiny arcs.
    const span = 360 * value / total
    const gap = Math.min(1.6, span / 6)
    const start = angle + gap, end = angle + span - gap, mid = angle + span / 2
    angle += span
    const large = end - start > 180 ? 1 : 0
    return {
      mid, span,
      shape: `M${point(start, 178)} A178 178 0 ${large} 1 ${point(end, 178)} L${point(end, 80)} A80 80 0 ${large} 0 ${point(start, 80)}Z`,
      shine: `M${point(start + 4, 160)} A160 160 0 0 1 ${point(start + Math.min(28, span * .58), 160)}`,
      offset: `${Math.cos(mid * Math.PI / 180) * 10}px ${Math.sin(mid * Math.PI / 180) * 10}px`
    }
  })
})
</script>

<template>
  <svg viewBox="0 0 500 500" aria-hidden="true">
    <g v-for="[x,y,k,a] in stars" :key="x" :transform="`translate(${x} ${y}) scale(${k}) rotate(${a})`">
      <path class="twinkle" fill="#211d15" d="M0-38Q5-3 30 0Q4 3 0 38Q-5 4-30 0Q-5-4 0-38" />
    </g>
    <g v-if="scene === 'tokens'" class="float">
      <path d="M246 94Q254 7 379 22Q346 110 246 94" fill="#16805e" />
      <path d="M251 87Q242 27 164 26Q173 82 251 87" fill="#59b66c" />
      <path d="M247 95Q269 65 320 48" fill="none" stroke="#83c86b" stroke-width="5" stroke-linecap="round" />
      <circle cx="250" cy="270" r="200" fill="#ff8221" /><circle cx="250" cy="270" r="188" fill="#fff4d3" />
      <template v-for="(slice, i) in slices" :key="i">
        <g v-if="slice" :data-n="i" :style="{ translate: selected === i ? slice.offset : '0 0' }">
          <path :d="slice.shape" :fill="colors?.[i]" />
          <path v-if="slice.span > 15" :d="slice.shine" stroke="#fff8ce" opacity=".7" stroke-width="6" fill="none" stroke-linecap="round" />
          <g v-if="slice.span > 13" :transform="`rotate(${slice.mid} 250 270)`" fill="#fff5cf" opacity=".92">
            <path d="M357 270Q382 255 383 270Q382 285 357 270" />
            <path v-if="slice.span > 36" d="M363 249Q384 234 387 245Q387 255 363 249" />
          </g>
        </g>
      </template>
      <circle cx="250" cy="270" r="87" fill="#fff4d3" /><circle cx="250" cy="270" r="78" fill="#ffda3c" />
      <g transform="rotate(-10 250 270)" fill="#221c16">
        <ellipse class="wink" cx="226" cy="257" rx="8" ry="17" />
        <path d="M264 258q12-15 24 0M216 284q33 40 70 0" stroke="#221c16" stroke-linecap="round" stroke-width="8" fill="none" />
        <g fill="#ff8b50"><ellipse cx="202" cy="276" rx="10" ry="5" /><ellipse cx="298" cy="276" rx="10" ry="5" /></g>
      </g>
    </g>
    <g v-else :class="{ float: scene === 'models' }">
      <template v-if="scene === 'models'">
        <path d="M250 435Q-35 246 80 111Q161 30 250 150Q339 30 420 111Q535 246 250 435" :fill="colors?.[selected ?? 0]" />
        <path d="M93 183Q93 120 153 119" stroke="#fff0cc" stroke-linecap="round" stroke-width="13" fill="none" />
      </template>
      <template v-else>
        <circle v-if="scene === 'requests'" cx="250" cy="250" r="204" fill="#211d15" />
        <g class="spin">
          <g v-for="(ratio, i) in rays" :key="i" :data-n="i" :opacity="values[i] < 0 && selected !== i ? .32 : 1" :transform="`rotate(${i * 30 + (scene === 'year' ? 10 : 0)} 250 250)`">
            <template v-if="scene === 'year'">
              <rect x="206" :y="107-ratio*72" width="88" :height="120+ratio*72" rx="44" :fill="selected === i ? '#ff9d18' : ['#ff5121','#ff7526','#ff581c'][i%3]" />
              <path :d="`M229 ${142-ratio*72}q7-11 17-11`" stroke="#fff5cb" stroke-width="5" opacity=".58" fill="none" stroke-linecap="round" />
            </template>
            <rect v-else x="228" :y="150-ratio*78" width="44" :height="40+ratio*78" :fill="i === selected ? '#ff6236' : '#ffed85'" rx="21" />
          </g>
        </g>
        <circle cx="250" cy="250" :r="scene === 'year' ? 91 : 85" :fill="scene === 'year' ? '#ffdc40' : '#ff5121'" />
      </template>
      <g transform="rotate(-10 250 250)" fill="#211d15">
        <ellipse cx="226" cy="235" rx="9" ry="19" /><ellipse cx="273" cy="235" rx="9" ry="19" />
        <path d="M207 267Q248 319 293 267" fill="none" stroke="#211d15" stroke-width="9" stroke-linecap="round" />
      </g>
    </g>
  </svg>
</template>

<style scoped>
[data-n] { transition: filter .2s, translate .28s ease; }
[data-n]:hover { filter: brightness(1.08); }
path, rect { transition: fill .24s; }
@media (prefers-reduced-motion: no-preference) {
  .float { animation: float 4.8s ease-in-out infinite; }
  .twinkle, .wink { transform-box: fill-box; transform-origin: center; }
  .twinkle { animation: twinkle 3s ease-in-out infinite; }
  .wink { animation: blink 4.5s ease-in-out infinite; }
  .spin { transform-origin: 250px 250px; animation: sway 8s ease-in-out infinite; }
  svg:hover .spin, svg:hover .float { animation-play-state: paused; }
}
@keyframes blink { 0%,69%,76%,100% { transform: scaleY(1) } 72% { transform: scaleY(.12) } }
@keyframes float { 50% { transform: translateY(-2%) } }
@keyframes twinkle { 50% { opacity:.48; transform: scale(.67) rotate(18deg) } }
@keyframes sway { 0%,100% { transform: rotate(-3deg) } 50% { transform: rotate(5deg) } }
</style>
