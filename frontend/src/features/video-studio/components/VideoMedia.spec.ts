import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import VideoMedia from './VideoMedia.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

afterEach(() => vi.unstubAllGlobals())

describe('VideoMedia image covers', () => {
  it('shows a skeleton until the local image decodes and retries only that image', async () => {
    const create = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:retry')
    const revoke = vi.fn()
    vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke })
    const wrapper = mount(VideoMedia, { props: { blob: new Blob(['cover']), kind: 'image', alt: 'Cover' }, attrs: { style: 'transform: scale(0.5)', class: 'object-cover' } })
    expect(wrapper.get('[data-media-image]').attributes('style')).toContain('scale(0.5)')
    expect(wrapper.get('img').attributes('style')).toBeUndefined()

    expect(wrapper.get('[data-media-image]').attributes('aria-busy')).toBe('true')
    expect(wrapper.get('[data-media-image-skeleton]').exists()).toBe(true)
    await wrapper.get('img').trigger('load')
    expect(wrapper.get('[data-media-image]').attributes('aria-busy')).toBe('false')
    await wrapper.get('img').trigger('error')
    expect(wrapper.get('[data-media-image-error]').exists()).toBe(true)
    await wrapper.get('[data-media-image-retry]').trigger('click')
    expect(wrapper.get('img').attributes('src')).toBe('blob:retry')
    expect(wrapper.get('[data-media-image]').attributes('aria-busy')).toBe('true')
    expect(create).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})
