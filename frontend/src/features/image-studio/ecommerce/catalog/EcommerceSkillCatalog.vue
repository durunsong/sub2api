<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize } from '@vueuse/core'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import { catalogBaseline, catalogSkills, sceneTemplates, type CatalogSkill, type SceneVariant } from './data'
import { filterCatalog, readCatalogState, validateBundledSkills, writeCatalogState, type CatalogState } from './registry'

const props = defineProps<{ userID: number }>()
const { t } = useI18n()
validateBundledSkills(catalogSkills)
const allIDs = new Set([...catalogSkills.map(item => item.id), ...sceneTemplates.flatMap(scene => scene.variants.map(variant => variant.id))])
const storageKey = `sub2api:ecommerce-catalog:v1:${props.userID}`
const initialState = readCatalogState(localStorage, storageKey, allIDs)
const state = ref<CatalogState>(initialState)
const section = ref<'scenes' | 'skills'>('scenes'), query = ref(''), category = ref(''), mode = ref<'all' | 'favorites' | 'recent'>('all')
const productCategory = ref(''), selectedVariantIDs = ref<string[]>(initialState.selectedVariantIDs), activeVariant = ref<SceneVariant | null>(null), activeSkill = ref<CatalogSkill | null>(null)
const customName = ref(''), customPrompt = ref(''), customError = ref('')
const catalog = ref<HTMLElement>()
const { width } = useElementSize(catalog)
const compact = computed(() => width.value < 640)
const previewOpen = ref(false)
watch(compact, () => { previewOpen.value = false })
const categories = computed(() => {
  const items = section.value === 'scenes' ? sceneTemplates : catalogSkills
  return [{ value: '', label: t('ecommerceCatalog.allCategories') },
    ...[...new Set(items.map(item => item.category))].map(value => ({ value, label: value }))]
})
const productCategories = computed(() => [
  { value: '', label: t('ecommerceCatalog.chooseCategory') },
  ...[...new Set(sceneTemplates.flatMap(scene => scene.recommends))].filter(value => value !== '全品类').map(value => ({ value, label: value }))
])
const sceneNames = new Map(sceneTemplates.map(scene => [scene.id, scene.name]))
function variantLabel(item: SceneVariant) {
  return item.sceneID === 'custom' ? item.name : `${sceneNames.get(item.sceneID)} · ${item.name}`
}
function changeSection(item: 'scenes' | 'skills') {
  if (item === section.value) return
  section.value = item
  activeVariant.value = null
  activeSkill.value = null
  clearFilters()
}
const sceneMatches = computed(() => filterCatalog(sceneTemplates, query.value).filter(item => !category.value || item.category === category.value).filter(item => {
  if (mode.value === 'favorites') return item.variants.some(variant => state.value.favoriteIDs.includes(variant.id))
  if (mode.value === 'recent') return item.variants.some(variant => state.value.recentIDs.includes(variant.id))
  return true
}))
const skillMatches = computed(() => filterCatalog(catalogSkills, query.value).filter(item => !category.value || item.category === category.value).filter(item => mode.value === 'favorites' ? state.value.favoriteIDs.includes(item.id) : mode.value === 'recent' ? state.value.recentIDs.includes(item.id) : true))
const selectedVariants = computed(() => [...sceneTemplates.flatMap(scene => scene.variants.filter(variant => selectedVariantIDs.value.includes(variant.id))), ...customStyles.value.filter(variant => selectedVariantIDs.value.includes(variant.id))])
function persist(next: CatalogState) { state.value = next; writeCatalogState(localStorage, storageKey, next) }
function remember(id: string) { persist({ ...state.value, recentIDs: [id, ...state.value.recentIDs.filter(item => item !== id)].slice(0, 30) }) }
function toggleFavorite(id: string) { persist({ ...state.value, favoriteIDs: state.value.favoriteIDs.includes(id) ? state.value.favoriteIDs.filter(item => item !== id) : [...state.value.favoriteIDs, id] }) }
function inspectVariant(variant: SceneVariant, open = true) {
  activeVariant.value = variant
  activeSkill.value = null
  previewOpen.value = open && compact.value
  remember(variant.id)
}
function inspectSkill(skill: CatalogSkill) { activeSkill.value = skill; activeVariant.value = null; previewOpen.value = compact.value; remember(skill.id) }
function toggleVariant(variant: SceneVariant) {
  selectedVariantIDs.value = selectedVariantIDs.value.includes(variant.id) ? selectedVariantIDs.value.filter(id => id !== variant.id) : selectedVariantIDs.value.length < 100 ? [...selectedVariantIDs.value, variant.id] : selectedVariantIDs.value
  inspectVariant(variant, previewOpen.value)
}
function clearFilters() { query.value = ''; category.value = ''; mode.value = 'all'; productCategory.value = '' }
function addCustomStyle() {
  const name = customName.value.trim(), prompt = customPrompt.value.trim()
  if (customStyles.value.length >= 100) { customError.value = t('ecommerceCatalog.customLimit'); return }
  if (!name || !prompt) { customError.value = t('ecommerceCatalog.customRequired'); return }
  if (prompt.length > 4000 || name.length > 100) { customError.value = t('ecommerceCatalog.customTooLong'); return }
  customError.value = ''
  const variant: SceneVariant = { id: `custom-${crypto.randomUUID()}`, sceneID: 'custom', name, parameters: { aspectRatio: '1:1', lighting: t('ecommerceCatalog.customLighting'), background: t('ecommerceCatalog.customBackground'), framing: t('ecommerceCatalog.customFraming') }, prompt, input: [t('ecommerceCatalog.customInput')], output: [t('ecommerceCatalog.customOutput')] }
  customStyles.value = [variant, ...customStyles.value].slice(0, 100)
  selectedVariantIDs.value = [...selectedVariantIDs.value, variant.id]
  inspectVariant(variant)
  customName.value = ''; customPrompt.value = ''
}
const customStyles = ref<SceneVariant[]>(initialState.customStyles.map(style => ({ id: style.id, sceneID: 'custom', name: style.name, prompt: style.prompt, parameters: { aspectRatio: '1:1', lighting: t('ecommerceCatalog.customLighting'), background: t('ecommerceCatalog.customBackground'), framing: t('ecommerceCatalog.customFraming') }, input: [t('ecommerceCatalog.customInput')], output: [t('ecommerceCatalog.customOutput')] })))
watch([state, customStyles, selectedVariantIDs], ([next]) => writeCatalogState(localStorage, storageKey, { ...next, selectedVariantIDs: selectedVariantIDs.value, customStyles: customStyles.value.map(({ id, name, prompt }) => ({ id, name, prompt })) }), { deep: true })
const recentLabels = computed(() => state.value.recentIDs.map(id => {
  const variant = sceneTemplates.flatMap(scene => scene.variants).find(item => item.id === id)
  return variant ? variantLabel(variant) : catalogSkills.find(item => item.id === id)?.name ?? customStyles.value.find(item => item.id === id)?.name ?? id
}))
</script>

<template>
  <section
    ref="catalog"
    class="catalog min-w-0"
    :class="{ split: !compact }"
    :aria-label="t('ecommerceCatalog.title')"
    data-ecommerce-skill-catalog
  >
    <div class="catalog-main min-w-0 rounded-xl border border-gray-200 bg-white p-3 dark:border-dark-700 dark:bg-dark-900">
      <header class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex gap-1" role="tablist" :aria-label="t('ecommerceCatalog.sections')">
          <button
            v-for="item in (['scenes','skills'] as const)"
            :key="item"
            type="button"
            role="tab"
            :aria-selected="section === item"
            @click="changeSection(item)"
          >
            {{ t(`ecommerceCatalog.section.${item}`) }}
            <span class="ml-1 text-xs font-normal tabular-nums">
              {{ item === 'scenes' ? sceneTemplates.length : catalogSkills.length }}
            </span>
          </button>
        </div>
        <button
          v-if="compact"
          type="button"
          class="min-h-8 text-xs font-medium text-primary-700 dark:text-primary-300"
          @click="previewOpen = true"
        >
          {{ t('ecommerceCatalog.selected', { count: selectedVariantIDs.length }) }}
        </button>
        <span v-else class="text-xs text-gray-500 dark:text-dark-300" :title="t('ecommerceCatalog.catalogVersion')">
          v{{ catalogBaseline.version }}
        </span>
      </header>
      <div class="filters mt-3 grid gap-2">
        <div class="relative min-w-0">
          <Icon name="search" size="sm" class="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            v-model="query"
            type="search"
            class="input h-[34px] rounded-md py-1.5 pl-8 text-sm"
            :aria-label="t('ecommerceCatalog.search')"
            :placeholder="t('ecommerceCatalog.searchHint')"
          />
        </div>
        <Select v-model="category" size="sm" :aria-label="t('ecommerceCatalog.category')" :options="categories" />
        <Select
          v-if="section === 'scenes'"
          v-model="productCategory"
          size="sm"
          :aria-label="t('ecommerceCatalog.productCategory')"
          :options="productCategories"
        />
      </div>
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <div role="group" class="modes flex" :aria-label="t('ecommerceCatalog.viewMode')">
          <button
            v-for="item in (['all','favorites','recent'] as const)"
            :key="item"
            type="button"
            :aria-pressed="mode === item"
            @click="mode = item"
          >
            {{ t(`ecommerceCatalog.mode.${item}`) }}
          </button>
        </div>
        <button
          v-if="query || category || productCategory || mode !== 'all'"
          type="button"
          class="text-xs text-primary-700 dark:text-primary-300"
          @click="clearFilters"
        >
          {{ t('ecommerceCatalog.clearFilters') }}
        </button>
        <span class="ml-auto text-xs text-gray-500 dark:text-dark-300">
          {{
            section === 'scenes'
              ? t('ecommerceCatalog.sceneCount', {
                  scenes: sceneMatches.length,
                  variants: sceneMatches.reduce((sum, scene) => sum + scene.variants.length, 0),
                })
              : t('ecommerceCatalog.skillCount', { count: skillMatches.length })
          }}
        </span>
      </div>
      <details class="mt-2">
        <summary class="cursor-pointer py-1 text-xs font-medium text-primary-700 dark:text-primary-300">
          {{ t('ecommerceCatalog.customTitle') }}
        </summary>
        <p class="mt-1 text-xs text-gray-500">{{ t('ecommerceCatalog.customHint') }}</p>
        <div class="mt-2 grid gap-2">
          <input
            v-model="customName"
            maxlength="100"
            class="input"
            :aria-label="t('ecommerceCatalog.customName')"
            :placeholder="t('ecommerceCatalog.customName')"
          />
          <textarea
            v-model="customPrompt"
            maxlength="4000"
            class="input min-h-11"
            :aria-label="t('ecommerceCatalog.customPrompt')"
            :placeholder="t('ecommerceCatalog.customPrompt')"
          />
          <button type="button" class="btn btn-secondary btn-sm" @click="addCustomStyle">
            {{ t('ecommerceCatalog.addCustom') }}
          </button>
        </div>
        <p v-if="customError" role="alert" class="mt-2 text-xs text-red-700">{{ customError }}</p>
        <ul v-if="customStyles.length" class="mt-3 flex flex-wrap gap-2">
          <li v-for="item in customStyles" :key="item.id" class="min-w-0">
            <button
              type="button"
              class="max-w-full truncate rounded-md border border-gray-200 px-3 py-1.5 text-xs dark:border-dark-700"
              @click="inspectVariant(item)"
            >
              {{ item.name }}
            </button>
          </li>
        </ul>
      </details>
      <div v-if="section === 'scenes' && sceneMatches.length" class="result-grid">
        <article v-for="scene in sceneMatches" :key="scene.id" class="result-item" :data-scene-id="scene.id">
          <header class="mb-1 flex flex-wrap items-center justify-between gap-1 px-1">
            <h3 class="text-sm font-semibold">{{ scene.name }}</h3>
            <span class="text-xs text-gray-500 dark:text-dark-300">{{ scene.category }}</span>
          </header>
          <p
            v-if="productCategory && scene.recommends.includes(productCategory)"
            class="px-1 py-1 text-xs text-primary-700 dark:text-primary-300"
          >
            {{ t('ecommerceCatalog.recommendedFor', { category: productCategory }) }}
          </p>
          <div
            v-for="variant in scene.variants"
            :key="variant.id"
            class="variant"
            :class="{ selected: selectedVariantIDs.includes(variant.id), active: activeVariant?.id === variant.id }"
          >
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-2 text-left"
              :aria-pressed="selectedVariantIDs.includes(variant.id)"
              :data-variant-id="variant.id"
              @click="inspectVariant(variant)"
            >
              <span class="truncate">{{ variant.name }}</span>
              <span class="text-xs tabular-nums text-gray-500 dark:text-dark-300">{{ variant.parameters.aspectRatio }}</span>
            </button>
            <button
              type="button"
              class="px-1.5 text-xs font-medium text-primary-700 dark:text-primary-300"
              @click="toggleVariant(variant)"
            >
              {{ selectedVariantIDs.includes(variant.id) ? t('ecommerceCatalog.remove') : t('ecommerceCatalog.select') }}
            </button>
            <button
              type="button"
              class="star"
              :aria-label="
                t(state.favoriteIDs.includes(variant.id) ? 'ecommerceCatalog.unfavorite' : 'ecommerceCatalog.favorite', {
                  name: variant.name,
                })
              "
              :aria-pressed="state.favoriteIDs.includes(variant.id)"
              @click="toggleFavorite(variant.id)"
            >
              {{ state.favoriteIDs.includes(variant.id) ? '★' : '☆' }}
            </button>
          </div>
        </article>
      </div>
      <div v-else-if="section === 'skills' && skillMatches.length" class="result-grid">
        <article v-for="skill in skillMatches" :key="skill.id" class="result-item" :data-skill-id="skill.id">
          <div class="flex flex-wrap items-start justify-between gap-1">
            <div>
              <p class="text-[11px] uppercase tracking-wide text-gray-500">{{ skill.category }} · {{ skill.version }}</p>
              <h3 class="mt-1 text-sm font-semibold">{{ skill.name }}</h3>
            </div>
            <span
              class="rounded px-1.5 py-1 text-[11px]"
              :class="
                skill.processorAvailable
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                  : 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100'
              "
            >
              {{ skill.processorAvailable ? t('ecommerceCatalog.processor.ready') : t('ecommerceCatalog.processor.unavailable') }}
            </span>
          </div>
          <p class="mt-1 text-xs leading-5 text-gray-600 dark:text-gray-300">{{ skill.summary }}</p>
          <div class="mt-1 flex items-center justify-between">
            <button
              type="button"
              class="min-h-8 text-xs font-medium text-primary-700 dark:text-primary-300"
              @click="inspectSkill(skill)"
            >
              {{ t('ecommerceCatalog.inspect') }}
            </button>
            <button
              type="button"
              class="star text-gray-500 hover:text-amber-600"
              :aria-label="
                t(state.favoriteIDs.includes(skill.id) ? 'ecommerceCatalog.unfavorite' : 'ecommerceCatalog.favorite', {
                  name: skill.name,
                })
              "
              :aria-pressed="state.favoriteIDs.includes(skill.id)"
              @click="toggleFavorite(skill.id)"
            >
              {{ state.favoriteIDs.includes(skill.id) ? '★' : '☆' }}
            </button>
          </div>
        </article>
      </div>
      <div
        v-if="(section === 'scenes' && !sceneMatches.length) || (section === 'skills' && !skillMatches.length)"
        class="mt-8 rounded-xl border border-dashed border-gray-300 px-4 py-12 text-center dark:border-dark-700"
      >
        <p class="font-medium">{{ t('ecommerceCatalog.noResults') }}</p>
        <p class="mt-1 text-sm text-gray-500">{{ t('ecommerceCatalog.noResultsHint') }}</p>
        <button
          type="button"
          class="mt-4 text-sm font-medium text-primary-700 underline dark:text-primary-300"
          @click="clearFilters"
        >
          {{ t('ecommerceCatalog.clearFilters') }}
        </button>
      </div>

      <p class="mt-3 text-xs text-gray-500 dark:text-dark-300">{{ t('ecommerceCatalog.offlineHint') }}</p>
    </div>
    <component
      :is="compact ? BaseDialog : 'aside'"
      v-bind="
        compact
          ? { show: previewOpen, title: t('ecommerceCatalog.previewTitle'), closeTooltip: true }
          : { class: 'preview', 'aria-live': 'polite' }
      "
      @close="previewOpen = false"
    >
      <div class="min-w-0 [overflow-wrap:anywhere]">
        <h3 v-if="!compact" class="text-sm font-semibold">{{ t('ecommerceCatalog.previewTitle') }}</h3>
        <template v-if="activeVariant">
          <p class="mt-3 text-sm font-medium">{{ variantLabel(activeVariant) }}</p>
          <dl class="mt-3 space-y-2 text-xs">
            <div v-for="(value, key) in activeVariant.parameters" :key="key" class="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
              <dt class="text-gray-500">{{ t(`ecommerceCatalog.parameter.${key}`) }}</dt>
              <dd class="break-words">{{ value }}</dd>
            </div>
          </dl>
          <div class="mt-4">
            <h4 class="text-xs font-semibold">{{ t('ecommerceCatalog.promptPreview') }}</h4>
            <pre class="mt-2 whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-xs leading-5 dark:bg-dark-800">{{
              activeVariant.prompt
            }}</pre>
          </div>
          <div class="mt-3 grid gap-3 text-xs">
            <div>
              <h4 class="font-semibold">{{ t('ecommerceCatalog.inputs') }}</h4>
              <p v-for="item in activeVariant.input" :key="item" class="mt-1 text-gray-500">{{ item }}</p>
            </div>
            <div>
              <h4 class="font-semibold">{{ t('ecommerceCatalog.outputs') }}</h4>
              <p v-for="item in activeVariant.output" :key="item" class="mt-1 text-gray-500">{{ item }}</p>
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm mt-3 w-full" @click="toggleVariant(activeVariant)">
            {{
              selectedVariantIDs.includes(activeVariant.id)
                ? t('ecommerceCatalog.removeSelection')
                : t('ecommerceCatalog.addSelection')
            }}
          </button>
          <p class="mt-2 text-xs text-gray-500">{{ t('ecommerceCatalog.noGeneration') }}</p>
        </template>
        <template v-else-if="activeSkill">
          <p class="mt-3 text-sm font-medium">{{ activeSkill.name }}</p>
          <p class="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">{{ activeSkill.summary }}</p>
          <dl class="mt-4 space-y-3 text-xs">
            <div>
              <dt class="font-semibold">{{ t('ecommerceCatalog.inputs') }}</dt>
              <dd v-for="item in activeSkill.input" :key="item" class="mt-1 text-gray-500">{{ item }}</dd>
            </div>
            <div>
              <dt class="font-semibold">{{ t('ecommerceCatalog.outputs') }}</dt>
              <dd v-for="item in activeSkill.output" :key="item" class="mt-1 text-gray-500">{{ item }}</dd>
            </div>
            <div>
              <dt class="font-semibold">{{ t('ecommerceCatalog.capabilities') }}</dt>
              <dd class="mt-1 text-gray-500">{{ activeSkill.capability.join('、') }}</dd>
            </div>
            <div>
              <dt class="font-semibold">{{ t('ecommerceCatalog.dependencies') }}</dt>
              <dd class="mt-1 text-gray-500">
                {{ activeSkill.dependencies.length ? activeSkill.dependencies.join('、') : t('ecommerceCatalog.none') }}
              </dd>
            </div>
            <div>
              <dt class="font-semibold">{{ t('ecommerceCatalog.processorMapping') }}</dt>
              <dd class="mt-1 break-all text-gray-500">
                {{ activeSkill.processorID || t('ecommerceCatalog.processor.notMapped') }}
              </dd>
            </div>
          </dl>
          <button
            type="button"
            class="mt-4 rounded border px-3 py-2 text-xs dark:border-dark-700"
            :aria-pressed="state.favoriteIDs.includes(activeSkill.id)"
            @click="toggleFavorite(activeSkill.id)"
          >
            {{
              t(state.favoriteIDs.includes(activeSkill.id) ? 'ecommerceCatalog.unfavorite' : 'ecommerceCatalog.favorite', {
                name: activeSkill.name,
              })
            }}
          </button>
        </template>
        <p v-else class="mt-2 text-sm text-gray-500">{{ t('ecommerceCatalog.previewHint') }}</p>
        <div class="mt-3 border-t border-gray-200 pt-3 dark:border-dark-700">
          <h4 class="text-xs font-semibold">{{ t('ecommerceCatalog.selected', { count: selectedVariantIDs.length }) }}</h4>
          <ul class="mt-2 max-h-36 space-y-1 overflow-y-auto">
            <li v-for="variant in selectedVariants" :key="variant.id" class="text-xs">
              <button
                type="button"
                class="block w-full truncate py-1 text-left text-primary-700 dark:text-primary-300"
                @click="inspectVariant(variant)"
              >
                {{ variantLabel(variant) }}
              </button>
            </li>
          </ul>
          <p v-if="!selectedVariantIDs.length" class="mt-1 text-xs text-gray-500">{{ t('ecommerceCatalog.nothingSelected') }}</p>
        </div>
        <div class="mt-4 border-t border-gray-200 pt-4 dark:border-dark-700">
          <h4 class="text-xs font-semibold">{{ t('ecommerceCatalog.recent') }}</h4>
          <ul class="mt-2 max-h-36 space-y-1 overflow-y-auto">
            <li v-for="(item, index) in recentLabels" :key="`${item}:${index}`" class="truncate text-xs text-gray-500">
              {{ item }}
            </li>
          </ul>
          <p v-if="!recentLabels.length" class="mt-1 text-xs text-gray-500">{{ t('ecommerceCatalog.noRecent') }}</p>
        </div>
      </div>
    </component>
  </section>
</template>

<style scoped>
.catalog { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 12px; }
.catalog.split { grid-template-columns: minmax(0, 1fr) clamp(244px, 29%, 310px); }
.catalog-main { container: catalog-main / inline-size; }
.preview {
  @apply sticky top-3 min-w-0 overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 dark:border-dark-700 dark:bg-dark-900;
  max-height: max(360px, calc(100dvh - 104px));
}
[role=tab] { @apply min-h-9 border-b-2 border-transparent px-2 text-sm font-medium text-gray-500 dark:text-dark-300; }
[role=tab][aria-selected=true] { @apply border-primary-600 font-semibold text-primary-700 dark:border-primary-400 dark:text-primary-300; }
.filters :deep(.select-trigger) { height: 34px; border-radius: 6px; font-size: 13px; }
.filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.filters > :first-child { grid-column: 1 / -1; }
@container catalog-main (min-width: 490px) {
  .filters { grid-template-columns: minmax(0, 1fr) 8.5rem auto; }
  .filters > :first-child { grid-column: auto; }
  .filters > :nth-child(3) { width: 8rem; }
}
.modes button { @apply min-h-8 rounded-md px-2 text-xs text-gray-600 hover:bg-gray-50 dark:text-dark-300 dark:hover:bg-dark-800; }
.modes button[aria-pressed=true] { @apply bg-primary-50 font-semibold text-primary-700 dark:bg-primary-950 dark:text-primary-200; }
.result-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(250px, 100%), 1fr)); gap: 10px; margin-top: 10px; }
.result-item { @apply min-w-0 rounded-lg border border-gray-200 p-2 dark:border-dark-700; }
.variant { @apply flex items-center rounded-md pl-1.5 text-[13px] hover:bg-gray-50 dark:hover:bg-dark-800; }
.variant button, .star { min-height: 34px; }
.variant.active { @apply bg-gray-50 dark:bg-dark-800; }
.variant.selected { @apply bg-primary-50 text-primary-800 dark:bg-primary-950 dark:text-primary-200; }
.star { @apply w-8 shrink-0 text-base text-gray-500 hover:text-amber-600 dark:text-dark-300; }
.star[aria-pressed=true] { @apply text-amber-600 dark:text-amber-400; }
@media (pointer: coarse) { .variant button, .star, .modes button { min-height: 42px; min-width: 40px; } }
</style>
