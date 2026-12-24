import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ImageLoadingSkeleton from './ImageLoadingSkeleton.vue'

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('ImageLoadingSkeleton', () => {
  it('pauses while the document is hidden and cleans up its listener', async () => {
    const wrapper = mount(ImageLoadingSkeleton)
    expect(wrapper.attributes('data-motion')).toBe('running')
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await wrapper.vm.$nextTick()
    expect(wrapper.attributes('data-motion')).toBe('paused')
    wrapper.unmount()
    delete (document as { hidden?: boolean }).hidden
  })

  it('pauses when outside the viewport', async () => {
    let callback: IntersectionObserverCallback | undefined
    const disconnect = vi.fn()
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb: IntersectionObserverCallback) { callback = cb }
      observe() {}
      disconnect = disconnect
    })
    const wrapper = mount(ImageLoadingSkeleton)
    callback?.([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver)
    await wrapper.vm.$nextTick()
    expect(wrapper.attributes('data-motion')).toBe('paused')
    wrapper.unmount()
    expect(disconnect).toHaveBeenCalledOnce()
  })
})
