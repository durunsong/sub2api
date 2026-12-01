<script setup lang="ts">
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
  if (selection.value?.id !== id) selection.value = null
})
onMounted(() => {
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
})
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
const menuOpen = ref(false)
const legacyMenus = computed(() => (app.cachedPublicSettings?.custom_menu_items ?? []).filter(isLegacyGuideMenu))
const docUrl = computed(() => sanitizeUrl(app.cachedPublicSettings?.doc_url || app.docUrl || ''))
const groups = computed(() => groupGuides(guides.value, locale.value))
const ordered = computed(() => groups.value.flatMap(([, items]) => items))
const currentIndex = computed(() => ordered.value.findIndex(item => item.id === route.params.id))
const previous = computed(() => ordered.value[currentIndex.value - 1])
const next = computed(() => ordered.value[currentIndex.value + 1])
const guideLink = (id: string) => ({ name: 'Guides', params: { id } })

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
    await router.replace({ ...guideLink(ordered.value[0].id), query: route.query, hash: route.hash })
    return
  }
  if (typeof id !== 'string' || currentIndex.value === -1) return
  let active = true
  onCleanup(() => { active = false })
  try {
    const result = await guideAPI.get(id)
    if (active) article.value = result
  } catch {
    if (active) articleError.value = true
  }
})
</script>

<template>
  <AppLayout class="overflow-x-clip">
    <section ref="pageTop" tabindex="-1" class="-mx-2 min-w-0 outline-none md:-mx-3 lg:-mx-4 [overflow-wrap:anywhere] text-gray-900 dark:text-gray-100" :aria-label="t('guideReader.title')">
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
        <nav :aria-label="t('guideReader.articles')" class="relative z-20 min-w-0 p-3 md:sticky md:top-20">
          <GuideSearch :guide-api="guideAPI" @select="selectResult" />
          <button type="button" class="mt-2 flex w-full items-center justify-between py-2 font-semibold md:hidden" :aria-expanded="menuOpen" aria-controls="guide-index" @click="menuOpen = !menuOpen">
            {{ t('guideReader.articles') }} <Icon name="chevronDown" size="sm" :class="{ 'rotate-180': menuOpen }" aria-hidden="true" />
          </button>
          <div id="guide-index" class="mt-3 md:max-h-[calc(100vh-10rem)] md:overflow-y-auto" :class="menuOpen ? 'block' : 'hidden md:block'">
            <h2 class="hidden px-2 text-base font-semibold md:block">{{ t('guideReader.catalog') }}</h2>
            <div v-for="[category, items] in groups" :key="category" class="mt-[15px] first-of-type:mt-5">
              <h3 class="mb-1 px-2 text-xs font-semibold text-gray-600 dark:text-dark-300">{{ category || t('guideReader.general') }}</h3>
              <ul>
                <li v-for="item in items" :key="item.id">
                  <RouterLink :to="guideLink(item.id)" class="block break-words rounded-md px-2 py-2 text-sm hover:bg-gray-100 dark:hover:bg-dark-700" exact-active-class="bg-primary-50 font-semibold text-primary-700 dark:bg-primary-950 dark:text-primary-300" @click="menuOpen = false">{{ item.title }}</RouterLink>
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
            <GuideReaderArticle :article="article" :search="selection?.id === article.id ? selection.term : ''" />
            <footer v-if="previous || next" class="mt-10 grid grid-cols-2 gap-4 border-t border-gray-200 pt-5 dark:border-dark-700">
              <RouterLink v-if="previous" :to="guideLink(previous.id)" rel="prev" class="min-w-0 break-words text-sm hover:underline">
                <span class="mb-1 flex items-center gap-1 text-xs text-gray-600 dark:text-dark-300"><Icon name="arrowLeft" size="xs" aria-hidden="true" />{{ t('guideReader.previous') }}</span>{{ previous.title }}
              </RouterLink>
              <RouterLink v-if="next" :to="guideLink(next.id)" rel="next" class="col-start-2 min-w-0 break-words text-right text-sm hover:underline">
                <span class="mb-1 flex items-center justify-end gap-1 text-xs text-gray-600 dark:text-dark-300">{{ t('guideReader.next') }}<Icon name="arrowRight" size="xs" aria-hidden="true" /></span>{{ next.title }}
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
