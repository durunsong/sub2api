import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import type { GuideSearchResult } from '@/api/guides'
import en from '@/i18n/locales/en/guideSearch'
import zh from '@/i18n/locales/zh/guideSearch'
import GuideSearch from '../GuideSearch.vue'

const first = { id: 'a', title: 'Using [A]', category: 'Setup', snippet: '<b>[a]</b> or [A]' }
const second = { ...first, id: 'b', title: 'Other guide' }
const search = vi.fn<(q: string, signal?: AbortSignal) => Promise<GuideSearchResult[]>>()
function open(locale = 'en') {
  return mount(GuideSearch, { attachTo: document.body, props: { guideApi: { search } }, global: {
    plugins: [createI18n({ legacy: false, locale, messages: { en: { guideSearch: en }, zh: { guideSearch: zh } } })],
  } })
}
function pending() {
  let resolve!: (value: GuideSearchResult[]) => void
  const promise = new Promise<GuideSearchResult[]>(done => { resolve = done })
  return { promise, resolve }
}
async function settle() {
  await vi.advanceTimersByTimeAsync(300)
  await flushPromises()
}
enableAutoUnmount(afterEach)
beforeEach(() => { vi.useFakeTimers(); search.mockReset().mockResolvedValue([first, second]) })
afterEach(() => { vi.useRealTimers(); document.body.replaceChildren() })

describe('GuideSearch', () => {
  it('debounces edits, highlights literal text safely, and emits the keyboard selection', async () => {
    const wrapper = open()
    const input = wrapper.get('input')
    expect(document.activeElement).not.toBe(input.element)
    await input.setValue('[')
    await input.setValue('  [a] ')
    expect(search).not.toHaveBeenCalled()
    await settle()
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith('[a]', expect.any(AbortSignal))
    const options = wrapper.findAll('[role="option"]')
    expect(options[0].text()).toContain('Setup')
    expect(options[0].findAll('mark').map(mark => mark.text())).toEqual(['[A]', '[a]', '[A]'])
    expect(options[0].find('b').exists()).toBe(false)
    await input.trigger('keydown', { key: 'ArrowUp' })
    expect(input.attributes('aria-activedescendant')).toBe(options[1].attributes('id'))
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(input.attributes('aria-activedescendant')).toBe(options[0].attributes('id'))
    await input.trigger('keydown', { key: 'ArrowUp' })
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('select')).toEqual([['b', '[a]']])
    expect(input.attributes('aria-expanded')).toBe('false')
  })

  it('cancels on edit and dismissal, even if the API ignores the signal', async () => {
    const old = pending(), current = pending()
    search.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
    const wrapper = open(), input = wrapper.get('input')
    await input.setValue('old'); await settle()
    await input.setValue('new')
    expect(search.mock.calls[0][1]?.aborted).toBe(true)
    await settle()
    old.resolve([first]); await flushPromises()
    expect(wrapper.find('[role="option"]').exists()).toBe(false)
    await input.trigger('keydown', { key: 'Escape' })
    expect(search.mock.calls[1][1]?.aborted).toBe(true)
    current.resolve([second]); await flushPromises()
    expect(input.attributes('aria-expanded')).toBe('false')
  })

  it('waits for IME commit and supports pointer selection', async () => {
    const wrapper = open('zh'), input = wrapper.get('input')
    await input.trigger('compositionstart')
    await input.setValue('zhong')
    await input.trigger('keydown', { key: 'Enter', isComposing: true }); await settle()
    expect(search).not.toHaveBeenCalled()
    input.element.value = '中'
    await input.trigger('compositionend'); await settle()
    expect(search.mock.calls.map(([q]) => q)).toEqual(['中'])
    await wrapper.get('[role="option"]').trigger('click')
    expect(wrapper.emitted('select')).toEqual([['a', '中']])
  })

  it('shows loading, a retryable error and the empty state in the active locale', async () => {
    const request = pending()
    search.mockRejectedValueOnce(new Error('private diagnostic')).mockReturnValueOnce(request.promise)
    const wrapper = open('zh'), input = wrapper.get('input')
    await input.setValue('教程'); await settle()
    expect(wrapper.get('[role="status"]').text()).toContain('搜索失败')
    expect(wrapper.text()).not.toContain('private diagnostic')
    await wrapper.get('button[type="button"]').trigger('click')
    expect(wrapper.get('[role="status"]').text()).toContain('正在搜索')
    request.resolve([]); await flushPromises()
    expect(wrapper.get('[role="status"]').text()).toContain('没有找到')
  })

  it('focuses on shortcut, submits immediately, and closes on outside pointer or focus exit', async () => {
    const wrapper = open(), input = wrapper.get('input')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true }))
    expect(document.activeElement).toBe(input.element)
    await input.setValue('guide'); await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(wrapper.findAll('[role="option"]')).toHaveLength(2)
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); await flushPromises()
    expect(input.attributes('aria-expanded')).toBe('false')
    await input.setValue('again'); await settle()
    const outside = document.body.appendChild(document.createElement('button'))
    outside.focus(); await flushPromises()
    expect(input.attributes('aria-expanded')).toBe('false')
    await settle(); expect(search).toHaveBeenCalledTimes(2)
  })
})
