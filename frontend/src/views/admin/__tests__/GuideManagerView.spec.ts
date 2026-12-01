import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import GuideManagerView from '../GuideManagerView.vue'
import messages from '@/i18n/locales/en/guideManager'
import { guideAdminAPI, type GuideDraft } from '@/api/guides'

vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn().mockResolvedValue(true) }) }))
vi.mock('@/api/guides', () => ({ guideAdminAPI: {
  list: vi.fn(), create: vi.fn(), update: vi.fn(), publish: vi.fn(), unpublish: vi.fn(), remove: vi.fn()
} }))
const api = vi.mocked(guideAdminAPI)
const draft = { id: 'one', revision: 3, title: 'First steps', category: 'Setup', sort_order: 1,
  content: '# Welcome', published: false, has_changes: true } as GuideDraft
let wrapper: VueWrapper
const button = (text: string) => {
  const dialog = wrapper.find('[role="dialog"]')
  const item = (dialog.exists() ? dialog : wrapper).findAll('button').find(el => el.text() === text)
  if (!item) throw new Error(`Missing button: ${text}`)
  return item
}
const title = () => wrapper.get<HTMLInputElement>('#guide-title')
const content = () => wrapper.get<HTMLTextAreaElement>('textarea')
const click = async (text: string) => { await button(text).trigger('click'); await flushPromises() }
async function open(rows: GuideDraft[] = [draft]) {
  api.list.mockResolvedValueOnce(rows)
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/', component: GuideManagerView }, { path: '/other', component: { template: '<p>Other</p>' } }
  ] })
  await router.push('/')
  wrapper = mount(RouterView, { attachTo: document.body, global: {
    plugins: [router, createI18n({ legacy: false, locale: 'en', messages: { en: { guideManager: messages } } })],
    stubs: { teleport: true, AppLayout: { template: '<main><slot /></main>' }, ConfirmDialog: {
      props: ['show', 'message', 'confirmText', 'cancelText'], emits: ['confirm', 'cancel'],
      template: '<section v-if="show" role="dialog"><p>{{ message }}</p><button @click="$emit(\'confirm\')">{{ confirmText }}</button><button @click="$emit(\'cancel\')">{{ cancelText }}</button></section>'
    } }
  } })
  await flushPromises()
  return router
}
beforeEach(() => vi.resetAllMocks())
afterEach(() => wrapper?.unmount())

describe('GuideManagerView', () => {
  it('groups guides by category and orders each group by its numeric position', async () => {
    await open([{ ...draft, id: 'two', title: 'Last steps', category: ' Setup ', sort_order: 10 },
      { ...draft, id: 'three', title: 'Payment', category: 'Billing' }, draft])
    expect(wrapper.get('nav').findAll('h3').map(el => el.text())).toEqual(['Billing', 'Setup'])
    expect(wrapper.get('nav').text().indexOf('First steps')).toBeLessThan(wrapper.get('nav').text().indexOf('Last steps'))
  })
  it('saves a new draft, then publishes only the explicitly requested saved revision', async () => {
    await open([])
    await title().setValue(draft.title)
    await wrapper.get('#guide-category').setValue(draft.category)
    await wrapper.get('#guide-order').setValue('1')
    await content().setValue(draft.content)
    api.create.mockResolvedValueOnce(draft)
    await click(messages.save)
    expect(api.create).toHaveBeenCalledWith({ title: draft.title, category: 'Setup', sort_order: 1, content: draft.content })
    expect(api.publish).not.toHaveBeenCalled()
    api.publish.mockResolvedValueOnce({ ...draft, published: true, has_changes: false, revision: 4 })
    await click(messages.publish)
    expect(api.publish).toHaveBeenCalledWith('one', 3)
    expect(button(messages.publish).element.disabled).toBe(true)
  })
  it('preserves edits on conflict and on failed reload, then uses the newly loaded revision', async () => {
    await open()
    await content().setValue('My edited text')
    expect(button(messages.publish).element.disabled).toBe(true)
    api.update.mockRejectedValueOnce({ status: 409 })
    await click(messages.save)
    expect(api.update).toHaveBeenCalledWith('one', expect.objectContaining({ revision: 3, content: 'My edited text' }))
    expect(content().element.value).toBe('My edited text')
    expect(button(messages.save).element.disabled).toBe(true)
    await click(messages.reload)
    await click(messages.cancel)
    expect(api.list).toHaveBeenCalledTimes(1)
    api.list.mockRejectedValueOnce(new Error('offline'))
    await click(messages.reload)
    await click(messages.discard)
    expect(content().element.value).toBe('My edited text')
    api.list.mockResolvedValueOnce([{ ...draft, revision: 7, content: 'Server text' }])
    await click(messages.reload)
    await click(messages.discard)
    expect(content().element.value).toBe('Server text')
    await content().setValue('Reconciled')
    api.update.mockResolvedValueOnce({ ...draft, revision: 8, content: 'Reconciled' })
    await click(messages.save)
    expect(api.update).toHaveBeenLastCalledWith('one', expect.objectContaining({ revision: 7 }))
  })
  it('confirms before discarding edits on document switches and route navigation', async () => {
    const router = await open()
    await title().setValue('My work')
    await click(messages.newGuide)
    await click(messages.cancel)
    expect(title().element.value).toBe('My work')
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    const navigation = router.push('/other')
    await flushPromises()
    await click(messages.cancel)
    await navigation
    expect(router.currentRoute.value.path).toBe('/')
    await click(messages.newGuide)
    await click(messages.discard)
    expect(title().element.value).toBe('')
    expect((await router.push('/other'))).toBeUndefined()
  })
  it('lets the writer discard edits while staying on the same document', async () => {
    await open()
    await content().setValue('Temporary notes')
    await click(messages.discard)
    await click(messages.cancel)
    expect(content().element.value).toBe('Temporary notes')
    await click(messages.discard)
    await wrapper.get('[role="dialog"] button').trigger('click')
    await flushPromises()
    expect(content().element.value).toBe(draft.content)
    expect(button(messages.publish).element.disabled).toBe(false)
    expect(api.update).not.toHaveBeenCalled()
  })
  it('locks editing and navigation until a pending save finishes', async () => {
    const router = await open()
    await content().setValue('Updated')
    let finish!: (value: GuideDraft) => void
    api.update.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await click(messages.save)
    expect(wrapper.get('fieldset').element.disabled).toBe(true)
    await click(messages.save)
    expect(api.update).toHaveBeenCalledTimes(1)
    await router.push('/other')
    expect(router.currentRoute.value.path).toBe('/')
    finish({ ...draft, content: 'Updated', revision: 4 })
    await flushPromises()
    expect(wrapper.get('fieldset').element.disabled).toBe(false)
    await router.push('/other')
    expect(router.currentRoute.value.path).toBe('/other')
  })
  it('renders headings in preview and strips unsafe markup from edited Markdown', async () => {
    await open()
    await content().setValue('## New heading\n\n<script>unsafe()</script>')
    await click(messages.preview)
    const preview = wrapper.get('.markdown-body')
    expect(preview.get('h2').text()).toBe('New heading')
    expect(preview.find('script').exists()).toBe(false)
    await click(messages.write)
    expect(content().element.value).toContain('## New heading')
  })
  it('confirms unpublish and deletion and uses the returned revision for the next action', async () => {
    await open([{ ...draft, published: true, has_changes: false }])
    expect(wrapper.findAll('button').some(button => button.text() === messages.remove)).toBe(false)
    await click(messages.unpublish)
    await click(messages.cancel)
    expect(api.unpublish).not.toHaveBeenCalled()
    api.unpublish.mockResolvedValueOnce({ ...draft, revision: 4 })
    await click(messages.unpublish)
    await wrapper.get('[role="dialog"] button').trigger('click')
    await flushPromises()
    expect(api.unpublish).toHaveBeenCalledWith('one', 3)
    await click(messages.remove)
    expect(wrapper.get('[role="dialog"]').text()).toContain('Delete the draft “First steps”')
    await click(messages.cancel)
    expect(api.remove).not.toHaveBeenCalled()
    await click(messages.remove)
    await wrapper.get('[role="dialog"] button').trigger('click')
    await flushPromises()
    expect(api.remove).toHaveBeenCalledWith('one', 4)
    expect(wrapper.get('nav').text()).not.toContain('First steps')
  })
})

describe('Markdown insertion toolbar', () => {
  async function selectText(value: string, selected: string) {
    await open()
    await content().setValue(value)
    const area = content().element
    const start = value.indexOf(selected)
    area.focus()
    area.setSelectionRange(start, start + selected.length, 'backward')
    return area
  }
  function selection(area: HTMLTextAreaElement) {
    expect(document.activeElement).toBe(area)
    return area.value.slice(area.selectionStart, area.selectionEnd)
  }
  it.each([
    ['Heading', 'Topic', '## Topic', 'Topic'],
    ['Numbered steps', 'Open\nSave', '1. Open\n2. Save', 'Open\n2. Save'],
    ['Code block', '```js', '````\n```js\n````', '```js'],
    ['Table', 'Name', '| Name |', 'Name'],
  ])('wraps a selection with %s and keeps the surrounding text', async (action, text, markup, selected) => {
    const area = await selectText(`Before ${text} after`, text)
    await click(action)
    expect(area.value).toContain(markup)
    expect(area.value.startsWith('Before \n\n')).toBe(true)
    expect(area.value.endsWith('\n\n after')).toBe(true)
    expect(selection(area)).toBe(selected)
    expect(area.selectionDirection).toBe('backward')
    expect(button(messages.save).element.disabled).toBe(false)
  })
  it.each([['Link', '[Read this]'], ['Image', '![Read this]']])('inserts %s at the original selection after entering a URL', async (action, markup) => {
    const area = await selectText('Before Read this after', 'Read this')
    await click(action)
    await wrapper.get('input[type="url"]').setValue('https://example.com/doc(2)')
    await wrapper.get('[role="dialog"] form').trigger('submit')
    await flushPromises()
    expect(area.value).toBe(`Before ${markup}(https://example.com/doc%282%29) after`)
    expect(selection(area)).toBe('Read this')
  })
  it('inserts multiple screenshots and formatted instructions in a previewable two-column table', async () => {
    const area = await selectText('Before Replace after', 'Replace')
    await click('Screenshot steps')
    await wrapper.get('#guide-url').setValue('https://example.com/one(1).png\nhttps://example.com/two.png')
    await wrapper.get('#guide-step-description').setValue('**Open** the menu | Settings\nThen confirm')
    await wrapper.get('[role="dialog"] form').trigger('submit')
    await flushPromises()
    expect(area.value).toContain('Before \n\n')
    expect(area.value).toContain('https://example.com/one%281%29.png')
    expect(area.value).toContain(' after')
    await click(messages.preview)
    const table = wrapper.get('.guide-steps')
    expect(table.findAll('tbody td')).toHaveLength(2)
    expect(table.findAll('img')).toHaveLength(2)
    expect(table.get('strong').text()).toBe('Open')
    expect(table.get('tbody td:last-child').text()).toContain('menu | Settings')
  })
  it('rejects the whole screenshot insertion when any URL is unsafe', async () => {
    const area = await selectText('Keep this', 'this')
    await click('Screenshot steps')
    await wrapper.get('#guide-url').setValue('https://example.com/one.png\njavascript:alert(1)')
    await wrapper.get('[role="dialog"] form').trigger('submit')
    expect(wrapper.get('[role="alert"]').text()).toBeTruthy()
    expect(area.value).toBe('Keep this')
    await click(messages.cancel)
    expect(selection(area)).toBe('this')
  })
  it('rejects remote HTTP images that the site security policy would block', async () => {
    const area = await selectText('Keep this', 'this')
    await click('Screenshot steps')
    await wrapper.get('#guide-url').setValue('http://example.com/one.png')
    await wrapper.get('[role="dialog"] form').trigger('submit')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(area.value).toBe('Keep this')
  })
  it('lets keyboard users navigate all tools and select editable placeholder text', async () => {
    const area = await selectText('', '')
    const toolbar = wrapper.get('[role="toolbar"]')
    expect(toolbar.attributes('aria-label')).toBeTruthy()
    const actions = toolbar.findAll('button')
    expect(actions.filter(btn => btn.attributes('tabindex') === '0')).toHaveLength(1)
    actions[0].element.focus()
    await actions[0].trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(actions[1].element)
    await actions[1].trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(actions[actions.length - 1].element)
    await click('Heading')
    expect(selection(area)).toBe('Heading')
    await click(messages.preview)
    expect(wrapper.find('[role="toolbar"]').exists()).toBe(false)
    expect(wrapper.get('.markdown-body h2').text()).toBe('Heading')
  })
  it('rejects an invalid URL and restores the original selection on cancel', async () => {
    const area = await selectText('Keep this', 'this')
    await click('Image')
    const input = wrapper.get<HTMLInputElement>('input[type="url"]')
    const submit = wrapper.get<HTMLButtonElement>('[role="dialog"] button[type="submit"]')
    expect(document.activeElement).toBe(input.element)
    await input.trigger('keydown', { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(submit.element)
    await submit.trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(input.element)
    await input.setValue('not a web address')
    await wrapper.get('[role="dialog"] form').trigger('submit')
    expect(wrapper.get('[role="dialog"] [role="alert"]').text()).toBeTruthy()
    await click(messages.cancel)
    expect(area.value).toBe('Keep this')
    expect(selection(area)).toBe('this')
  })
})

describe('Guide field limits', () => {
  it('counts trimmed Unicode code points and submits normalized metadata', async () => {
    await open([])
    const category = wrapper.get<HTMLInputElement>('#guide-category')
    const name = '🧭'.repeat(160)
    const group = '📚'.repeat(80)
    await title().setValue('\u0085\u3000')
    expect(button(messages.save).element.disabled).toBe(true)
    await title().setValue(` ${name}x `)
    expect(title().attributes('aria-invalid')).toBe('true')
    expect(button(messages.save).element.disabled).toBe(true)
    await title().setValue(`\u0085${name}\u3000`)
    await category.setValue(` ${group}x `)
    expect(category.attributes('aria-invalid')).toBe('true')
    expect(button(messages.save).element.disabled).toBe(true)
    await category.setValue(` ${group} `)
    expect(button(messages.save).element.disabled).toBe(false)
    api.create.mockResolvedValueOnce({ ...draft, title: name, category: group, content: '' })
    await click(messages.save)
    expect(api.create).toHaveBeenCalledWith({ title: name, category: group, content: '', sort_order: 0 })
  })
  it('accepts exactly 1 MiB of multibyte Markdown and flags one extra byte', async () => {
    await open()
    const full = '🧭'.repeat(262144)
    await content().setValue(full + ' ')
    expect(button(messages.save).element.disabled).toBe(true)
    expect(content().attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#guide-content-limit').text()).toContain('1 MiB')
    await content().setValue(full)
    expect(button(messages.save).element.disabled).toBe(false)
    expect(content().attributes('aria-invalid')).toBe('false')
  })
  it.each(['', ' \t\n\u0085\u3000'])('allows a blank draft to be saved but blocks publishing it', async blank => {
    await open()
    await content().setValue(blank)
    api.update.mockResolvedValueOnce({ ...draft, revision: 4, content: blank })
    await click(messages.save)
    expect(api.update).toHaveBeenCalledWith(draft.id, expect.objectContaining({ content: blank }))
    expect(button(messages.publish).element.disabled).toBe(true)
    expect(wrapper.text()).toContain(messages.blankDraft)
    await click(messages.publish)
    expect(api.publish).not.toHaveBeenCalled()
  })
})
