<template>
  <div role="toolbar" :aria-label="t('guideManager.toolbar')" class="mb-1 flex flex-wrap gap-1">
    <button v-for="(tool, index) in tools" :key="tool" type="button" :tabindex="active === index ? 0 : -1"
      aria-controls="guide-content" :aria-haspopup="tool === 'image' || tool === 'link' || tool === 'imageSteps' ? 'dialog' : undefined"
      class="rounded-md px-2 py-1 text-sm text-gray-700 hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-gray-300 dark:hover:bg-dark-700"
      @focus="active = index" @keydown="navigate($event, index)" @click="activate(tool)">
      {{ t(`guideManager.${tool}`) }}
    </button>
  </div>
  <textarea id="guide-content" ref="editor" v-model="content" :aria-invalid="invalid" aria-describedby="guide-content-limit guide-anchor-hint" rows="15" class="input min-h-64 resize-y font-mono text-sm leading-relaxed" />
  <p id="guide-anchor-hint" class="mt-2 text-xs leading-relaxed text-gray-500 dark:text-dark-400">
    {{ t('guideManager.anchorHint') }} <code class="font-mono">## {{ t('guideManager.heading') }} {#claude-code}</code>
  </p>
  <BaseDialog :show="urlTool !== null" :title="urlTool ? t(`guideManager.${urlTool}`) : ''" :show-close-button="false" width="narrow" @close="cancel">
    <form class="space-y-4" novalidate @submit.prevent="insertUrl">
      <div>
        <label for="guide-url" class="input-label">{{ t(urlTool === 'imageSteps' ? 'guideManager.imageUrls' : 'guideManager.url') }}</label>
        <textarea v-if="urlTool === 'imageSteps'" id="guide-url" ref="urlInput" v-model="address" rows="3" required class="input font-mono text-sm" placeholder="https://…"
          :aria-invalid="invalidUrl" :aria-describedby="invalidUrl ? 'guide-step-hint guide-url-error' : 'guide-step-hint'" @input="invalidUrl = false"
          @keydown.shift.tab.exact.prevent="insertButton?.focus()" />
        <input v-else id="guide-url" ref="urlInput" v-model="address" type="url" required class="input" placeholder="https://…"
          :aria-invalid="invalidUrl" :aria-describedby="invalidUrl ? 'guide-url-error' : undefined" @input="invalidUrl = false"
          @keydown.shift.tab.exact.prevent="insertButton?.focus()" />
        <p v-if="invalidUrl" id="guide-url-error" role="alert" class="mt-1 text-sm text-red-700 dark:text-red-300">{{ t(urlTool === 'link' ? 'guideManager.urlError' : 'guideManager.imageUrlError') }}</p>
      </div>
      <div v-if="urlTool === 'imageSteps'">
        <p id="guide-step-hint" class="mb-3 text-sm text-gray-600 dark:text-gray-400">{{ t('guideManager.imageStepsHint') }}</p>
        <label for="guide-step-description" class="input-label">{{ t('guideManager.description') }}</label>
        <textarea id="guide-step-description" v-model="description" rows="4" class="input" :placeholder="t('guideManager.descriptionText')" />
      </div>
      <div class="flex justify-end gap-2">
        <button type="button" class="btn btn-secondary" @click="cancel">{{ t('guideManager.cancel') }}</button>
        <button ref="insertButton" type="submit" class="btn btn-primary" @keydown.tab.exact.prevent="urlInput?.focus()">{{ t('guideManager.insert') }}</button>
      </div>
    </form>
  </BaseDialog>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'

defineProps<{ invalid: boolean }>()
const content = defineModel<string>({ required: true })
const { t } = useI18n()
const tools = ['heading', 'steps', 'code', 'image', 'link', 'table', 'imageSteps'] as const
type Tool = typeof tools[number]
const editor = ref<HTMLTextAreaElement>()
const active = ref(0)
const urlTool = ref<'link' | 'image' | 'imageSteps' | null>(null)
const address = ref('')
const description = ref('')
const urlInput = ref<HTMLInputElement | HTMLTextAreaElement>()
const insertButton = ref<HTMLButtonElement>()
const invalidUrl = ref(false)
let start = 0
let end = 0
let direction: HTMLTextAreaElement['selectionDirection'] = 'none'

function navigate(event: KeyboardEvent, index: number) {
  const count = tools.length
  const targets: Record<string, number | undefined> = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1 }
  const target = targets[event.key]
  if (target === undefined) return
  event.preventDefault()
  const button = event.currentTarget as HTMLButtonElement
  button.parentElement?.querySelectorAll('button')[target]?.focus()
}
function activate(tool: Tool) {
  const area = editor.value
  if (!area) return
  start = area.selectionStart
  end = area.selectionEnd
  direction = area.selectionDirection
  if (tool === 'link' || tool === 'image' || tool === 'imageSteps') {
    address.value = ''
    description.value = area.value.slice(start, end)
    invalidUrl.value = false
    urlTool.value = tool
    return
  }
  const selected = area.value.slice(start, end)
  switch (tool) {
    case 'heading':
      insert('## ', (selected || t('guideManager.heading')).replace(/\n/g, '\n## '))
      break
    case 'steps': {
      const lines = (selected || t('guideManager.stepText')).split('\n')
      insert('1. ', lines.map((line, i) => i ? `${i + 1}. ${line}` : line).join('\n'))
      break
    }
    case 'code': {
      const runs = selected.match(/`+/g) ?? []
      const fence = '`'.repeat(runs.reduce((size, run) => Math.max(size, run.length + 1), 3))
      insert(`${fence}\n`, selected || t('guideManager.codeText'), `\n${fence}`)
      break
    }
    case 'table': {
      const header = selected.replace(/\|/g, '\\|').replace(/\n/g, ' ') || t('guideManager.column')
      insert('| ', header, ` | ${t('guideManager.value')} |\n| --- | --- |\n|  |  |`)
      break
    }
  }
}
function insertUrl() {
  const tool = urlTool.value
  if (!tool) return
  let destinations: string[]
  try {
    const addresses = tool === 'imageSteps' ? address.value.trim().split(/\r?\n/).filter(line => line.trim()) : [address.value.trim()]
    if (!addresses.length) throw new Error()
    destinations = addresses.map(value => {
      const url = new URL(value.trim())
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error()
      if (tool !== 'link' && url.protocol !== 'https:' && url.origin !== window.location.origin) throw new Error()
      return url.href.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\|/g, '%7C')
    })
  } catch {
    invalidUrl.value = true
    urlInput.value?.focus()
    return
  }
  if (tool === 'imageSteps') {
    const images = destinations.map((url, i) => `![${t('guideManager.imageText')} ${i + 1}](${url})`).join('<br>')
    const text = (description.value.trim() || t('guideManager.descriptionText')).replace(/\|/g, '&#124;').replace(/\r?\n/g, '<br>')
    urlTool.value = null
    insert('', `| ${t('guideManager.stepColumn')} | ${t('guideManager.description')} |\n| --- | --- |\n| ${images} | ${text} |`)
    return
  }
  const label = content.value.slice(start, end) || t(`guideManager.${tool}Text`)
  const destination = destinations[0]
  urlTool.value = null
  insert(tool === 'image' ? '![' : '[', label.replace(/[\\[\]]/g, '\\$&'), `](${destination})`, false)
}
function cancel() {
  urlTool.value = null
  void restoreSelection(start, end)
}
async function restoreSelection(from: number, to: number) {
  await nextTick()
  editor.value?.focus()
  editor.value?.setSelectionRange(from, to, direction)
}
function insert(prefix: string, text: string, suffix = '', block = true) {
  const before = content.value.slice(0, start)
  const after = content.value.slice(end)
  if (block && before) prefix = '\n'.repeat(2 - (before.match(/\n{0,2}$/)?.[0].length ?? 0)) + prefix
  if (block && after) suffix += '\n'.repeat(2 - (after.match(/^\n{0,2}/)?.[0].length ?? 0))
  content.value = before + prefix + text + suffix + after
  const from = start + prefix.length
  void restoreSelection(from, from + text.length)
}
</script>
