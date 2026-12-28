<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onClickOutside } from '@vueuse/core'
import Icon from '@/components/icons/Icon.vue'
import BlobImage from '../components/BlobImage.vue'
import { createImageStudioDB } from '../storage'
import { importBatch, importedFilename, importMessage } from '../importBatch'
import { prepareImageImport, IMAGE_IMPORT_ACCEPT } from '../imageImport'
import type { EcommerceProject, ImageAsset, ImageHistory } from '../types'

const props = defineProps<{ userID: number }>()
const { t } = useI18n()
const db = createImageStudioDB(props.userID)
const projects = ref<EcommerceProject[]>([]), assets = ref<ImageAsset[]>([]), history = ref<ImageHistory[]>([])
const project = ref<EcommerceProject | null>(null), search = ref(''), pendingDelete = ref<string | null>(null)
const saving = ref(false), error = ref(''), savedAt = ref<number | null>(null), importing = ref(false)
const importWarning = ref('')
let closed = false
let timer: ReturnType<typeof setTimeout> | undefined, writeChain = Promise.resolve()
const sellingPointsText = computed({ get: () => project.value?.sellingPoints.join('\n') ?? '', set: (value: string) => { if (project.value) project.value.sellingPoints = value.split('\n').map(item => item.trim()).filter(Boolean) } })
const visibleProjects = computed(() => projects.value.filter(item => `${item.name} ${item.brand} ${item.sku} ${item.category}`.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())))
const picker = ref<HTMLElement>()
const pickerButton = ref<HTMLButtonElement>()
const searchInput = ref<HTMLInputElement>()
const pickerOpen = ref(false)
const expanded = ref(true)
function closePicker() {
  pickerOpen.value = false
  search.value = ''
}
function dismissPicker() {
  closePicker()
  pickerButton.value?.focus()
}
function toggleEditor() {
  closePicker()
  expanded.value = !expanded.value
}
function clearMissingImages() {
  const item = project.value
  if (!item) return
  const missing = missingAssetIDs.value
  if (item.primaryAssetID && missing.includes(item.primaryAssetID)) item.primaryAssetID = null
  item.secondaryAssetIDs = item.secondaryAssetIDs.filter(id => !missing.includes(id))
}
function togglePicker() {
  if (pickerOpen.value) return closePicker()
  pickerOpen.value = true
  nextTick(() => searchInput.value?.focus())
}
onClickOutside(picker, () => { if (!pendingDelete.value) closePicker() })
const cloneProject = (item: EcommerceProject) => structuredClone(toRaw(item))
const linkedAssetIDs = computed(() => new Set([project.value?.primaryAssetID, ...(project.value?.secondaryAssetIDs ?? [])].filter((id): id is string => Boolean(id))))
const missingAssetIDs = computed(() => [...linkedAssetIDs.value].filter(id => !assets.value.some(asset => asset.id === id)))

function emptyProject(): EcommerceProject {
  const now = Date.now()
  return { id: crypto.randomUUID(), name: t('ecommerceProjects.untitled'), createdAt: now, updatedAt: now, brand: '', sku: '', category: '', platforms: [], audience: '', sellingPoints: [], identity: { shape: '', color: '', material: '', logo: '', textDetails: '' }, identityLockedAt: null, primaryAssetID: null, secondaryAssetIDs: [], historyIDs: [], planSnapshot: { templateID: null, templateVersion: '', skillVersions: {}, parsedAt: null, promptSnapshots: [] } }
}
async function refresh() {
  try {
    const [savedProjects, savedAssets, savedHistory] = await Promise.all([db.listEcommerceProjects(), db.listAssets(), db.listHistory()])
    projects.value = savedProjects
    assets.value = savedAssets
    history.value = savedHistory
    error.value = ''
  } catch { error.value = t('ecommerceProjects.storageFailed') }
}
function select(item: EcommerceProject) {
  if (pickerOpen.value) dismissPicker()
  expanded.value = true
  if (project.value?.id === item.id) return
  importWarning.value = ''
  if (timer) void flushSave()
  savedAt.value = null
  project.value = cloneProject(item)
}
function queueSave(snapshot: EcommerceProject) {
  snapshot.updatedAt = Date.now()
  saving.value = true
  writeChain = writeChain.then(() => db.saveEcommerceProject(snapshot)).then(() => {
    projects.value = projects.value.some(item => item.id === snapshot.id)
      ? projects.value.map(item => item.id === snapshot.id ? snapshot : item)
      : [snapshot, ...projects.value]
    if (project.value?.id === snapshot.id) savedAt.value = snapshot.updatedAt
    error.value = ''
  }).catch(() => { error.value = t('ecommerceProjects.storageFailed') }).finally(() => { saving.value = Boolean(timer) })
  return writeChain
}
function flushSave() {
  if (timer) clearTimeout(timer)
  timer = undefined
  if (!project.value) return writeChain
  return queueSave(cloneProject(project.value))
}
function scheduleSave() {
  if (!project.value) return
  if (timer) clearTimeout(timer)
  saving.value = true
  timer = setTimeout(() => { timer = undefined; void flushSave() }, 350)
}

function createProject() {
  const created = emptyProject()
  select(created)
  scheduleSave()
}
function duplicateProject(item: EcommerceProject) {
  const copy = cloneProject(project.value?.id === item.id ? project.value : item)
  copy.id = crypto.randomUUID()
  copy.name = `${copy.name} ${t('ecommerceProjects.copySuffix')}`
  copy.sku = ''
  copy.createdAt = Date.now()
  copy.updatedAt = copy.createdAt
  select(copy)
  scheduleSave()
}
async function deleteProject(id: string) {
  try {
    if (project.value?.id === id && timer) { clearTimeout(timer); timer = undefined }
    await writeChain
    await db.deleteEcommerceProject(id)
    projects.value = projects.value.filter(item => item.id !== id)
    if (project.value?.id === id) {
      project.value = null
      if (projects.value.length) select(projects.value[0])
    }
    pendingDelete.value = null
  } catch { error.value = t('ecommerceProjects.storageFailed') }
}
async function addFiles(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  if (!project.value || files.length === 0) return
  const projectID = project.value.id, userID = props.userID
  const stale = () => closed || props.userID !== userID
  importing.value = true
  importWarning.value = ''
  try {
    const added: ImageAsset[] = []
    const report = await importBatch(files, stale, async file => {
      const image = await prepareImageImport(file)
      if (stale()) return
      const asset = { id: crypto.randomUUID(), name: importedFilename(file.name, image), image, createdAt: Date.now(), categoryID: null }
      await db.saveAsset(asset)
      added.push(asset)
    }, 'ecommerceProjects.storageFailed')
    if (!report || stale()) return
    if (project.value?.id === projectID) importWarning.value = importMessage(report, t)
    if (!added.length) return
    await writeChain
    if (stale()) return
    assets.value = [...assets.value, ...added]
    const target = project.value?.id === projectID ? project.value : projects.value.find(item => item.id === projectID)
    if (target) {
      const currentAssetIDs = new Set(assets.value.map(item => item.id))
      const needsPrimary = !target.primaryAssetID || !currentAssetIDs.has(target.primaryAssetID)
      if (needsPrimary) target.primaryAssetID = added[0]?.id ?? null
      target.secondaryAssetIDs = [...new Set([...target.secondaryAssetIDs.filter(id => currentAssetIDs.has(id)), ...added.slice(needsPrimary ? 1 : 0).map(item => item.id)])]
      if (project.value?.id === projectID) scheduleSave()
      else await queueSave(cloneProject(target))
    }
  } catch (cause) {
    await refresh()
    error.value = cause instanceof Error && cause.message.startsWith('imageStudio.errors.') ? t(cause.message) : t('ecommerceProjects.importFailed')
  } finally { importing.value = false }
}
function toggleSecondary(id: string) {
  if (!project.value) return
  project.value.secondaryAssetIDs = project.value.secondaryAssetIDs.includes(id) ? project.value.secondaryAssetIDs.filter(value => value !== id) : [...project.value.secondaryAssetIDs, id]
  scheduleSave()
}
function toggleHistory(id: string) {
  if (!project.value) return
  project.value.historyIDs = project.value.historyIDs.includes(id) ? project.value.historyIDs.filter(value => value !== id) : [...project.value.historyIDs, id]
  scheduleSave()
}
function togglePlatform(event: Event) {
  if (!project.value) return
  const input = event.currentTarget as HTMLInputElement
  project.value.platforms = input.checked ? [...new Set([...project.value.platforms, input.value])] : project.value.platforms.filter(value => value !== input.value)
  scheduleSave()
}
function setIdentityLocked(locked: boolean) {
  if (!project.value) return
  project.value.identityLockedAt = locked ? Date.now() : null
  scheduleSave()
}
async function exportBackup() {
  try {
    await flushSave()
    const file = await db.exportBackup()
    const url = URL.createObjectURL(file), anchor = document.createElement('a')
    anchor.href = url; anchor.download = 'image-studio-backup.json'; anchor.click(); URL.revokeObjectURL(url)
  } catch { error.value = t('ecommerceProjects.exportFailed') }
}
async function restoreBackup(event: Event) {
  const input = event.currentTarget as HTMLInputElement, file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    await flushSave()
    await db.importBackup(file)
    await refresh()
    const restored = projects.value.find(item => item.id === project.value?.id) ?? projects.value[0]
    project.value = null
    if (restored) select(restored)
  } catch { error.value = t('ecommerceProjects.restoreFailed') }
}
// Loading a project is not an edit. Flush pending edits before changing the active record.
watch(project, (value, previous) => {
  if (value === previous) scheduleSave()
}, { deep: true, flush: 'sync' })
onMounted(async () => {
  await refresh()
  if (!project.value && projects.value.length) select(projects.value[0])
})
onBeforeUnmount(() => {
  closed = true
  if (timer && project.value) void flushSave()
  void writeChain.finally(() => db.close())
})
</script>

<template>
  <section
    :data-editor-open="!!project && expanded"
    class="projects min-w-0 rounded-xl border border-gray-200 bg-white dark:border-dark-700 dark:bg-dark-900"
    :aria-label="t('ecommerceProjects.title')"
  >
    <header ref="picker" class="relative flex items-center gap-2 p-3">
      <button
        ref="pickerButton"
        type="button"
        data-project-picker
        class="flex min-h-9 min-w-0 max-w-xs flex-1 items-center gap-2 rounded-md px-1.5 text-sm font-semibold hover:bg-gray-50 dark:hover:bg-dark-800"
        :aria-expanded="pickerOpen"
        :aria-label="t('ecommerceProjects.title')"
        @click="togglePicker"
      >
        <Icon name="cube" size="md" class="shrink-0 text-primary-600 dark:text-primary-400" />
        <span :title="project?.name" class="truncate">{{ project?.name || t('ecommerceProjects.title') }}</span>
        <Icon name="chevronDown" size="sm" class="shrink-0 text-gray-500" :class="{ 'rotate-180': pickerOpen }" />
      </button>
      <div
        v-if="pickerOpen"
        @keydown.esc.stop.prevent="dismissPicker"
        class="project-menu absolute left-0 top-full z-30 grid gap-2 rounded-lg border border-gray-200 bg-white p-2 shadow-lg dark:border-dark-600 dark:bg-dark-900"
      >
        <div class="relative">
          <Icon name="search" size="sm" class="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            ref="searchInput"
            v-model="search"
            type="search"
            class="input pl-8"
            :aria-label="t('ecommerceProjects.search')"
            :placeholder="t('ecommerceProjects.search')"
          />
        </div>
        <ul class="max-h-[min(40dvh,20rem)] overflow-y-auto" :aria-label="t('ecommerceProjects.projectList')">
          <li
            v-for="item in visibleProjects"
            :key="item.id"
            class="flex items-center gap-1 rounded-md px-1.5 hover:bg-gray-50 dark:hover:bg-dark-800"
            :class="{ 'bg-primary-50 dark:bg-primary-950': item.id === project?.id }"
          >
            <button
              type="button"
              class="min-w-0 flex-1 py-2 text-left"
              :aria-current="project?.id === item.id ? 'true' : undefined"
              @click="select(item)"
            >
              <strong class="block truncate text-sm font-medium" :title="item.name">{{ item.name }}</strong>
              <span class="block truncate text-xs text-gray-500 dark:text-dark-300">
                {{ item.brand || t('ecommerceProjects.noBrand') }} · {{ item.sku || t('ecommerceProjects.noSku') }}
              </span>
            </button>
            <div class="flex shrink-0">
              <button
                type="button"
                class="menu-action hover:text-primary-600"
                :title="t('ecommerceProjects.duplicate')"
                :aria-label="t('ecommerceProjects.duplicate')"
                @click="duplicateProject(item)"
              >
                <Icon name="copy" size="sm" />
              </button>
              <button
                type="button"
                class="menu-action hover:text-red-600"
                :title="t('ecommerceProjects.delete')"
                :aria-label="t('ecommerceProjects.delete')"
                @click="pendingDelete = item.id"
              >
                <Icon name="trash" size="sm" />
              </button>
            </div>
          </li>
        </ul>
        <p v-if="!visibleProjects.length" class="py-2 text-center text-xs text-gray-500">
          {{ search ? t('ecommerceProjects.noResults') : t('ecommerceProjects.empty') }}
        </p>
        <div
          class="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 px-2 pt-2 text-xs font-medium dark:border-dark-700"
        >
          <button type="button" class="min-h-8 hover:text-primary-600" @click="exportBackup">
            {{ t('ecommerceProjects.export') }}
          </button>
          <label class="cursor-pointer py-2 hover:text-primary-600 focus-within:ring-2">
            {{ t('ecommerceProjects.restore') }}
            <input class="sr-only" type="file" accept="application/json" @change="restoreBackup" />
          </label>
        </div>
      </div>
      <button
        type="button"
        class="btn btn-primary btn-sm shrink-0 gap-1"
        :title="t('ecommerceProjects.create')"
        :aria-label="t('ecommerceProjects.create')"
        data-project-create
        :class="{ compact: project }"
        @click="createProject"
      >
        <Icon name="plus" size="sm" />
        <span>{{ t('ecommerceProjects.create') }}</span>
      </button>
      <button
        v-if="project"
        type="button"
        class="menu-action shrink-0"
        :aria-expanded="expanded"
        :aria-label="t(expanded ? 'ecommerceProjects.collapse' : 'ecommerceProjects.expand')"
        @click="toggleEditor"
      >
        <Icon :name="expanded ? 'chevronUp' : 'chevronDown'" size="sm" />
      </button>
    </header>
    <article
      v-if="project"
      v-show="expanded"
      :key="project.id"
      data-ecommerce-project-editor
      class="editor border-t border-gray-100 p-3 dark:border-dark-700"
    >
      <section class="min-w-0">
        <div class="flex flex-wrap items-center justify-between gap-1">
          <h3 class="text-sm font-semibold">{{ t('ecommerceProjects.productImages') }}</h3>
          <label
            class="flex min-h-8 cursor-pointer items-center gap-1 text-xs font-medium text-primary-700 focus-within:ring-2 dark:text-primary-300"
          >
            <Icon name="upload" size="sm" />
            {{ importing ? t('ecommerceProjects.importing') : t('ecommerceProjects.addImages') }}
            <input class="sr-only" type="file" multiple :accept="IMAGE_IMPORT_ACCEPT" :disabled="importing" @change="addFiles" />
          </label>
        </div>
        <p v-if="importWarning" role="alert" class="mt-2 text-sm text-red-700 dark:text-red-300">{{ importWarning }}</p>
        <div
          v-if="missingAssetIDs.length"
          role="alert"
          class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100"
        >
          <span>{{ t('ecommerceProjects.missingImages') }}</span>
          <button
            type="button"
            class="text-xs font-semibold underline"
            @click="clearMissingImages"
          >
            {{ t('ecommerceProjects.clearMissingImages') }}
          </button>
        </div>
        <div v-if="assets.length" class="asset-grid mt-1 grid max-h-60 gap-2 overflow-y-auto">
          <article v-for="asset in assets" :key="asset.id" class="min-w-0">
            <BlobImage
              :blob="asset.image"
              :alt="asset.name"
              class="aspect-square w-full rounded-md bg-gray-50 object-contain dark:bg-dark-800"
            />
            <div class="mt-1 flex flex-wrap gap-1 text-xs">
              <button
                type="button"
                :aria-pressed="project.primaryAssetID === asset.id"
                @click="project.primaryAssetID = asset.id"
              >
                {{ t(project.primaryAssetID === asset.id ? 'ecommerceProjects.primaryLabel' : 'ecommerceProjects.primary') }}
              </button>
              <button
                type="button"
                :aria-pressed="project.secondaryAssetIDs.includes(asset.id)"
                @click="toggleSecondary(asset.id)"
              >
                {{ t('ecommerceProjects.secondary') }}
              </button>
            </div>
          </article>
        </div>
        <p
          v-else
          class="my-1 rounded-md border border-dashed border-gray-300 px-3 py-5 text-center text-xs text-gray-500 dark:border-dark-600"
        >
          {{ t('ecommerceProjects.noImagesConcept') }}
        </p>
        <p v-if="assets.length" class="mt-2 text-xs text-gray-500 dark:text-dark-300">{{ t('ecommerceProjects.imageHelp') }}</p>
      </section>
      <section class="min-w-0">
        <div class="mb-2 flex flex-wrap items-center justify-between gap-1">
          <h3 class="text-sm font-semibold">{{ t('ecommerceProjects.details') }}</h3>
          <p class="text-xs text-gray-500 dark:text-dark-300" role="status">
            {{
              saving ? t('ecommerceProjects.saving') : savedAt ? t('ecommerceProjects.saved') : t('ecommerceProjects.localOnly')
            }}
          </p>
        </div>
        <div class="field-grid">
          <label class="field col-span-full">
            {{ t('ecommerceProjects.projectName') }}
            <input v-model.trim="project.name" maxlength="120" class="input mt-1" />
          </label>
          <label class="field">
            {{ t('ecommerceProjects.brand') }}
            <input v-model="project.brand" maxlength="256" class="input mt-1" />
          </label>
          <label class="field">
            {{ t('ecommerceProjects.sku') }}
            <input v-model="project.sku" maxlength="256" class="input mt-1" />
          </label>
          <label class="field">
            {{ t('ecommerceProjects.category') }}
            <input v-model="project.category" maxlength="256" class="input mt-1" />
          </label>
          <label class="field">
            {{ t('ecommerceProjects.audience') }}
            <input v-model="project.audience" maxlength="256" class="input mt-1" />
          </label>
          <fieldset class="col-span-full">
            <legend class="mb-1 text-xs text-gray-500">{{ t('ecommerceProjects.platforms') }}</legend>
            <div class="flex flex-wrap gap-x-2 gap-y-1 text-xs">
              <label
                v-for="platform in ['Amazon', 'Shopify', '淘宝', '小红书', '其他']"
                :key="platform"
                class="inline-flex min-h-7 items-center gap-1.5"
              >
                <input
                  type="checkbox"
                  class="accent-primary-600"
                  :value="platform"
                  :checked="project.platforms.includes(platform)"
                  @change="togglePlatform"
                />
                {{ platform }}
              </label>
            </div>
          </fieldset>
          <label class="field col-span-full">
            {{ t('ecommerceProjects.sellingPoints') }}
            <textarea
              v-model="sellingPointsText"
              class="input mt-1 min-h-16"
              :placeholder="t('ecommerceProjects.sellingPointsHint')"
            />
          </label>
        </div>
      </section>
      <details class="disclosure">
        <summary>
          {{ t('ecommerceProjects.identityTitle') }}
          <Icon v-if="project.identityLockedAt" name="lock" size="sm" class="inline text-primary-600" />
        </summary>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-xs text-gray-500">{{ t('ecommerceProjects.identityHelp') }}</p>
          </div>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :aria-pressed="Boolean(project.identityLockedAt)"
            @click="setIdentityLocked(!project.identityLockedAt)"
          >
            {{ t(project.identityLockedAt ? 'ecommerceProjects.unlockIdentity' : 'ecommerceProjects.lockIdentity') }}
          </button>
        </div>
        <div class="field-grid mt-2">
          <label v-for="field in (['shape','color','material','logo','textDetails'] as const)" :key="field" class="field">
            {{ t(`ecommerceProjects.identity.${field}`) }}
            <input
              v-model="project.identity[field]"
              :disabled="Boolean(project.identityLockedAt)"
              maxlength="2000"
              class="input mt-1"
            />
          </label>
        </div>
      </details>
      <details class="disclosure">
        <summary>{{ t('ecommerceProjects.history') }}</summary>
        <ul class="max-h-48 space-y-1 overflow-y-auto">
          <li
            v-for="item in history"
            :key="item.id"
            class="flex items-center gap-3 rounded border p-2 text-sm dark:border-dark-700"
          >
            <input
              :id="`history-${item.id}`"
              type="checkbox"
              :checked="project.historyIDs.includes(item.id)"
              @change="toggleHistory(item.id)"
            />
            <label :for="`history-${item.id}`" class="min-w-0 flex-1 truncate">{{ item.snapshot?.prompt }}</label>
            <span class="text-xs text-gray-500">{{ new Date(item.createdAt).toLocaleDateString() }}</span>
          </li>
        </ul>
        <p v-if="!history.length" class="mt-2 text-sm text-gray-500">{{ t('ecommerceProjects.noHistory') }}</p>
      </details>
    </article>
    <p v-else class="px-4 pb-4 text-xs text-gray-500 dark:text-dark-300">{{ t('ecommerceProjects.chooseProject') }}</p>

    <div v-if="pendingDelete" class="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`delete-project-${pendingDelete}`"
        class="w-full max-w-md rounded-xl bg-white p-5 shadow-xl dark:bg-dark-900"
      >
        <h3 :id="`delete-project-${pendingDelete}`" class="text-base font-semibold">
          {{ t('ecommerceProjects.confirmDelete') }}
        </h3>
        <p class="mt-2 text-sm text-gray-600 dark:text-dark-300">{{ t('ecommerceProjects.keepSharedAssets') }}</p>
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="btn btn-secondary" @click="pendingDelete = null">{{ t('common.cancel') }}</button>
          <button type="button" class="btn btn-danger" @click="deleteProject(pendingDelete!)">
            {{ t('ecommerceProjects.delete') }}
          </button>
        </div>
      </section>
    </div>
    <p
      v-if="error"
      role="alert"
      class="fixed bottom-4 right-4 z-[110] max-w-md rounded-lg bg-red-50 p-3 text-sm text-red-900 shadow-lg dark:bg-red-950 dark:text-red-100"
    >
      {{ error }}
    </p>
  </section>
</template>

<style scoped>
.projects { container: projects / inline-size; }
@container projects (max-width: 340px) {
  [data-project-create].compact span { display: none; }
  [data-project-create].compact { width: 34px; height: 34px; padding: 0; }
}
.project-menu { width: min(100%, 23rem); grid-template-columns: minmax(0,1fr); }
.menu-action { @apply grid h-9 w-9 place-items-center rounded-md text-gray-500 hover:bg-gray-100 dark:text-dark-300 dark:hover:bg-dark-700; }
.projects .input { @apply min-w-0 rounded-md py-1.5 text-sm; }
.projects input.input { height: 34px; }
.editor { display: grid; grid-template-columns: minmax(0,1fr); gap: 12px; }
.field-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 8px 10px; }
.field { @apply flex min-w-0 flex-col text-xs text-gray-600 dark:text-dark-300; }
.asset-grid { grid-template-columns: repeat(auto-fill, minmax(min(110px,100%), 1fr)); }
.asset-grid button { @apply min-h-7 flex-1 rounded bg-gray-50 px-1 text-gray-600 dark:bg-dark-800 dark:text-dark-200; }
.asset-grid button[aria-pressed=true] { @apply bg-primary-50 font-medium text-primary-800 dark:bg-primary-950 dark:text-primary-200; }
.disclosure { @apply col-span-full min-w-0 border-t border-gray-100 dark:border-dark-700; }
.disclosure summary { @apply cursor-pointer pt-2 text-sm font-medium marker:text-gray-400; }
.disclosure[open] summary { @apply pb-2; }
@container workspace (min-width: 620px) and (max-width: 959px) {
  .editor { grid-template-columns: minmax(230px, 1fr) minmax(0, 1.6fr); gap: 12px 20px; }
}
@container workspace (min-width: 960px) {
  .projects[data-editor-open=true] { position: sticky; top: 12px; z-index: 2; }
  .editor { max-height: max(360px, calc(100dvh - 156px)); overflow-y: auto; }
}
</style>
