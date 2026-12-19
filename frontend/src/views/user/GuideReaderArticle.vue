<script setup lang="ts">
import { normalizeDisplayText } from '@/utils/platformColors'
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { Icon } from '@/components/icons'
import type { GuideArticle } from '@/api/guides'
import { renderGuideMarkdown } from '@/utils/guideMarkdown'
import { useGuideCodeCopy } from '@/composables/useGuideCodeCopy'
import { useGuideHeadingLinks } from '@/composables/useGuideHeadingLinks'
import '@/styles/announcement-markdown.css'
import '@/styles/guide-markdown.css'

const props = defineProps<{ article: GuideArticle, search?: string, scrollOffset?: number }>()
const route = useRoute()
const { t } = useI18n()
const outlineOpen = ref(false)
const body = ref<HTMLElement>()
const rendered = computed(() => renderGuideMarkdown(props.article.content, props.search))

const previewImage = ref<{ src: string; alt: string } | null>(null)
const imageFailed = ref(false)
watch([body, rendered], () => {
  previewImage.value = null
  for (const img of body.value?.querySelectorAll('img[src]') ?? []) {
    if (img.closest('a')) continue
    img.setAttribute('role', 'button')
    img.setAttribute('tabindex', '0')
    img.setAttribute('aria-haspopup', 'dialog')
    img.setAttribute('aria-label', t('guideReader.enlargeImage', { alt: img.getAttribute('alt') || t('guideReader.imagePreview') }))
  }
}, { flush: 'post' })
function openImage(event: MouseEvent | KeyboardEvent) {
  const img = event.target
  if (!(img instanceof HTMLImageElement) || img.getAttribute('role') !== 'button') return
  if (event instanceof KeyboardEvent && !['Enter', ' '].includes(event.key)) return
  event.preventDefault()
  img.focus({ preventScroll: true })
  imageFailed.value = false
  previewImage.value = { src: img.src, alt: img.alt }
}

useGuideCodeCopy(body, () => rendered.value.html)
useGuideHeadingLinks(body, () => rendered.value.html)

const activeHeading = ref('')
watch([body, rendered], (_, __, cleanup) => {
  const heads = Array.from(body.value?.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6') ?? [])
  let frame = 0
  function update() {
    frame = 0
    let current = ''
    const offset = heads[0] ? parseFloat(getComputedStyle(heads[0]).scrollMarginTop) || 96 : 96
    for (const head of heads) {
      if (head.getBoundingClientRect().top > offset + 16) break
      current = head.id
    }
    activeHeading.value = current
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(update) }
  schedule()
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule)
  cleanup(() => {
    cancelAnimationFrame(frame)
    window.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
  })
}, { flush: 'post' })

function scrollToHeading(id: string) {
  // Scope the lookup to this article; a heading can share an ID with the app shell.
  const target = Array.from(body.value?.querySelectorAll('[id]') ?? []).find(el => el.id === id)
  target?.scrollIntoView({ block: 'start' })
}

function selectHeading(event: MouseEvent, id: string) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  outlineOpen.value = false
  if (route.hash === `#${id}`) {
    event.preventDefault()
    void nextTick(() => scrollToHeading(id))
  }
}

// The app router restores the window position after navigation. Scroll once the
// article is mounted and that restoration has had a chance to finish.
watch([body, rendered, () => route.hash], (_, __, onCleanup) => {
  if (!body.value) return
  if (!route.hash && !props.search) return
  let id = route.hash.slice(1)
  try { id = decodeURIComponent(id) } catch { /* Keep malformed fragments harmless. */ }
  let frame = 0
  let pinned = true
  const schedule = () => {
    cancelAnimationFrame(frame)
    if (!pinned) return
    frame = requestAnimationFrame(() => {
      if (id) scrollToHeading(id)
      else {
        const target = body.value?.querySelector('mark') ?? body.value?.closest('article')
        target?.scrollIntoView?.({ block: 'start' })
      }
    })
  }
  // Keep a deep link aligned while images/the toolbar settle, until the reader acts.
  const release = () => { pinned = false; cancelAnimationFrame(frame) }
  const intents = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'resize'] as const
  intents.forEach(event => window.addEventListener(event, release, { passive: true }))
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : undefined
  observer?.observe(body.value)
  const stopOffset = watch(() => props.scrollOffset, schedule, { flush: 'post' })
  schedule()
  onCleanup(() => {
    release()
    observer?.disconnect()
    stopOffset()
    intents.forEach(event => window.removeEventListener(event, release))
  })
}, { flush: 'post' })
</script>

<template>
  <article class="min-w-0">
    <header class="mb-6 border-b border-gray-200 pb-5 dark:border-dark-700">
      <p v-if="article.category" class="mb-2 text-sm font-medium text-gray-600 dark:text-dark-300">{{ article.category }}</p>
      <h1 class="break-words text-3xl font-semibold tracking-tight text-gray-950 dark:text-white md:text-4xl">{{ normalizeDisplayText(article.title) }}</h1>
    </header>
    <div class="reading-area">
      <div class="reading-columns" :class="{ 'with-outline': rendered.headings.length && !rendered.hasImageSteps }">
        <nav v-if="rendered.headings.length" :aria-label="t('guideReader.contents')" class="outline-nav mb-6 min-w-0 border-l-2 border-primary-300 pl-3 dark:border-primary-700">
          <button type="button" class="outline-toggle flex w-full items-center justify-between py-2 text-sm font-semibold" aria-controls="guide-sections" :aria-expanded="outlineOpen" @click="outlineOpen = !outlineOpen">
            {{ t('guideReader.contents') }} <Icon name="chevronDown" size="sm" :class="{ 'rotate-180': outlineOpen }" aria-hidden="true" />
          </button>
          <h2 class="outline-label hidden pb-2 text-sm font-semibold">{{ t('guideReader.contents') }}</h2>
          <ul id="guide-sections" :class="{ 'outline-closed': !outlineOpen }">
            <li v-for="heading in rendered.headings" :key="heading.id">
              <RouterLink
                :to="{ name: 'Guides', params: { id: article.slug || article.id }, query: route.query, hash: `#${heading.id}` }"
                :aria-current="activeHeading === heading.id ? 'location' : undefined"
                class="block py-1 text-sm text-gray-600 hover:underline aria-[current=location]:font-semibold dark:text-dark-300"
                :style="{ paddingInlineStart: `${Math.max(0, heading.level - 2) * 0.5}rem` }"
                @click.capture="selectHeading($event, heading.id)"
              >{{ heading.text || heading.id }}</RouterLink>
            </li>
          </ul>
        </nav>
        <!-- renderGuideMarkdown sanitizes the HTML and generates the heading IDs. -->
        <div ref="body" class="guide-body guide-markdown markdown-body min-w-0" @click="openImage" @keydown="openImage" v-html="rendered.html" />
      </div>
    </div>
    <BaseDialog :show="previewImage !== null" :title="t('guideReader.imagePreview')" width="full" :show-close-button="false" close-on-click-outside @close="previewImage = null">
      <div class="flex flex-col items-center gap-3">
        <button type="button" class="btn btn-secondary self-end" @click="previewImage = null" @keydown.tab.prevent>{{ t('guideReader.closeImage') }}</button>
        <p v-if="imageFailed" role="alert">{{ t('guideReader.imageFailed') }}</p>
        <img v-else-if="previewImage" :src="previewImage.src" :alt="previewImage.alt" referrerpolicy="no-referrer" class="max-h-[70vh] max-w-full object-contain" @error="imageFailed = true" />
        <p v-if="previewImage?.alt" class="text-sm text-gray-600 dark:text-gray-300">{{ previewImage.alt }}</p>
      </div>
    </BaseDialog>
  </article>
</template>

<style scoped>
.reading-area { container-type: inline-size; }
.outline-closed { display: none; }
.outline-nav ul { max-height: 45vh; overflow: auto; }
/* This width excludes both the app sidebar and the article index. */
@container (min-width: 50rem) {
  .with-outline {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 12rem;
    column-gap: 1.5rem;
    align-items: start;
  }
  .with-outline .outline-nav {
    grid-column: 2;
    grid-row: 1;
    position: sticky;
    top: var(--guide-scroll-offset, 5rem);
    max-height: calc(100dvh - var(--guide-scroll-offset, 5rem) - 1rem);
    overflow-y: auto;
    scrollbar-width: thin;
  }
  .with-outline .outline-nav ul { display: block; max-height: none; overflow: visible; }
  .with-outline .outline-toggle { display: none; }
  .with-outline .outline-label { display: block; }
  .with-outline .guide-body { grid-column: 1; grid-row: 1; }
}
.guide-body :deep(mark) { @apply rounded-sm bg-primary-100 text-primary-800 dark:bg-primary-900 dark:text-primary-100; scroll-margin-top: var(--guide-scroll-offset, 6rem); }
.guide-body :deep([id]) { scroll-margin-top: var(--guide-scroll-offset, 6rem); }

</style>
