import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import BlobImage from '../BlobImage.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

afterEach(() => vi.unstubAllGlobals())

describe('BlobImage', () => {
  it('keeps an accessible skeleton until the current image decodes', async () => {
    vi.stubGlobal('URL', { createObjectURL: vi.fn().mockReturnValue('blob:pending'), revokeObjectURL: vi.fn() })
    const wrapper = mount(BlobImage, { props: { blob: new Blob(['a']), alt: 'Reference' } })

    expect(wrapper.get('[data-image-loading]').attributes('aria-busy')).toBe('true')
    expect(wrapper.get('[data-image-skeleton]').exists()).toBe(true)
    await wrapper.get('img').trigger('load')
    expect(wrapper.get('[data-image-loading]').attributes('aria-busy')).toBe('false')
    expect(wrapper.find('[data-image-skeleton]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('retries only the failed image resource and restores the loading state', async () => {
    const create = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:retry')
    const revoke = vi.fn()
    vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke })
    const wrapper = mount(BlobImage, { props: { blob: new Blob(['a']), alt: 'Reference' } })
    await wrapper.get('img').trigger('error')

    expect(wrapper.get('[data-image-error]').exists()).toBe(true)
    await wrapper.get('[data-image-retry]').trigger('click')
    expect(create).toHaveBeenCalledTimes(2)
    expect(wrapper.get('img').attributes('src')).toBe('blob:retry')
    expect(wrapper.get('[data-image-loading]').attributes('aria-busy')).toBe('true')
    wrapper.unmount()
  })

  it('ignores a delayed load event from the replaced image after retry', async () => {
    const create = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:retry')
    vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: vi.fn() })
    const wrapper = mount(BlobImage, { props: { blob: new Blob(['a']), alt: 'Reference' } })
    const staleImage = wrapper.get('img').element
    await wrapper.get('img').trigger('error')
    await wrapper.get('[data-image-retry]').trigger('click')
    staleImage.dispatchEvent(new Event('load'))
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-image-loading]').attributes('aria-busy')).toBe('true')
    expect(wrapper.find('[data-image-skeleton]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('replaces and releases image URLs without retaining old image data', async () => {
    const create = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second')
    const revoke = vi.fn()
    vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke })
    const wrapper = mount(BlobImage, { props: { blob: new Blob(['a']), alt: 'Reference' } })
    expect(wrapper.get('img').attributes('src')).toBe('blob:first')
    await wrapper.setProps({ blob: new Blob(['b']) })
    expect(wrapper.get('img').attributes('src')).toBe('blob:second')
    expect(revoke).toHaveBeenCalledWith('blob:first')
    wrapper.unmount()
    expect(revoke).toHaveBeenCalledWith('blob:second')
  })
})
