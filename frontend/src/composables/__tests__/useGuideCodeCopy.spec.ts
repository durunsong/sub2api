import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { useGuideCodeCopy } from '../useGuideCodeCopy'
import { renderGuideMarkdown } from '@/utils/guideMarkdown'

vi.mock('@/i18n', () => ({ i18n: { global: { t: (key: string) => key } } }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError: vi.fn() }) }))
let wrapper: VueWrapper
const writeText = vi.fn()
const markup = '```sh\nprintf "<hello>"\n  echo ok\n```\n\n```\nsecond\n```\n\n`inline`'
function open() {
  wrapper = mount(defineComponent({
    props: { content: { type: String, default: markup } },
    setup(props) {
      const body = ref<HTMLElement>()
      useGuideCodeCopy(body, () => props.content)
      return { body, renderGuideMarkdown }
    },
    template: '<div ref="body" v-html="renderGuideMarkdown(content, \'echo\').html" />',
  }), { attachTo: document.body })
}
beforeEach(() => {
  vi.useFakeTimers()
  writeText.mockReset().mockResolvedValue(undefined)
  vi.stubGlobal('isSecureContext', true)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
})
afterEach(() => { wrapper?.unmount(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('guide code copy controls', () => {
  it('copies only the selected block with exact whitespace and resets its success feedback', async () => {
    open(); await flushPromises()
    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(2)
    await buttons[0].trigger('click'); await flushPromises()
    expect(writeText).toHaveBeenCalledWith('printf "<hello>"\n  echo ok\n')
    expect(buttons[0].text()).toBe('common.copied')
    expect(buttons[1].text()).toBe('common.copy')
    await vi.advanceTimersByTimeAsync(2000)
    expect(buttons[0].text()).toBe('common.copy')
    await buttons[1].trigger('click'); await flushPromises()
    expect(writeText).toHaveBeenLastCalledWith('second\n')
  })
  it('reports failure and allows retry without claiming a successful copy', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'))
    open(); await flushPromises()
    const button = wrapper.get('button')
    await button.trigger('click'); await flushPromises()
    expect(button.text()).toBe('common.copyFailed')
    expect(button.attributes('disabled')).toBeUndefined()
    await button.trigger('click'); await flushPromises()
    expect(button.text()).toBe('common.copied')
  })
  it('does not update old controls after navigating while a copy is pending', async () => {
    let finish!: () => void
    writeText.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
    open(); await flushPromises()
    await wrapper.get('button').trigger('click')
    await wrapper.setProps({ content: '```\nnew article\n```' })
    await flushPromises()
    finish(); await flushPromises()
    expect(wrapper.findAll('button')).toHaveLength(1)
    expect(wrapper.get('button').text()).toBe('common.copy')
    await wrapper.get('button').trigger('click'); await flushPromises()
    expect(writeText).toHaveBeenLastCalledWith('new article\n')
  })
})
