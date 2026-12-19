<script setup lang="ts">
import { normalizeDisplayText } from '@/utils/platformColors'
import { computed, onMounted, onBeforeUnmount, nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { guideAPI, type GuideArticle, type GuideSummary } from '@/api/guides'
import { Icon } from '@/components/icons'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useAppStore } from '@/stores'
import { isLegacyGuideMenu } from '@/utils/customMenu'
import { groupGuides } from '@/utils/guideOrder'
import { sanitizeUrl } from '@/utils/url'
import GuideSearch from './GuideSearch.vue'
import GuideReaderArticle from './GuideReaderArticle.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useResizeObserver } from '@vueuse/core'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const app = useAppStore()
const guides = ref<GuideSummary[]>([])
const listState = ref<'loading' | 'ready' | 'error'>('loading')
const article = ref<GuideArticle | null>(null)
const articleError = ref(false)
const retryCount = ref(0)
const pageTop = ref<HTMLElement>()
const showBackToTop = ref(false)
const selection = ref<{ id: string, term: string } | null>(null)
const fullscreen = ref(false)
const fullscreenButton = ref<HTMLButtonElement>()
const toolbar = ref<HTMLElement>()
const toolbarHeight = ref(56)
useResizeObserver(toolbar, () => { toolbarHeight.value = toolbar.value?.getBoundingClientRect().height || 56 })
const readingOffset = computed(() => toolbarHeight.value + (fullscreen.value ? 0 : 64) + 16)
const { copyToClipboard } = useClipboard()

async function toggleFullscreen() {
  // Preserve the visible paragraph while the wider column changes line wrapping.
  const blocks = Array.from(pageTop.value?.querySelectorAll<HTMLElement>('.guide-body > *') ?? [])
  const visible = blocks.find(el => el.getBoundingClientRect().bottom > readingOffset.value)
  const offset = (visible?.getBoundingClientRect().top ?? 0) - readingOffset.value
  fullscreen.value = !fullscreen.value
  await nextTick()
  if (visible) window.scrollBy({ top: visible.getBoundingClientRect().top - offset - readingOffset.value, behavior: 'instant' })
  fullscreenButton.value?.focus({ preventScroll: true })
}
function onEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !fullscreen.value) return
  if (document.querySelector('[role="dialog"]') || pageTop.value?.querySelector('[role="combobox"][aria-expanded="true"]')) return
  event.preventDefault()
  void toggleFullscreen()
}
async function copyArticleLink(event: MouseEvent) {
  if (!article.value) return
  const button = event.currentTarget as HTMLButtonElement
  const focused = document.activeElement === button
  const href = router.resolve(guideLink(article.value.id)).href
  await copyToClipboard(new URL(href, window.location.origin).href)
  if (focused && button.isConnected && document.activeElement === document.body) button.focus({ preventScroll: true })
}

function onScroll() {
  showBackToTop.value = window.scrollY > Math.min(360, window.innerHeight / 2)
}
async function backToTop() {
  selection.value = null
  if (route.hash) await router.replace({ path: route.path, query: route.query })
  pageTop.value?.focus({ preventScroll: true })
  window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}
async function selectResult(id: string, term: string) {
  menuOpen.value = false
  if (!guides.value.some(item => item.id === id)) await loadList()
  selection.value = null
  await nextTick()
  selection.value = { id, term }
  await router.push(guideLink(id))
}
watch(() => route.params.id, id => {
  if (selection.value?.id !== guides.value.find(item => item.id === id || item.slug === id)?.id) selection.value = null
})
onMounted(() => {
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
  document.addEventListener('keydown', onEscape)
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  document.removeEventListener('keydown', onEscape)
})
const menuOpen = ref(false)
const legacyMenus = computed(() => (app.cachedPublicSettings?.custom_menu_items ?? []).filter(isLegacyGuideMenu))
const docUrl = computed(() => sanitizeUrl(app.cachedPublicSettings?.doc_url || app.docUrl || ''))
const groups = computed(() => groupGuides(guides.value, locale.value))
const ordered = computed(() => groups.value.flatMap(([, items]) => items))
const currentIndex = computed(() => ordered.value.findIndex(item => item.id === route.params.id || item.slug === route.params.id))
const previous = computed(() => ordered.value[currentIndex.value - 1])
const next = computed(() => ordered.value[currentIndex.value + 1])
const guideLink = (id: string) => ({ name: 'Guides', params: { id: guides.value.find(item => item.id === id)?.slug || id } })

async function loadList() {
  listState.value = 'loading'
  try {
    guides.value = await guideAPI.list()
    listState.value = 'ready'
  } catch {
    listState.value = 'error'
  }
}
onMounted(loadList)

watch([() => route.params.id, listState, retryCount], async ([id], _, onCleanup) => {
  article.value = null
  articleError.value = false
  menuOpen.value = false
  if (listState.value !== 'ready' || !ordered.value.length) return
  if (!id) {
    let fragment = route.hash.slice(1)
    try { fragment = decodeURIComponent(fragment) } catch { /* Unknown fragments use the first guide. */ }
    const target = fragment ? ordered.value.find(item => item.slug === fragment) : undefined
    await router.replace({ ...guideLink((target ?? ordered.value[0]).id), query: route.query, hash: target ? '' : route.hash })
    return
  }
  if (typeof id !== 'string' || currentIndex.value === -1) return
  const selected = ordered.value[currentIndex.value]
  if (selected.slug && id !== selected.slug) {
    await router.replace({ ...guideLink(selected.id), query: route.query, hash: route.hash })
    return
  }
  let active = true
  onCleanup(() => { active = false })
  try {
    const result = await guideAPI.get(selected.id)
    if (active) article.value = result
  } catch {
    if (active) articleError.value = true
  }
})
</script>

<template>
  <AppLayout class="guide-reader-layout overflow-x-clip" :fullscreen="fullscreen">
    <section ref="pageTop" tabindex="-1" class="-mx-2 min-w-0 outline-none md:-mx-3 lg:-mx-4 [overflow-wrap:anywhere] text-gray-900 dark:text-gray-100" :aria-label="t('guideReader.title')" :style="{ '--guide-scroll-offset': `${readingOffset}px` }">
      <div ref="toolbar" class="sticky z-30 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur dark:border-dark-700 dark:bg-dark-900/95" :class="fullscreen ? 'top-0' : 'top-16'">
        <span class="hidden text-sm font-semibold sm:inline">{{ t('guideReader.title') }}</span>
        <div class="flex flex-wrap gap-2">
          <button v-if="article" type="button" class="btn btn-secondary inline-flex min-h-10 items-center gap-2 text-sm" @click="copyArticleLink">
            <Icon name="link" size="sm" aria-hidden="true" />{{ t('guideReader.copyArticleLink') }}
          </button>
          <button ref="fullscreenButton" data-testid="guide-fullscreen" type="button" class="btn btn-secondary inline-flex min-h-10 items-center gap-2 text-sm" :aria-pressed="fullscreen" @click="toggleFullscreen">
            <Icon :name="fullscreen ? 'minimize' : 'maximize'" size="sm" aria-hidden="true" />
            {{ t(fullscreen ? 'guideReader.exitFullscreen' : 'guideReader.enterFullscreen') }}
          </button>
        </div>
      </div>
      <div v-if="listState === 'loading'" class="card p-6" role="status">{{ t('guideReader.loadingList') }}</div>
      <div v-else-if="listState === 'error'" class="card space-y-4 p-6" role="alert">
        <p>{{ t('guideReader.listError') }}</p>
        <button class="btn btn-secondary" type="button" @click="loadList">{{ t('guideReader.retry') }}</button>
      </div>
      <div v-else-if="!guides.length" class="card space-y-4 p-6">
        <p>{{ t('guideReader.empty') }}</p>
        <ul v-if="legacyMenus.length" class="space-y-2">
          <li v-for="menu in legacyMenus" :key="menu.id">
            <RouterLink :to="{ name: 'CustomPage', params: { id: menu.id } }" class="btn btn-secondary">{{ menu.label.trim() }} <Icon name="arrowRight" size="sm" aria-hidden="true" /></RouterLink>
          </li>
        </ul>
        <a v-else-if="docUrl" :href="docUrl" class="btn btn-secondary">{{ t('guideReader.openDocs') }}</a>
      </div>
      <div v-else class="card grid items-start md:grid-cols-[13rem_minmax(0,1fr)]">
        <nav :aria-label="t('guideReader.articles')" class="relative z-20 min-w-0 p-3 md:sticky md:top-[var(--guide-scroll-offset)]">
          <GuideSearch :guide-api="guideAPI" @select="selectResult" />
          <button type="button" class="mt-2 flex w-full items-center justify-between py-2 font-semibold md:hidden" :aria-expanded="menuOpen" aria-controls="guide-index" @click="menuOpen = !menuOpen">
            {{ t('guideReader.articles') }} <Icon name="chevronDown" size="sm" :class="{ 'rotate-180': menuOpen }" aria-hidden="true" />
          </button>
          <div id="guide-index" class="mt-3 md:max-h-[calc(100dvh-var(--guide-scroll-offset)-6rem)] md:overflow-y-auto" :class="menuOpen ? 'block' : 'hidden md:block'">
            <h2 class="hidden px-2 text-base font-semibold md:block">{{ t('guideReader.catalog') }}</h2>
            <div v-for="[category, items] in groups" :key="category" class="mt-[15px] first-of-type:mt-5">
              <h3 class="mb-1 px-2 text-xs font-semibold text-gray-600 dark:text-dark-300">{{ category || t('guideReader.general') }}</h3>
              <ul>
                <li v-for="item in items" :key="item.id">
                  <RouterLink :to="guideLink(item.id)" class="block break-words rounded-md px-2 py-2 text-sm hover:bg-gray-100 dark:hover:bg-dark-700" exact-active-class="bg-primary-50 font-semibold text-primary-700 dark:bg-primary-950 dark:text-primary-300" @click="menuOpen = false">{{ normalizeDisplayText(item.title) }}</RouterLink>
                </li>
              </ul>
            </div>
          </div>
        </nav>
        <div class="min-w-0 border-t border-gray-200 p-4 dark:border-dark-700 md:min-h-96 md:border-l md:border-t-0 md:p-6">
          <p v-if="route.params.id && currentIndex < 0" role="status">{{ t('guideReader.unavailable') }}</p>
          <div v-else-if="articleError" role="alert" class="space-y-4">
            <p>{{ t('guideReader.articleError') }}</p>
            <button type="button" class="btn btn-secondary" @click="retryCount++">{{ t('guideReader.retry') }}</button>
          </div>
          <p v-else-if="!article" role="status">{{ t('guideReader.loadingArticle') }}</p>
          <template v-else>
            <GuideReaderArticle :article="article" :scroll-offset="readingOffset" :search="selection?.id === article.id ? selection.term : ''" />
            <footer v-if="previous || next" class="mt-10 grid grid-cols-2 gap-4 border-t border-gray-200 pt-5 dark:border-dark-700">
              <RouterLink v-if="previous" :to="guideLink(previous.id)" rel="prev" class="min-w-0 break-words text-sm hover:underline">
                <span class="mb-1 flex items-center gap-1 text-xs text-gray-600 dark:text-dark-300"><Icon name="arrowLeft" size="xs" aria-hidden="true" />{{ t('guideReader.previous') }}</span>{{ normalizeDisplayText(previous.title) }}
              </RouterLink>
              <RouterLink v-if="next" :to="guideLink(next.id)" rel="next" class="col-start-2 min-w-0 break-words text-right text-sm hover:underline">
                <span class="mb-1 flex items-center justify-end gap-1 text-xs text-gray-600 dark:text-dark-300">{{ t('guideReader.next') }}<Icon name="arrowRight" size="xs" aria-hidden="true" /></span>{{ normalizeDisplayText(next.title) }}
              </RouterLink>
            </footer>
          </template>
        </div>
      </div>
      <button v-if="showBackToTop && guides.length" type="button" class="fixed bottom-5 right-5 z-20 inline-flex min-h-11 items-center gap-2 rounded-full border border-gray-200 bg-white px-4 text-sm font-medium shadow-md hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-primary-500 dark:border-dark-600 dark:bg-dark-800 md:bottom-8 md:right-8" @click="backToTop">
        <Icon name="arrowUp" size="sm" aria-hidden="true" />{{ t('guideReader.backToTop') }}
      </button>
    </section>
  </AppLayout>
</template>

<style scoped>
/* A width transition would move the preserved paragraph after scroll restoration. */
.guide-reader-layout :deep(> .relative.min-h-screen) { transition: none; }
</style>
