<template>
  <BaseDialog :show="show" :title="t('admin.groups.batchSort.title')" width="wide"
    :show-close-button="!saving" :close-on-escape="!saving && !dragging" @close="close">
    <div v-if="loading" class="py-12 text-center text-sm text-gray-500" role="status">{{ t('common.loading') }}</div>
    <div v-else-if="loadError" class="space-y-3 py-8 text-center">
      <p role="alert" class="text-sm text-red-600 dark:text-red-400">{{ loadError }}</p>
      <button type="button" class="btn btn-secondary" data-testid="group-sort-retry" @click="load">{{ t('admin.groups.batchSort.retry') }}</button>
    </div>
    <div v-else class="space-y-4">
      <p class="text-sm text-gray-500 dark:text-gray-400">{{ t('admin.groups.batchSort.hint') }}</p>
      <div class="grid gap-5 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <section class="min-w-0 space-y-3" :aria-label="t('admin.groups.batchSort.selectGroups')">
          <div class="flex items-center justify-between gap-2">
            <h4 class="font-medium text-gray-900 dark:text-white">{{ t('admin.groups.batchSort.selectGroups') }}</h4>
            <button type="button" class="sort-text-button" :disabled="locked || !selected.size" @click="selected = new Set()">{{ t('admin.groups.batchSort.clearSelection') }}</button>
          </div>
          <input v-model="sourceSearch" type="search" class="input w-full" :placeholder="t('admin.groups.batchSort.search')"
            :aria-label="t('admin.groups.batchSort.search')" :disabled="locked" data-testid="group-sort-source-search" />
          <div class="sort-source-list space-y-1 overflow-y-auto overscroll-contain pr-1">
            <label v-for="group in visibleGroups" :key="group.id" class="flex cursor-pointer items-start gap-3 rounded-lg p-3"
              :class="selected.has(group.id) ? 'bg-primary-50 dark:bg-primary-900/20' : 'hover:bg-gray-50 dark:hover:bg-dark-700'">
              <input type="checkbox" class="mt-1 h-4 w-4 shrink-0 accent-primary-600" :checked="selected.has(group.id)" :disabled="locked"
                :data-select-group="group.id" :aria-label="t('admin.groups.batchSort.selectGroup', { name: group.name })" @change="toggle(group.id)" />
              <span class="min-w-0 break-words text-sm text-gray-900 dark:text-white">{{ group.name }}
                <span class="mt-1 block text-xs text-gray-500 dark:text-gray-400">ID {{ group.id }}</span>
              </span>
            </label>
            <p v-if="!visibleGroups.length" class="py-8 text-center text-sm text-gray-500 dark:text-gray-400">{{ t(groups.length ? 'admin.groups.batchSort.noMatch' : 'admin.groups.batchSort.empty') }}</p>
          </div>
          <button ref="dragHandle" type="button" data-testid="group-sort-drag"
            class="flex w-full touch-none select-none items-center gap-3 rounded-xl border border-dashed border-primary-400 bg-primary-50 p-4 text-left text-primary-700 disabled:cursor-default disabled:opacity-50 dark:bg-primary-900/20 dark:text-primary-300"
            :class="dragging ? 'cursor-grabbing' : 'cursor-grab'" :disabled="saving || !selected.size" :aria-describedby="dragHintId" @pointerdown="beginDrag">
            <Icon name="menu" size="md" class="shrink-0" />
            <span class="min-w-0"><span class="block font-medium">{{ t('admin.groups.batchSort.dragSelected', { count: selected.size }) }}</span>
              <span :id="dragHintId" class="mt-1 block text-xs">{{ t('admin.groups.batchSort.dragHint') }}</span>
            </span>
          </button>
        </section>
        <section class="min-w-0 space-y-3 md:border-l md:border-gray-200 md:pl-5 md:dark:border-dark-600" :aria-label="t('admin.groups.batchSort.destination')">
          <div class="flex items-center justify-between gap-2">
            <h4 class="font-medium text-gray-900 dark:text-white">{{ t('admin.groups.batchSort.destination') }}</h4>
            <span class="text-xs text-gray-500 dark:text-gray-400">{{ t('admin.groups.batchSort.total', { count: groups.length }) }}</span>
          </div>
          <form class="flex gap-2" @submit.prevent="locate">
            <input v-model="targetSearch" type="search" class="input min-w-0 flex-1" :placeholder="t('admin.groups.batchSort.locatePlaceholder')"
              :aria-label="t('admin.groups.batchSort.locatePlaceholder')" :disabled="locked" data-testid="group-sort-target-search" />
            <button type="submit" class="btn btn-secondary shrink-0" :disabled="locked" data-testid="group-sort-locate">{{ t('admin.groups.batchSort.locate') }}</button>
          </form>
          <div class="grid grid-cols-2 gap-2">
            <button v-for="edge in (['start', 'end'] as const)" :key="edge" type="button" class="sort-edge"
              :class="{ 'sort-drop-edge': dropTarget === edge }" :data-sort-edge="edge" :data-testid="`group-sort-${edge}`"
              :disabled="saving || !selected.size" @click="move(edge)">{{ t(`admin.groups.batchSort.${edge}`) }}</button>
          </div>
          <div ref="targetList" data-testid="group-sort-target-list" class="sort-target-list relative overflow-y-auto overscroll-contain px-1 pb-2 pt-1">
            <div v-for="(group, index) in groups" :key="group.id" :data-sort-row="group.id" :data-located="locatedId === group.id"
              class="sort-row relative mb-2 flex items-center gap-3 rounded-lg border p-3"
              :class="[
                selected.has(group.id) ? 'border-primary-200 bg-primary-50/60 dark:border-primary-800 dark:bg-primary-900/10' : 'border-gray-200 bg-white dark:border-dark-600 dark:bg-dark-700',
                locatedId === group.id ? 'ring-2 ring-inset ring-primary-500' : '',
                typeof dropTarget === 'object' && dropTarget?.id === group.id ? `sort-drop-${dropTarget.side}` : ''
              ]">
              <span class="w-6 shrink-0 text-center text-xs tabular-nums text-gray-500 dark:text-gray-400">{{ index + 1 }}</span>
              <div class="min-w-0 flex-1">
                <p class="break-words text-sm font-medium text-gray-900 dark:text-white">{{ group.name }}</p>
                <div class="mt-1 flex flex-wrap items-center gap-2 text-xs">
                  <span :class="['rounded-full px-2 py-0.5', platformBadgeLightClass(group.platform)]">{{ t(`admin.groups.platforms.${group.platform}`, platformLabel(group.platform)) }}</span>
                  <span class="text-gray-500 dark:text-gray-400">ID {{ group.id }}</span>
                </div>
              </div>
              <div class="flex shrink-0 flex-col gap-1">
                <button v-for="side in (['before', 'after'] as const)" :key="side" type="button" class="sort-placement"
                  :data-testid="`group-sort-${side}-${group.id}`" :disabled="locked || !selected.size || selected.has(group.id)"
                  :aria-label="t(`admin.groups.batchSort.${side}Group`, { name: group.name })" @click="move({ id: group.id, side })">{{ t(`admin.groups.batchSort.${side}`) }}</button>
              </div>
            </div>
            <button v-if="groups.length" type="button" data-sort-edge="end" class="sort-edge w-full" :class="{ 'sort-drop-edge': dropTarget === 'end' }"
              :disabled="saving || !selected.size" @click="move('end')">{{ t('admin.groups.batchSort.dropAtEnd') }}</button>
            <p v-else class="py-8 text-center text-sm text-gray-500 dark:text-gray-400">{{ t('admin.groups.batchSort.empty') }}</p>
          </div>
        </section>
      </div>
      <p v-if="saveError" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ saveError }}</p>
      <p role="status" aria-live="polite" class="min-h-5 text-xs text-gray-500 dark:text-gray-400">{{ status || t('admin.groups.batchSort.selected', { count: selected.size }) }}</p>
    </div>
    <template #footer>
      <div class="flex w-full flex-wrap items-center gap-3">
        <button type="button" class="sort-text-button mr-auto" data-testid="group-sort-undo" :disabled="locked || !history.length" @click="undo">{{ t('admin.groups.batchSort.undo') }}</button>
        <button type="button" class="btn btn-secondary" :disabled="saving" data-testid="group-sort-cancel" @click="close">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="locked || !dirty || !groups.length" data-testid="group-sort-save" @click="save">{{ saving ? t('common.saving') : t('common.save') }}</button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import type { AdminGroup } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { platformBadgeLightClass, platformLabel } from '@/utils/platformColors'
import { extractApiErrorMessage } from '@/utils/apiError'
import { moveSelectedGroups, type GroupSortTarget } from './groupSort'

const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { t } = useI18n()
const appStore = useAppStore()
const dragHintId = useId()
const groups = ref<AdminGroup[]>([])
const originalIds = ref<number[]>([])
const selected = ref(new Set<number>())
const history = ref<AdminGroup[][]>([])
const sourceSearch = ref('')
const targetSearch = ref('')
const locatedId = ref<number | null>(null)
const loading = ref(false)
const saving = ref(false)
const loadError = ref('')
const saveError = ref('')
const status = ref('')
const dragging = ref(false)
const dropTarget = ref<GroupSortTarget | null>(null)
const targetList = ref<HTMLElement | null>(null)
const dragHandle = ref<HTMLButtonElement | null>(null)
const locked = computed(() => loading.value || saving.value || dragging.value)
const dirty = computed(() => groups.value.some((group, index) => group.id !== originalIds.value[index]))
const matches = (group: AdminGroup, query: string) => `${group.name} ${group.id}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
const visibleGroups = computed(() => groups.value.filter(group => matches(group, sourceSearch.value)))
let generation = 0
let pointer: { id: number; startX: number; startY: number; x: number; y: number } | null = null
let frame = 0

async function load() {
  const request = ++generation
  loading.value = true
  loadError.value = ''
  try {
    const result = await adminAPI.groups.getAll()
    if (request !== generation || !props.show) return
    groups.value = [...result].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
    originalIds.value = groups.value.map(group => group.id)
  } catch (error) {
    if (request === generation && props.show) loadError.value = extractApiErrorMessage(error, t('admin.groups.failedToLoad'))
  } finally {
    if (request === generation) loading.value = false
  }
}

watch(() => props.show, show => {
  generation++
  stopDrag()
  if (!show) return
  groups.value = []
  originalIds.value = []
  selected.value = new Set()
  history.value = []
  sourceSearch.value = ''
  targetSearch.value = ''
  locatedId.value = null
  status.value = ''
  saveError.value = ''
  saving.value = false
  void load()
}, { immediate: true })

function toggle(id: number) {
  if (locked.value) return
  const next = new Set(selected.value)
  next.has(id) ? next.delete(id) : next.add(id)
  selected.value = next
  status.value = ''
}
async function reveal(id: number) {
  await nextTick()
  const list = targetList.value
  const row = list?.querySelector<HTMLElement>(`[data-sort-row="${id}"]`)
  if (list && row) list.scrollTop = Math.max(0, row.offsetTop - list.clientHeight / 3)
}
function move(target: GroupSortTarget) {
  if (saving.value || loading.value || !selected.value.size) return
  const next = moveSelectedGroups(groups.value, selected.value, target)
  if (next.every((group, index) => group.id === groups.value[index].id)) {
    status.value = t('admin.groups.batchSort.unchanged')
    return
  }
  history.value.push(groups.value)
  groups.value = next
  saveError.value = ''
  const first = next.findIndex(group => selected.value.has(group.id))
  locatedId.value = next[first].id
  status.value = t('admin.groups.batchSort.moved', { count: selected.value.size, start: first + 1, end: first + selected.value.size })
  void reveal(next[first].id)
}
function undo() {
  if (locked.value) return
  const previous = history.value.pop()
  if (!previous) return
  groups.value = previous
  locatedId.value = null
  saveError.value = ''
  status.value = t('admin.groups.batchSort.undone')
}
function locate() {
  if (locked.value) return
  const found = targetSearch.value.trim() ? groups.value.filter(group => matches(group, targetSearch.value)) : []
  if (!found.length) {
    locatedId.value = null
    status.value = t('admin.groups.batchSort.noMatch')
    return
  }
  const next = found[(found.findIndex(group => group.id === locatedId.value) + 1) % found.length]
  locatedId.value = next.id
  status.value = t('admin.groups.batchSort.located', { name: next.name, position: groups.value.indexOf(next) + 1 })
  void reveal(next.id)
}
function close() {
  if (saving.value) return
  generation++
  stopDrag()
  emit('close')
}
async function save() {
  if (locked.value || !dirty.value || !groups.value.length) return
  saving.value = true
  saveError.value = ''
  const request = generation
  try {
    await adminAPI.groups.updateSortOrder(groups.value.map((group, index) => ({ id: group.id, sort_order: index * 10 })))
    if (request !== generation || !props.show) return
    appStore.showSuccess(t('admin.groups.sortOrderUpdated'))
    emit('saved')
    emit('close')
  } catch (error) {
    if (request === generation && props.show) saveError.value = extractApiErrorMessage(error, t('admin.groups.failedToUpdateSortOrder'))
  } finally {
    if (request === generation) saving.value = false
  }
}
function beginDrag(event: PointerEvent) {
  if (event.button !== 0 || locked.value || !selected.value.size) return
  event.preventDefault()
  pointer = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY }
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', stopDrag)
  window.addEventListener('blur', stopDrag)
  document.addEventListener('keydown', cancelOnEscape, true)
}
function updateDropTarget() {
  dropTarget.value = null
  if (!pointer || !targetList.value) return
  const hit = document.elementFromPoint?.(pointer.x, pointer.y)
  if (!(hit instanceof Element)) return
  const edge = hit.closest<HTMLElement>('[data-sort-edge]')
  // Limit hit testing to this dialog, never another open sort modal.
  if (edge && targetList.value.parentElement?.contains(edge)) {
    dropTarget.value = edge.dataset.sortEdge as 'start' | 'end'
    return
  }
  // Include the full insertion indicator outside the row. Ignore selected
  // neighbours in the gap because they are not valid placement targets.
  const row = hit.closest<HTMLElement>('[data-sort-row]') || (hit === targetList.value
    ? Array.from(targetList.value.querySelectorAll<HTMLElement>('[data-sort-row]')).find(candidate => {
        const rect = candidate.getBoundingClientRect()
        return !selected.value.has(Number(candidate.dataset.sortRow))
          && pointer!.y >= rect.top - 6 && pointer!.y <= rect.bottom + 6
      }) : undefined)
  if (!row || !targetList.value.contains(row)) return
  const id = Number(row.dataset.sortRow)
  if (selected.value.has(id)) return
  const rect = row.getBoundingClientRect()
  dropTarget.value = { id, side: pointer.y < rect.top + rect.height / 2 ? 'before' : 'after' }
}
function autoScroll() {
  if (!pointer || !dragging.value || !targetList.value) return
  const list = targetList.value
  const rect = list.getBoundingClientRect()
  if (pointer.x >= rect.left && pointer.x <= rect.right && pointer.y >= rect.top && pointer.y <= rect.bottom) {
    const edge = 48
    const speed = pointer.y < rect.top + edge ? -Math.ceil((rect.top + edge - pointer.y) / 4)
      : pointer.y > rect.bottom - edge ? Math.ceil((pointer.y - rect.bottom + edge) / 4) : 0
    if (speed) list.scrollTop += speed
  }
  // Re-evaluate after scrolling even when the pointer itself does not move.
  updateDropTarget()
  frame = window.requestAnimationFrame(autoScroll)
}
function onPointerMove(event: PointerEvent) {
  if (!pointer || pointer.id !== event.pointerId) return
  pointer.x = event.clientX
  pointer.y = event.clientY
  if (!dragging.value) {
    if (Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) < 5) return
    dragging.value = true
    status.value = t('admin.groups.batchSort.dragging', { count: selected.value.size })
    frame = window.requestAnimationFrame(autoScroll)
  }
  updateDropTarget()
}
function onPointerUp(event: PointerEvent) {
  if (!pointer || pointer.id !== event.pointerId) return
  pointer.x = event.clientX
  pointer.y = event.clientY
  updateDropTarget()
  const target = dragging.value ? dropTarget.value : null
  stopDrag()
  if (target) move(target)
}
function cancelOnEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  stopDrag()
  status.value = t('admin.groups.batchSort.dragCancelled')
  dragHandle.value?.focus()
}
function stopDrag() {
  if (dragging.value) status.value = t('admin.groups.batchSort.dragCancelled')
  window.cancelAnimationFrame(frame)
  frame = 0
  pointer = null
  dragging.value = false
  dropTarget.value = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', stopDrag)
  window.removeEventListener('blur', stopDrag)
  document.removeEventListener('keydown', cancelOnEscape, true)
}
onBeforeUnmount(() => { generation++; stopDrag() })
</script>

<style scoped>
.sort-source-list { height: min(38vh, 340px); }
.sort-target-list { height: min(48vh, 428px); }
.sort-text-button { @apply rounded px-1 py-1 text-sm text-primary-600 hover:text-primary-700 disabled:opacity-40 dark:text-primary-400; }
.sort-placement { @apply rounded border border-gray-200 bg-white px-2 py-1 text-xs text-gray-600 hover:border-primary-400 hover:text-primary-600 disabled:opacity-40 dark:border-dark-500 dark:bg-dark-700 dark:text-gray-300; }
.sort-edge { @apply rounded-lg border border-dashed border-primary-300 bg-primary-50/50 px-3 py-2 text-sm text-primary-700 hover:bg-primary-100 disabled:opacity-40 dark:border-primary-700 dark:bg-primary-900/10 dark:text-primary-300; }
.sort-drop-edge { @apply ring-2 ring-primary-500; }
.sort-drop-before::before, .sort-drop-after::after { content: ''; @apply pointer-events-none absolute -left-1 -right-1 z-10 h-1 rounded bg-primary-500; }
.sort-drop-before::before { top: -6px; }
.sort-drop-after::after { bottom: -6px; }
@media (max-width: 767px) {
  .sort-source-list { height: 160px; }
  .sort-target-list { height: 260px; }
  .sort-placement { min-height: 32px; }
}
@media (pointer: coarse) {
  .sort-placement, .sort-edge, .sort-text-button { min-height: 44px; }
}
</style>
