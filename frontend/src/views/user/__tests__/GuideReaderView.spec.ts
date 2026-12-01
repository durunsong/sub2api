import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import GuideReaderView from '../GuideReaderView.vue'
import en from '@/i18n/locales/en/guideReader'
import zh from '@/i18n/locales/zh/guideReader'

const { list, get, store } = vi.hoisted(() => ({
  list: vi.fn(), get: vi.fn(), store: {
    cachedPublicSettings: { custom_menu_items: [] as { id: string; label: string; visibility: string }[] }, docUrl: '',
  },
}))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn().mockResolvedValue(true) }) }))
vi.mock('@/api/guides', () => ({ guideAPI: { list, get } }))
vi.mock('@/stores', () => ({ useAppStore: () => store }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<div><slot /></div>' } }))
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
