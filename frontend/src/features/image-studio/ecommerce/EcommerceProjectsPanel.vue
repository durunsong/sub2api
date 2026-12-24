<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BlobImage from '../components/BlobImage.vue'
import { createImageStudioDB } from '../storage'
import { prepareImageImport, IMAGE_IMPORT_ACCEPT } from '../imageImport'
import type { EcommerceProject, ImageAsset, ImageHistory } from '../types'

const props = defineProps<{ userID: number }>()
const { t } = useI18n()
const db = createImageStudioDB(props.userID)
const projects = ref<EcommerceProject[]>([]), assets = ref<ImageAsset[]>([]), history = ref<ImageHistory[]>([])
const project = ref<EcommerceProject | null>(null), search = ref(''), pendingDelete = ref<string | null>(null)
const saving = ref(false), error = ref(''), savedAt = ref<number | null>(null), importing = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined, hydrating = false, writeChain = Promise.resolve()
const sellingPointsText = computed({ get: () => project.value?.sellingPoints.join('\n') ?? '', set: (value: string) => { if (project.value) project.value.sellingPoints = value.split('\n').map(item => item.trim()).filter(Boolean) } })
const visibleProjects = computed(() => projects.value.filter(item => `${item.name} ${item.brand} ${item.sku} ${item.category}`.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())))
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
  hydrating = true
  project.value = cloneProject(item)
  requestAnimationFrame(() => { hydrating = false })
}
function queueSave(snapshot: EcommerceProject) {
  snapshot.updatedAt = Date.now()
  saving.value = true
  writeChain = writeChain.then(() => db.saveEcommerceProject(snapshot)).then(() => {
    projects.value = projects.value.some(item => item.id === snapshot.id)
      ? projects.value.map(item => item.id === snapshot.id ? snapshot : item)
      : [snapshot, ...projects.value]
    savedAt.value = snapshot.updatedAt
    error.value = ''
  }).catch(() => { error.value = t('ecommerceProjects.storageFailed') }).finally(() => { saving.value = false })
  return writeChain
}
function flushSave() {
  if (timer) clearTimeout(timer)
  timer = undefined
  if (!project.value) return writeChain
  return queueSave(cloneProject(project.value))
}
function scheduleSave() {
  if (hydrating || !project.value) return
  if (timer) clearTimeout(timer)
  saving.value = true
  timer = setTimeout(() => { timer = undefined; void flushSave() }, 350)
}

function createProject() {
  const created = emptyProject()
  select(created)
  requestAnimationFrame(() => { hydrating = false; scheduleSave() })
}
function duplicateProject(item: EcommerceProject) {
  const copy = cloneProject(item)
  copy.id = crypto.randomUUID()
  copy.name = `${item.name} ${t('ecommerceProjects.copySuffix')}`
  copy.sku = ''
  copy.createdAt = Date.now()
  copy.updatedAt = copy.createdAt
  select(copy)
  requestAnimationFrame(() => { hydrating = false; scheduleSave() })
}
async function deleteProject(id: string) {
  try {
    if (project.value?.id === id && timer) { clearTimeout(timer); timer = undefined }
    await writeChain
    await db.deleteEcommerceProject(id)
    projects.value = projects.value.filter(item => item.id !== id)
    if (project.value?.id === id) project.value = null
    pendingDelete.value = null
  } catch { error.value = t('ecommerceProjects.storageFailed') }
}
async function addFiles(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  if (!project.value || files.length === 0) return
  const projectID = project.value.id
  importing.value = true
  try {
    const added: ImageAsset[] = []
    for (const file of files) {
      const image = await prepareImageImport(file)
      const asset = { id: crypto.randomUUID(), name: file.name, image, createdAt: Date.now(), categoryID: null }
      await db.saveAsset(asset)
      added.push(asset)
    }
    assets.value = [...assets.value, ...added]
    const target = project.value?.id === projectID ? project.value : projects.value.find(item => item.id === projectID)
    if (target) {
      const currentAssetIDs = new Set(assets.value.map(item => item.id))
      const needsPrimary = !target.primaryAssetID || !currentAssetIDs.has(target.primaryAssetID)
      if (needsPrimary) target.primaryAssetID = added[0]?.id ?? null
      target.secondaryAssetIDs = [...new Set([...target.secondaryAssetIDs.filter(id => currentAssetIDs.has(id)), ...added.slice(needsPrimary ? 1 : 0).map(item => item.id)])]
      if (project.value?.id === projectID) scheduleSave()
      else await db.saveEcommerceProject(target)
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
  try { await flushSave(); await db.importBackup(file); await refresh() } catch { error.value = t('ecommerceProjects.restoreFailed') }
}
watch(project, scheduleSave, { deep: true })
onMounted(() => { void refresh() })
onBeforeUnmount(() => {
  if (timer && project.value) { void flushSave().finally(() => db.close()) }
  else db.close()
})
</script>

<template>
  <section class="mx-auto grid max-w-7xl gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]" :aria-label="t('ecommerceProjects.title')">
    <aside class="min-w-0 rounded-xl border border-gray-200 bg-white p-4 dark:border-dark-700 dark:bg-dark-900">
      <div class="flex items-center justify-between gap-3"><h2 class="text-base font-semibold">{{ t('ecommerceProjects.title') }}</h2><button type="button" class="btn btn-primary btn-sm" data-project-create @click="createProject">{{ t('ecommerceProjects.create') }}</button></div>
      <label class="mt-4 block text-xs text-gray-500">{{ t('ecommerceProjects.search') }}<input v-model="search" type="search" class="input mt-1 w-full" /></label>
      <ul class="mt-4 space-y-2" :aria-label="t('ecommerceProjects.projectList')">
        <li v-for="item in visibleProjects" :key="item.id" class="rounded-lg border border-gray-200 p-2 dark:border-dark-700">
          <button type="button" class="block min-h-10 w-full text-left" :aria-current="project?.id === item.id ? 'true' : undefined" @click="select(item)"><strong class="block truncate text-sm">{{ item.name }}</strong><span class="text-xs text-gray-500">{{ item.brand || t('ecommerceProjects.noBrand') }} · {{ item.sku || t('ecommerceProjects.noSku') }}</span></button>
          <div class="mt-2 flex gap-3"><button type="button" class="text-xs text-primary-700 dark:text-primary-300" @click="duplicateProject(item)">{{ t('ecommerceProjects.duplicate') }}</button><button type="button" class="text-xs text-red-700 dark:text-red-300" @click="pendingDelete = item.id">{{ t('ecommerceProjects.delete') }}</button></div>
        </li>
      </ul>
      <p v-if="!visibleProjects.length" class="py-6 text-center text-sm text-gray-500">{{ search ? t('ecommerceProjects.noResults') : t('ecommerceProjects.empty') }}</p>
      <div class="mt-4 flex flex-wrap gap-2 border-t border-gray-200 pt-3 dark:border-dark-700"><button type="button" class="btn btn-secondary btn-sm" @click="exportBackup">{{ t('ecommerceProjects.export') }}</button><label class="btn btn-secondary btn-sm cursor-pointer">{{ t('ecommerceProjects.restore') }}<input class="sr-only" type="file" accept="application/json" @change="restoreBackup" /></label></div>
    </aside>

    <article v-if="project" class="min-w-0 rounded-xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-dark-700 dark:bg-dark-900" data-ecommerce-project-editor>
      <header class="mb-5 flex flex-wrap items-center justify-between gap-3"><label class="min-w-[12rem] flex-1 text-xs text-gray-500">{{ t('ecommerceProjects.projectName') }}<input v-model.trim="project.name" maxlength="120" class="input mt-1 w-full" /></label><p class="text-xs text-gray-500" role="status" aria-live="polite">{{ saving ? t('ecommerceProjects.saving') : savedAt ? t('ecommerceProjects.saved') : t('ecommerceProjects.localOnly') }}</p></header>
      <div class="grid gap-4 sm:grid-cols-2">
        <label class="field">{{ t('ecommerceProjects.brand') }}<input v-model="project.brand" maxlength="256" class="input mt-1" /></label>
        <label class="field">{{ t('ecommerceProjects.sku') }}<input v-model="project.sku" maxlength="256" class="input mt-1" /></label>
        <label class="field">{{ t('ecommerceProjects.category') }}<input v-model="project.category" maxlength="256" class="input mt-1" /></label>
        <label class="field">{{ t('ecommerceProjects.audience') }}<input v-model="project.audience" maxlength="256" class="input mt-1" /></label>
        <fieldset class="sm:col-span-2"><legend class="mb-2 text-xs text-gray-500">{{ t('ecommerceProjects.platforms') }}</legend><div class="flex flex-wrap gap-4 text-sm"><label v-for="platform in ['Amazon', 'Shopify', '淘宝', '小红书', '其他']" :key="platform" class="inline-flex items-center gap-2"><input type="checkbox" :value="platform" :checked="project.platforms.includes(platform)" @change="togglePlatform" />{{ platform }}</label></div></fieldset>
        <label class="field sm:col-span-2">{{ t('ecommerceProjects.sellingPoints') }}<textarea v-model="sellingPointsText" class="input mt-1 min-h-20" :placeholder="t('ecommerceProjects.sellingPointsHint')" /></label>
      </div>
      <section class="mt-6 rounded-lg border border-gray-200 p-4 dark:border-dark-700">
        <div class="flex flex-wrap items-center justify-between gap-3"><div><h3 class="font-semibold">{{ t('ecommerceProjects.identityTitle') }}</h3><p class="mt-1 text-xs text-gray-500">{{ t('ecommerceProjects.identityHelp') }}</p></div><button type="button" class="btn btn-secondary btn-sm" :aria-pressed="Boolean(project.identityLockedAt)" @click="setIdentityLocked(!project.identityLockedAt)">{{ t(project.identityLockedAt ? 'ecommerceProjects.unlockIdentity' : 'ecommerceProjects.lockIdentity') }}</button></div>
        <div class="mt-4 grid gap-3 sm:grid-cols-2"><label v-for="field in (['shape','color','material','logo','textDetails'] as const)" :key="field" class="field">{{ t(`ecommerceProjects.identity.${field}`) }}<input v-model="project.identity[field]" :disabled="Boolean(project.identityLockedAt)" maxlength="2000" class="input mt-1" /></label></div>
      </section>
      <section class="mt-6"><div class="flex items-center justify-between gap-3"><div><h3 class="font-semibold">{{ t('ecommerceProjects.productImages') }}</h3><p class="mt-1 text-xs text-gray-500">{{ t('ecommerceProjects.imageHelp') }}</p></div><label class="btn btn-secondary btn-sm cursor-pointer">{{ importing ? t('ecommerceProjects.importing') : t('ecommerceProjects.addImages') }}<input class="sr-only" type="file" multiple :accept="IMAGE_IMPORT_ACCEPT" :disabled="importing" @change="addFiles" /></label></div>
        <div v-if="missingAssetIDs.length" role="alert" class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100"><span>{{ t('ecommerceProjects.missingImages') }}</span><button type="button" class="text-xs font-semibold underline" @click="project.primaryAssetID = null; project.secondaryAssetIDs = project.secondaryAssetIDs.filter(id => !missingAssetIDs.includes(id)); scheduleSave()">{{ t('ecommerceProjects.clearMissingImages') }}</button></div>
        <div class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4"><article v-for="asset in assets" :key="asset.id" class="overflow-hidden rounded-lg border p-2 dark:border-dark-700"><BlobImage :blob="asset.image" :alt="asset.name" class="aspect-square w-full rounded object-cover" /><div class="mt-2 flex flex-wrap gap-2 text-xs"><button type="button" :aria-pressed="project.primaryAssetID === asset.id" @click="project.primaryAssetID = asset.id">{{ t('ecommerceProjects.primary') }}</button><button type="button" :aria-pressed="project.secondaryAssetIDs.includes(asset.id)" @click="toggleSecondary(asset.id)">{{ t('ecommerceProjects.secondary') }}</button></div><p class="mt-1 truncate text-xs text-gray-500">{{ asset.name }}</p></article></div>
        <p v-if="!assets.length" class="mt-3 rounded-md bg-gray-50 p-3 text-sm text-gray-600 dark:bg-dark-800 dark:text-dark-300">{{ t('ecommerceProjects.noImagesConcept') }}</p>
      </section>
      <section class="mt-6"><h3 class="font-semibold">{{ t('ecommerceProjects.history') }}</h3><ul class="mt-2 space-y-2"><li v-for="item in history" :key="item.id" class="flex items-center gap-3 rounded border p-2 text-sm dark:border-dark-700"><input :id="`history-${item.id}`" type="checkbox" :checked="project.historyIDs.includes(item.id)" @change="toggleHistory(item.id)" /><label :for="`history-${item.id}`" class="min-w-0 flex-1 truncate">{{ item.snapshot.prompt }}</label><span class="text-xs text-gray-500">{{ new Date(item.createdAt).toLocaleDateString() }}</span></li></ul><p v-if="!history.length" class="mt-2 text-sm text-gray-500">{{ t('ecommerceProjects.noHistory') }}</p></section>
    </article>
    <div v-else class="flex min-h-64 items-center justify-center rounded-xl border border-dashed border-gray-300 text-sm text-gray-500 dark:border-dark-700">{{ t('ecommerceProjects.chooseProject') }}</div>

    <div v-if="pendingDelete" class="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" role="presentation"><section role="dialog" aria-modal="true" :aria-labelledby="`delete-project-${pendingDelete}`" class="w-full max-w-md rounded-xl bg-white p-5 shadow-xl dark:bg-dark-900"><h3 :id="`delete-project-${pendingDelete}`" class="text-base font-semibold">{{ t('ecommerceProjects.confirmDelete') }}</h3><p class="mt-2 text-sm text-gray-600 dark:text-dark-300">{{ t('ecommerceProjects.keepSharedAssets') }}</p><div class="mt-5 flex justify-end gap-2"><button type="button" class="btn btn-secondary" @click="pendingDelete = null">{{ t('common.cancel') }}</button><button type="button" class="btn btn-danger" @click="deleteProject(pendingDelete!)">{{ t('ecommerceProjects.delete') }}</button></div></section></div>
    <p v-if="error" role="alert" class="fixed bottom-4 right-4 z-[110] max-w-md rounded-lg bg-red-50 p-3 text-sm text-red-900 shadow-lg dark:bg-red-950 dark:text-red-100">{{ error }}</p>
  </section>
</template>

<style scoped>
.field { display: flex; min-width: 0; flex-direction: column; font-size: 0.75rem; color: rgb(107 114 128); }
</style>
