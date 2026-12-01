<template>
  <AppLayout>
    <div class="mx-auto max-w-7xl space-y-5 text-gray-900 dark:text-gray-100">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-2xl font-semibold tracking-tight">{{ t('guideManager.title') }}</h1>
        <button type="button" class="btn btn-secondary" :disabled="!loaded || locked" @click="switchGuide(null)">
          {{ t('guideManager.newGuide') }}
        </button>
      </header>
      <div v-if="error" role="alert" class="flex flex-wrap items-center gap-3 text-sm text-red-700 dark:text-red-300">
        {{ t(`guideManager.${error}`) }}
        <button v-if="!loaded" type="button" class="btn btn-secondary" :disabled="busy" @click="load">{{ t('guideManager.retry') }}</button>
      </div>
      <p v-if="!loaded && busy" role="status">{{ t('guideManager.loading') }}</p>
      <div v-if="loaded" class="grid items-start gap-5 lg:grid-cols-[minmax(15rem,1fr)_minmax(0,3fr)]">
        <GuideManagerLibrary :guides="guides" :selected="selected?.id" :disabled="locked" @select="switchGuide" />
        <section class="card min-w-0 space-y-5 p-4 sm:p-6" :aria-busy="busy">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="text-lg font-semibold">{{ t(selected ? 'guideManager.editGuide' : 'guideManager.newGuide') }}</h2>
            <div class="flex flex-wrap items-baseline gap-3 text-sm">
              <p aria-live="polite" class="text-gray-600 dark:text-gray-400">{{ feedback }}</p>
              <button v-if="dirty" type="button" class="text-primary-700 hover:underline dark:text-primary-300" :disabled="locked" @click="discardEdits">
                {{ t('guideManager.discard') }}
              </button>
            </div>
          </div>
          <div v-if="stale" role="alert" class="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            <p>{{ t('guideManager.stale') }}</p>
            <button type="button" class="btn btn-secondary" :disabled="locked" @click="reload">{{ t('guideManager.reload') }}</button>
          </div>
          <fieldset :disabled="locked" class="min-w-0 space-y-5">
            <div>
              <label for="guide-title" class="input-label">{{ t('guideManager.titleLabel') }}</label>
              <input id="guide-title" v-model="form.title" class="input" required aria-describedby="guide-title-limit" :aria-invalid="!validTitle" />
              <p id="guide-title-limit" class="mt-1 text-xs" :class="limitStyle(!validTitle && dirty)">
                {{ t('guideManager.titleLimit', { count: titleLength }) }}
              </p>
            </div>
            <div class="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(8rem,1fr)]">
              <div>
                <label class="input-label" for="guide-category">{{ t('guideManager.category') }}</label>
                <input id="guide-category" v-model="form.category" class="input" list="guide-categories" aria-describedby="guide-category-limit" :aria-invalid="!validCategory" />
                <p id="guide-category-limit" class="mt-1 text-xs" :class="limitStyle(!validCategory)">
                  {{ t('guideManager.categoryLimit', { count: categoryLength }) }}
                </p>
                <datalist id="guide-categories"><option v-for="category in categories" :key="category" :value="category" /></datalist>
              </div>
              <div>
                <label class="input-label" for="guide-order">{{ t('guideManager.order') }}</label>
                <input id="guide-order" v-model.number="form.sort_order" class="input" type="number" step="1" aria-describedby="guide-order-hint" />
                <p id="guide-order-hint" class="mt-1 text-xs text-gray-500 dark:text-gray-400">{{ t('guideManager.orderHint') }}</p>
              </div>
            </div>
            <div>
              <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label for="guide-content" class="text-sm font-medium">{{ t('guideManager.body') }}</label>
                <div class="flex gap-1 rounded-lg bg-gray-100 p-1 dark:bg-dark-800">
                  <button v-for="mode in (['write', 'preview'] as const)" :key="mode" type="button"
                    class="rounded-md px-3 py-1 text-sm" :aria-pressed="mode === editorMode"
                    :class="{ 'bg-white font-medium shadow-sm dark:bg-dark-600': mode === editorMode }" @click="editorMode = mode">
                    {{ t(`guideManager.${mode}`) }}
                  </button>
                </div>
              </div>
              <GuideMarkdownEditor v-if="editorMode === 'write'" :key="selected?.id" v-model="form.content" :invalid="!validContent" />
              <div v-else class="min-h-64 overflow-x-auto rounded-lg border border-gray-200 p-4 dark:border-dark-700">
                <div v-if="hasBody" ref="previewBody" class="guide-markdown markdown-body break-words" v-html="previewHtml" />
                <p v-else class="text-sm text-gray-500 dark:text-gray-400">{{ t('guideManager.emptyPreview') }}</p>
              </div>
              <p id="guide-content-limit" class="mt-1 text-xs" :class="limitStyle(!validContent)">
                {{ t('guideManager.contentLimit', { count: n(contentBytes) }) }}
              </p>
              <p v-if="!hasBody" id="guide-blank-hint" class="mt-1 text-sm text-gray-600 dark:text-gray-400">{{ t('guideManager.blankDraft') }}</p>
            </div>
          </fieldset>
          <footer class="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-4 dark:border-dark-700">
            <button type="button" class="btn btn-primary" :disabled="!canSave" @click="save">{{ t('guideManager.save') }}</button>
            <button v-if="selected" type="button" class="btn btn-secondary" :aria-describedby="!hasBody ? 'guide-blank-hint' : undefined" :disabled="!canPublish" @click="changeStatus('publish')">{{ t('guideManager.publish') }}</button>
            <button v-if="selected?.published" type="button" class="btn btn-secondary" :disabled="!canAct" @click="changeStatus('unpublish')">{{ t('guideManager.unpublish') }}</button>
            <button v-if="selected && !selected.published" type="button" class="btn ml-auto text-red-700 dark:text-red-400" :disabled="!canAct" @click="changeStatus('remove')">{{ t('guideManager.remove') }}</button>
          </footer>
        </section>
      </div>
      <ConfirmDialog v-if="confirmation" :show="true" :danger="true" :title="t(`guideManager.${confirmation}`)"
        :message="t(`guideManager.${confirmation}Message`, { title: selected?.title })" :confirm-text="t(`guideManager.${confirmation}`)"
        :cancel-text="t('guideManager.cancel')" @cancel="answer(false)" @confirm="answer(true)" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave } from 'vue-router'
import { guideAdminAPI, type GuideDraft } from '@/api/guides'
import AppLayout from '@/components/layout/AppLayout.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { renderGuideMarkdown } from '@/utils/guideMarkdown'
import { useGuideCodeCopy } from '@/composables/useGuideCodeCopy'
import '@/styles/announcement-markdown.css'
import '@/styles/guide-markdown.css'
import GuideManagerLibrary from './GuideManagerLibrary.vue'
import GuideMarkdownEditor from './GuideMarkdownEditor.vue'

const { t, n } = useI18n()
const guides = ref<GuideDraft[]>([])
const selected = ref<GuideDraft | null>(null)
function fields(guide: GuideDraft | null) {
  return { title: guide?.title ?? '', category: guide?.category ?? '', sort_order: guide?.sort_order ?? 0, content: guide?.content ?? '' }
}
const form = ref(fields(null))
// Match the Unicode White_Space set used by the backend for metadata and publication.
const trimMetadata = (value: string) => value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
const title = computed(() => trimMetadata(form.value.title))
const category = computed(() => trimMetadata(form.value.category))
const titleLength = computed(() => Array.from(title.value).length)
const categoryLength = computed(() => Array.from(category.value).length)
const encoder = new TextEncoder()
const contentBytes = computed(() => encoder.encode(form.value.content).byteLength)
const validTitle = computed(() => titleLength.value >= 1 && titleLength.value <= 160)
const validCategory = computed(() => categoryLength.value <= 80)
const validContent = computed(() => contentBytes.value <= 1024 * 1024)
const hasBody = computed(() => /\P{White_Space}/u.test(form.value.content))
const limitStyle = (invalid: boolean) => invalid ? 'text-red-700 dark:text-red-300' : 'text-gray-500 dark:text-gray-400'
const editorMode = ref<'write' | 'preview'>('write')
const previewHtml = computed(() => renderGuideMarkdown(form.value.content).html)
const previewBody = ref<HTMLElement>()
useGuideCodeCopy(previewBody, () => previewHtml.value)
const categories = computed(() => [...new Set(guides.value.map(guide => guide.category).filter(Boolean))])
const dirty = computed(() => {
  const original = fields(selected.value)
  return (Object.keys(original) as (keyof typeof original)[]).some(key => original[key] !== form.value[key])
})
const loaded = ref(false)
const busy = ref(false)
const staleIds = ref(new Set<string>())
const stale = computed(() => !!selected.value && staleIds.value.has(selected.value.id))
const error = ref<'loadFailed' | 'actionFailed' | null>(null)
const notice = ref<'saved' | 'published' | 'unpublished' | 'removed' | null>(null)
const feedback = computed(() => {
  if (busy.value) return t('guideManager.working')
  if (dirty.value) return t('guideManager.unsaved')
  return notice.value ? t(`guideManager.${notice.value}`) : ''
})
type Confirmation = 'discard' | 'remove' | 'unpublish'
const confirmation = ref<Confirmation | null>(null)
let resolveAnswer: ((value: boolean) => void) | undefined
const locked = computed(() => busy.value || !!confirmation.value)
const canSave = computed(() => loaded.value && !locked.value && !stale.value && dirty.value &&
  validTitle.value && validCategory.value && validContent.value && Number.isSafeInteger(form.value.sort_order))
const canAct = computed(() => !!selected.value && !locked.value && !dirty.value && !stale.value)
const canPublish = computed(() => canAct.value && hasBody.value && (!selected.value?.published || selected.value.has_changes))

function ask(action: Confirmation) {
  return new Promise<boolean>(resolve => { confirmation.value = action; resolveAnswer = resolve })
}
function answer(accepted: boolean) {
  confirmation.value = null
  resolveAnswer?.(accepted)
  resolveAnswer = undefined
}
function allowDiscard() {
  return !locked.value && (!dirty.value || ask('discard'))
}
onBeforeRouteLeave(() => !loaded.value || allowDiscard())
function beforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value || busy.value && loaded.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(() => { window.addEventListener('beforeunload', beforeUnload); void load() })
onBeforeUnmount(() => { window.removeEventListener('beforeunload', beforeUnload); answer(false) })

function select(guide: GuideDraft | null) {
  selected.value = guide
  form.value = fields(guide)
  error.value = null
  notice.value = null
  editorMode.value = 'write'
}
async function discardEdits() {
  if (await allowDiscard()) select(selected.value)
}
async function switchGuide(guide: GuideDraft | null) {
  if (guide && guide.id === selected.value?.id) return
  if (await allowDiscard()) select(guide)
}
async function load() {
  if (locked.value) return
  busy.value = true
  error.value = null
  try {
    const rows = await guideAdminAPI.list()
    guides.value = rows
    select(rows.find(row => row.id === selected.value?.id) ?? rows[0] ?? null)
    staleIds.value.clear()
    loaded.value = true
  } catch {
    error.value = 'loadFailed'
  } finally { busy.value = false }
}
async function reload() {
  if (await allowDiscard()) await load()
}
function acceptDraft(guide: GuideDraft) {
  const index = guides.value.findIndex(row => row.id === guide.id)
  if (index === -1) guides.value.push(guide)
  else guides.value[index] = guide
  select(guide)
}
async function mutate(action: () => Promise<void>) {
  if (locked.value) return
  busy.value = true
  error.value = null
  notice.value = null
  try { await action() } catch (err) {
    const status = (err as { status?: number } | null)?.status
    if (selected.value && (status === 409 || status === 412 || status === 404)) staleIds.value.add(selected.value.id)
    else error.value = 'actionFailed'
  } finally { busy.value = false }
}
async function save() {
  if (!canSave.value) return
  const guide = selected.value
  const input = { ...form.value, title: title.value, category: category.value }
  await mutate(async () => {
    acceptDraft(guide ? await guideAdminAPI.update(guide.id, { ...input, revision: guide.revision }) : await guideAdminAPI.create(input))
    notice.value = 'saved'
  })
}
async function changeStatus(action: 'publish' | 'unpublish' | 'remove') {
  const guide = selected.value
  if (!guide || !canAct.value || (action === 'publish' && !canPublish.value)) return
  if (action === 'remove' && guide.published) return
  if (action !== 'publish' && !await ask(action)) return
  await mutate(async () => {
    if (action === 'remove') {
      await guideAdminAPI.remove(guide.id, guide.revision)
      guides.value = guides.value.filter(row => row.id !== guide.id)
      select(guides.value[0] ?? null)
      notice.value = 'removed'
    } else {
      acceptDraft(await guideAdminAPI[action](guide.id, guide.revision))
      notice.value = action === 'publish' ? 'published' : 'unpublished'
    }
  })
}
</script>
