import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import GuideReaderView from '../GuideReaderView.vue'
import en from '@/i18n/locales/en/guideReader'
import zh from '@/i18n/locales/zh/guideReader'

const { list, get, copy, store } = vi.hoisted(() => ({
  list: vi.fn(), get: vi.fn(), copy: vi.fn().mockResolvedValue(true), store: {
    cachedPublicSettings: { custom_menu_items: [] as { id: string; label: string; visibility: string }[] }, docUrl: '',
  },
}))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: copy }) }))
vi.mock('@/api/guides', () => ({ guideAPI: { list, get } }))
vi.mock('@/stores', () => ({ useAppStore: () => store }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { props: ['fullscreen'], template: '<div :data-fullscreen="fullscreen"><slot /></div>' } }))
const locale = ref('en')
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale, t: (key: string) => en[key.split('.')[1] as keyof typeof en] }) }))

const intro = { id: 'first', title: 'First steps', category: 'Basics', sort_order: 1 }
const billing = { id: 'billing', title: 'Billing', category: 'Account', sort_order: 2 }
const setup = { id: 'setup', title: 'Set up', category: 'Basics', sort_order: 3 }
const content = '## 配置\n\nFirst\n\n## 配置\n\n```sh\nexample\n```\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n<script>unsafe()</script>'
let wrapper: ReturnType<typeof mount>
async function open(path = '/guides') {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'Guides', path: '/guides/:id?', component: GuideReaderView },
    { name: 'CustomPage', path: '/custom/:id', component: {} },
  ] })
  await router.push(path)
  wrapper = mount(GuideReaderView, { global: { plugins: [router], stubs: { GuideSearch: true } }, attachTo: document.body })
  await flushPromises()
  return router
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

beforeEach(() => {
  locale.value = 'en'
  list.mockReset().mockResolvedValue([setup, billing, intro])
  get.mockReset().mockImplementation(async id => ({ ...[intro, billing, setup].find(item => item.id === id), content }))
  store.cachedPublicSettings.custom_menu_items = []
  store.docUrl = ''
})
afterEach(() => { wrapper?.unmount(); vi.restoreAllMocks() })

describe('guide reader', () => {
  it('opens an article directly from a readable library fragment', async () => {
    list.mockResolvedValue([{ ...intro, slug: 'claude-code' }, { ...billing, slug: 'billing-help' }])
    const router = await open('/guides#claude-code')
    expect(router.currentRoute.value.path).toBe('/guides/claude-code')
    expect(router.currentRoute.value.hash).toBe('')
    expect(wrapper.get('article h1').text()).toBe('First steps')
  })

  it('offers unique section links, copies an absolute link and decodes direct-entry fragments', async () => {
    const scroll = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll })
    const router = await open('/guides/first#%E9%85%8D%E7%BD%AE-2')
    const heads = wrapper.findAll('article h2[id]')
    await vi.waitFor(() => expect(scroll.mock.contexts.at(-1)).toBe(heads[1].element))
    const anchors = wrapper.findAll('article .guide-heading-link')
    expect(anchors.map(a => decodeURIComponent(a.attributes('href')))).toEqual(['/guides/first#配置', '/guides/first#配置-2'])
    await wrapper.findAll('.guide-heading-copy')[0].trigger('click')
    expect(decodeURIComponent(copy.mock.calls.at(-1)![0])).toBe(`${window.location.origin}/guides/first#配置`)
    await anchors[0].trigger('click'); await flushPromises()
    expect(router.currentRoute.value.hash).toBe('#配置')
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  })

  it('enters and exits full-width reading while preserving the article and prioritizing image Escape', async () => {
    get.mockResolvedValue({ ...intro, content: '## Setup\n\n![Screen](https://example.com/screen.png)' })
    await open('/guides/first')
    const toggle = wrapper.get('[data-testid="guide-fullscreen"]')
    await toggle.trigger('click')
    expect(wrapper.get('[data-fullscreen]').attributes('data-fullscreen')).toBe('true')
    expect(toggle.text()).toContain('Exit full screen')
    expect(wrapper.get('nav[aria-label="Articles"]').exists()).toBe(true)
    await wrapper.get('article img').trigger('click'); await flushPromises()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(wrapper.get('[data-fullscreen]').attributes('data-fullscreen')).toBe('true')
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(wrapper.get('[data-fullscreen]').attributes('data-fullscreen')).toBe('false')
    expect(get).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(toggle.element)
    await toggle.trigger('click'); await toggle.trigger('click')
    expect(wrapper.get('[data-fullscreen]').attributes('data-fullscreen')).toBe('false')
  })

  it('canonicalizes legacy IDs, keeps section/query links and uses slugs throughout navigation', async () => {
    list.mockResolvedValue([{ ...intro, slug: 'first-steps' }, { ...billing, slug: 'billing-help' }])
    get.mockImplementation(async id => ({ ...[intro, billing].find(item => item.id === id), slug: id === 'first' ? 'first-steps' : 'billing-help', content }))
    const router = await open('/guides/first?from=help#配置-2')
    expect(router.currentRoute.value.path).toBe('/guides/first-steps')
    expect(router.currentRoute.value.query).toEqual({ from: 'help' })
    expect(decodeURIComponent(router.currentRoute.value.hash)).toBe('#配置-2')
    expect(wrapper.get('article h1').text()).toBe('First steps')
    expect(wrapper.get('a[rel="prev"]').attributes('href')).toBe('/guides/billing-help')
    expect(wrapper.get('nav[aria-label="On this page"] a').attributes('href')).toContain('/guides/first-steps')
    expect(get).toHaveBeenCalledTimes(1)
    wrapper.getComponent({ name: 'GuideSearch' }).vm.$emit('select', 'billing', 'example')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/guides/billing-help')
    expect(wrapper.get('article mark').text()).toBe('example')
  })

  it('opens screenshots by keyboard, traps focus, closes on Escape and preserves linked images', async () => {
    get.mockResolvedValue({ ...intro, content: '![Menu](https://example.com/menu.png)\n\n[![Linked](https://example.com/link.png)](https://example.com)' })
    await open('/guides/first')
    const picture = wrapper.get<HTMLElement>('article img[role="button"]')
    expect(picture.attributes('tabindex')).toBe('0')
    expect(wrapper.get('article a img').attributes('role')).toBeUndefined()
    picture.element.focus()
    await picture.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.querySelector('img')?.src).toBe('https://example.com/menu.png')
    const close = dialog.querySelector('button')!
    expect(document.activeElement).toBe(close)
    close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(close)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())
    expect(document.activeElement).toBe(picture.element)
    await picture.trigger('click')
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  })
  it('opens the first sorted guide and paginates in the same order as the grouped index', async () => {
    const router = await open()
    expect(router.currentRoute.value.path).toBe('/guides/billing')
    const index = wrapper.get('nav[aria-label="Articles"]')
    expect(index.findAll('a').map(link => link.text())).toEqual(['Billing', 'First steps', 'Set up'])
    expect(index.text()).toContain('Basics')
    await wrapper.get('a[rel="next"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('article h1').text()).toBe('First steps')
    expect(wrapper.get('a[rel="prev"]').attributes('href')).toBe('/guides/billing')
  })

  it('opens a search result with highlighted body text and leaves the library visible', async () => {
    const router = await open('/guides/billing')
    wrapper.getComponent({ name: 'GuideSearch' }).vm.$emit('select', 'first', 'example')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/guides/first')
    expect(wrapper.get('article mark').text()).toBe('example')
    expect(wrapper.get('nav[aria-label="Articles"]').findAll('a')).toHaveLength(3)
  })

  it('orders tied articles by title then ID and regroups when the locale changes', async () => {
    list.mockResolvedValue([
      { ...intro, category: '张' },
      { ...setup, category: '李', title: 'Setup', id: 'z' },
      { ...setup, category: '李', title: 'Account', id: 'a' },
      { ...setup, category: '李', title: 'Setup', id: 'b' },
    ])
    const router = await open('/guides/first')
    const index = wrapper.get('nav[aria-label="Articles"]')
    const hrefs = () => index.findAll('a').map(link => link.attributes('href'))
    expect(hrefs()).toEqual(['/guides/first', '/guides/a', '/guides/b', '/guides/z'])
    locale.value = 'zh'
    await flushPromises()
    expect(hrefs()).toEqual(['/guides/a', '/guides/b', '/guides/z', '/guides/first'])
    expect(router.currentRoute.value.path).toBe('/guides/first')
    expect(wrapper.get('a[rel="prev"]').attributes('href')).toBe('/guides/z')
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('shares distinct section URLs and restores the matching heading on direct entry, back and forward', async () => {
    const scroll = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll })
    const router = await open('/guides/first')
    expect(wrapper.get('pre code').text()).toBe('example')
    expect(wrapper.get('table td').text()).toBe('1')
    expect(wrapper.find('article script').exists()).toBe(false)
    const heads = wrapper.findAll('article h2[id]')
    expect(heads).toHaveLength(2)
    const [a, b] = heads.map(h => h.attributes('id'))
    expect(a).toBeTruthy(); expect(b).toBeTruthy(); expect(a).not.toBe(b)
    const links = wrapper.findAll('nav[aria-label="On this page"] a')
    expect(links.map(link => decodeURIComponent(link.attributes('href')))).toEqual([a, b].map(id => `/guides/first#${id}`))
    await links[0].trigger('click'); await flushPromises()
    await links[1].trigger('click'); await flushPromises()
    await vi.waitFor(() => expect(scroll.mock.contexts.at(-1)).toBe(heads[1].element))
    router.back()
    await vi.waitFor(() => expect(scroll.mock.contexts.at(-1)).toBe(heads[0].element))
    router.forward()
    await vi.waitFor(() => expect(scroll.mock.contexts.at(-1)).toBe(heads[1].element))
    scroll.mockClear()
    await links[1].trigger('click')
    await vi.waitFor(() => expect(scroll.mock.contexts.at(-1)).toBe(heads[1].element))
    expect(get).toHaveBeenCalledTimes(1)
    const url = router.currentRoute.value.fullPath
    wrapper.unmount(); await open(url)
    await vi.waitFor(() => expect(scroll.mock.contexts.at(-1)).toBe(wrapper.findAll('article h2[id]')[1].element))
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  })

  it('does not replace the current article when an earlier request finishes late', async () => {
    const waiting = deferred<object>()
    get.mockReturnValueOnce(waiting.promise)
    const router = await open('/guides/first')
    expect(wrapper.get('[role="status"]').text()).toBe(en.loadingArticle)
    await router.push('/guides/billing'); await flushPromises()
    waiting.resolve({ ...intro, content }); await flushPromises()
    expect(wrapper.get('article h1').text()).toBe('Billing')
  })

  it('distinguishes loading and retryable list and detail failures from an empty library', async () => {
    const pending = deferred<typeof intro[]>()
    list.mockRejectedValueOnce(new Error()).mockReturnValueOnce(pending.promise)
    get.mockRejectedValueOnce(new Error())
    await open('/guides/setup')
    expect(wrapper.get('[role="alert"]').text()).toContain(en.listError)
    await wrapper.get('[role="alert"] button').trigger('click')
    expect(wrapper.get('[role="status"]').text()).toBe(en.loadingList)
    pending.resolve([setup]); await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain(en.articleError)
    await wrapper.get('[role="alert"] button').trigger('click'); await flushPromises()
    expect(wrapper.get('article h1').text()).toBe('Set up')
  })

  it('keeps every visible tutorial menu ahead of the external documentation fallback', async () => {
    list.mockResolvedValue([])
    store.docUrl = 'https://docs.example.test/'
    store.cachedPublicSettings.custom_menu_items = [
      { id: 'old', label: ' 文档 ', visibility: 'user' }, { id: 'new', label: ' 使用教程 ', visibility: 'user' },
      { id: 'admin', label: '文档', visibility: 'admin' }, { id: 'other', label: '文档二', visibility: 'user' },
    ]
    await open()
    expect(wrapper.findAll('a').map(a => a.attributes('href'))).toEqual(['/custom/old', '/custom/new'])
    expect(get).not.toHaveBeenCalled()
  })

  it.each([[' https://docs.example.test ', 'https://docs.example.test/'], ['javascript:void(0)', null], ['', null]])(
    'renders only a safe documentation link for %j when no tutorial menu exists', async (url, href) => {
      list.mockResolvedValue([]); store.docUrl = url as string
      await open()
      expect(wrapper.text()).toContain(en.empty)
      expect(wrapper.find('a').exists() ? wrapper.get('a').attributes('href') : null).toBe(href)
    },
  )

  it('has matching Chinese and English locale keys', () => {
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
  })
})
