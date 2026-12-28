import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import en from '@/i18n/locales/en/imageStudio'
import zh from '@/i18n/locales/zh/imageStudio'
import MaskEditor from '../MaskEditor.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { nextTick, reactive, type Component, type Plugin } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ImageStudioView from '@/views/user/ImageStudioView.vue'
import MediaStudioView from '@/views/user/MediaStudioView.vue'

const fixture = vi.hoisted(() => ({ state: {} as Record<string, any>, auth: { user: { id: 1 } } }))
vi.mock('vue-i18n', async (original) => ({ ...(await original<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key, te: () => true, locale: { value: 'en' } }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ sidebarCollapsed: false, mobileOpen: false }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => fixture.auth }))
vi.mock('@/features/image-studio/useImageStudio', () => ({ useImageStudio: () => fixture.state }))

enableAutoUnmount(afterEach)
let observeSubmit: (visible: boolean) => void = () => {}
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal('visualViewport', undefined)
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) {
      observeSubmit = visible => callback([{ isIntersecting: visible, intersectionRatio: visible ? 1 : 0 } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
    }
    observe() {}
    disconnect() {}
  })
  fixture.auth = reactive({ user: { id: 1 } })
  fixture.state = {
    models: [], enabled: true, catalogLoading: false, loading: false, error: '', storageError: '',
    modelID: '', prompt: '', size: 'auto', quality: 'auto', count: 1, aspectRatio: '1:1', resolution: '1K',
    references: [], layout: 'side', assets: [], prompts: [], categoryID: null, selectedModel: undefined, activeCount: 0, canGenerate: false,
    categories: [{ id: 'a', name: 'Design' }, { id: 'b', name: 'Ideas' }],
    history: [{ id: 'one', createdAt: 1, status: 'success', snapshot: { model: 'image-model', prompt: 'A sailboat', size: 'auto', quality: 'auto' }, images: [new Blob(['x'])], references: [], categoryID: 'a', categoryIDs: ['a'], favorite: false }],
    tasks: [{ id: 'one', status: 'success', saved: true }],
    refresh: vi.fn(), submit: vi.fn(), cancel: vi.fn(), dismissTasks: vi.fn(), retry: vi.fn(), loadHistory: vi.fn(), newDraft: vi.fn(), addReferences: vi.fn(), removeReference: vi.fn(), deleteHistory: vi.fn(), favorite: vi.fn(), categorize: vi.fn(), saveCategory: vi.fn(), deleteCategory: vi.fn(), saveAsset: vi.fn(), uploadAssets: vi.fn(), deleteAsset: vi.fn(), savePrompt: vi.fn(), deletePrompt: vi.fn(), exportBackup: vi.fn(), importBackup: vi.fn(), saveUnsaved: vi.fn()
  }
})

function render(component: Component = ImageStudioView, plugins: Plugin[] = [], selectStub: Component = true) {
  return mount(component, { attachTo: document.body, global: { plugins, stubs: {
    AppLayout: { name: 'AppLayout', props: ['fullscreen'], template: '<div><slot /></div>' },
    BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
    GenerationPending: true, ConfirmDialog: true, BlobImage: true, Select: selectStub, Icon: true, MaskEditor: true, WorkflowLibrary: true, VideoStudio: true
  } } })
}

describe('ImageStudioView', () => {
  it('shows the existing image group without a multiplier suffix', () => {
    fixture.state.models = [{ id: 'image', model: 'image-model', label: 'Image model', group_name: 'Image group', display_multiplier: 0.2 }]
    const wrapper = render(ImageStudioView, [], { props: ['options'], template: '<div data-model-options>{{ options.map(option => option.label).join("|") }}</div>' })
    expect(wrapper.get('[data-model-options]').text()).toBe('Image model · Image group')
  })

  it('previews the selected crop and keeps the original dimensions for generation', async () => {
    fixture.state.selectedModel = { sizes: ['auto', '1024x1024', '1024x1536'], qualities: [], pricing: { mode: 'token' } }
    const wrapper = render()
    await wrapper.get('.fullscreen-toggle').trigger('click')
    const trigger = wrapper.get('button[aria-label="imageStudio.requestedSize"]')
    await trigger.trigger('click')
    const panel = document.querySelector<HTMLElement>('[role="dialog"][aria-label="imageStudio.requestedSize"]')!
    expect(panel.querySelector('.framing-window')).toBeNull()
    panel.querySelector<HTMLButtonElement>('[data-frame="1024x1536"]')!.click()
    await nextTick()
    expect(fixture.state.size).toBe('1024x1536')
    expect(trigger.text()).toContain('1024×1536')
    expect(panel.textContent).toContain('2:3')
    expect(panel.querySelector('.framing-window')).not.toBeNull()
    wrapper.get('#studio-prompt').element.focus()
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger.element)
    expect(wrapper.get('.fullscreen-toggle').attributes('aria-pressed')).toBe('true')
    expect(fixture.state.submit).not.toHaveBeenCalled()
  })

  it('shows the committed custom dimensions and keeps validation in the composer', async () => {
    fixture.state.selectedModel = { supports_custom_size: true, sizes: ['1024x1024'], qualities: [], pricing: { mode: 'token' } }
    fixture.state.size = '1024x1024'
    const wrapper = render()
    const trigger = wrapper.get('button[aria-label="imageStudio.requestedSize"]')
    await trigger.trigger('click')
    document.querySelector<HTMLButtonElement>('[data-frame="__custom"]')!.click()
    await nextTick()
    await nextTick()
    const width = document.querySelector<HTMLInputElement>('[role="dialog"] input[max="3840"]')!
    expect(document.activeElement).toBe(width)
    const edit = async (value: string) => {
      width.value = value
      width.dispatchEvent(new Event('input'))
      width.dispatchEvent(new Event('blur'))
      await nextTick()
    }
    await edit('1536')
    expect(trigger.text()).toContain('1536×1024')
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('3:2')
    await edit('16')
    expect(width.getAttribute('aria-invalid')).toBe('true')
  })

  it('changes Gemini framing without replacing its resolution', async () => {
    fixture.state.selectedModel = { protocol: 'gemini', sizes: ['1K', '2K'], qualities: [], pricing: { mode: 'token' } }
    fixture.state.size = '2K'
    const wrapper = render()
    await wrapper.get('button[aria-label="imageStudio.aspectRatio"]').trigger('click')
    document.querySelector<HTMLButtonElement>('[data-frame="21:9"]')!.click()
    await nextTick()
    expect(fixture.state.aspectRatio).toBe('21:9')
    expect(fixture.state.size).toBe('2K')
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('2K')
  })

  it('canonicalizes a direct image studio URL to the image tab', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/image-studio', component: MediaStudioView }] })
    await router.push('/image-studio')
    await router.isReady()
    render(MediaStudioView, [router])
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/image-studio?tab=image')
  })

  it.each(['image', 'video'] as const)('shares fullscreen across tabs when entered from %s', async initialTab => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/image-studio', component: MediaStudioView }] })
    await router.push(`/image-studio?tab=${initialTab}`)
    await router.isReady()
    const wrapper = render(MediaStudioView, [router])
    const otherTab = initialTab === 'image' ? 'video' : 'image'
    const toggle = () => wrapper.findAll('button').find(button => button.isVisible() && /(?:imageStudio\.(?:enter|exit)Fullscreen|videoStudio\.(?:fullscreen|exitFullscreen))/.test(button.text()))!
    const prompt = wrapper.get('#studio-prompt')
    await prompt.setValue('Keep this draft across tabs')
    expect(wrapper.getComponent({ name: 'AppLayout' }).props('fullscreen')).toBe(false)
    await toggle().trigger('click')
    expect(wrapper.getComponent({ name: 'AppLayout' }).props('fullscreen')).toBe(true)

    await wrapper.get(`[data-studio-tab="${otherTab}"]`).trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe(otherTab)
    expect(wrapper.getComponent({ name: 'AppLayout' }).props('fullscreen')).toBe(true)
    expect(toggle().attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('#studio-panel-image').classes()).toContain('is-fullscreen')
    expect(wrapper.get('#studio-panel-video').classes()).toContain('video-fullscreen')
    expect(wrapper.get('#studio-prompt').element).toBe(prompt.element)
    expect((prompt.element as HTMLTextAreaElement).value).toBe('Keep this draft across tabs')

    await toggle().trigger('click')
    await router.push(`/image-studio?tab=${initialTab}`)
    await flushPromises()
    expect(wrapper.getComponent({ name: 'AppLayout' }).props('fullscreen')).toBe(false)
    expect(toggle().attributes('aria-pressed')).toBe('false')

    await toggle().trigger('click')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    await wrapper.get(`[data-studio-tab="${otherTab}"]`).trigger('click')
    await flushPromises()
    expect(wrapper.getComponent({ name: 'AppLayout' }).props('fullscreen')).toBe(false)
    expect(toggle().attributes('aria-pressed')).toBe('false')
  })

  it('distinguishes requested dimensions from the decoded result', async () => {
    fixture.state.history[0].snapshot.size = '1024x1024'
    const wrapper = render()
    const card = wrapper.get('.result-card')
    expect(card.text()).toContain('imageStudio.requestedSize: 1024x1024')
    expect(card.text()).not.toContain('imageStudio.outputSize')
    card.getComponent({ name: 'BlobImage' }).vm.$emit('load', { naturalWidth: 1920, naturalHeight: 1920 })
    await nextTick()
    expect(card.text()).toContain('imageStudio.outputSize: 1920×1920')
    expect(fixture.state.history[0].snapshot.size).toBe('1024x1024')
  })

  it.each([
    { sizes: ['1024x1024', '576x1024'], tiers: ['1K'] },
    { sizes: ['2304x4096'], tiers: ['4K'] },
    { sizes: ['2K', '1K'], tiers: ['1K', '2K'] },
    { sizes: ['auto', '1024x1536', '720x1280'], tiers: ['2K'] },
    { sizes: ['auto'], tiers: [] },
    { sizes: ['1024x1024'], custom: true, tiers: ['1K', '2K', '4K'] },
  ])('quotes only selectable billing tiers for $sizes (custom: $custom)', ({ sizes, custom, tiers }) => {
    fixture.state.selectedModel = { sizes, supports_custom_size: custom, qualities: [], pricing: { mode: 'image', image_price_1k: 0, image_price_2k: null, image_price_4k: 0.75 } }
    const text = render().get('.composer-settings').text()
    expect(text.match(/[124]K(?=:)/g) || []).toEqual(tiers)
    if (tiers.includes('1K')) expect(text).toContain('1K: $0 imageStudio.perImage')
    if (tiers.includes('2K')) expect(text).toContain('2K: imageStudio.priceUnavailable')
  })

  it.each([
    { copy: en.imageStudio, request: /request/i, multi: /multiple images/i },
    { copy: zh.imageStudio, request: /请求|次/, multi: /多张/ },
  ])('distinguishes independent requests from multiple output images', ({ copy, request, multi }) => {
    for (const label of [copy.count, copy.batchCount, copy.confirmContinueMessage, copy.queueHint, copy.generateSeries]) expect(label).toMatch(request)
    expect(copy.queueHint).toMatch(multi)
    expect(copy.workflowUsesSettings).toMatch(request)
  })

  it.each(['image', 'per_request'])('shows the correct pricing unit for %s', mode => {
    fixture.state.selectedModel = { id: 'mj', model: 'Midjourney V7', sizes: ['1024x1024'], qualities: [], max_images: 1, max_references: 3, protocol: 'images', pricing: { mode, image_price_1k: 0.75, image_price_2k: 0.75, image_price_4k: 0.75 } }
    const wrapper = render()
    expect(wrapper.text()).toContain(mode === 'per_request' ? 'imageStudio.perRequest' : 'imageStudio.perImage')
    expect(wrapper.text()).not.toContain(mode === 'per_request' ? 'imageStudio.perImage' : 'imageStudio.perRequest')
  })

  it('toggles workspace fullscreen without losing the draft and lets dialogs handle Escape first', async () => {
    const wrapper = render()
    const prompt = wrapper.get('#studio-prompt')
    await prompt.setValue('Keep this draft')
    expect(wrapper.get('[aria-label="imageStudio.enterFullscreen"]').text()).toBe('imageStudio.enterFullscreen')
    await wrapper.get('[aria-label="imageStudio.enterFullscreen"]').trigger('click')
    expect(wrapper.get('[aria-label="imageStudio.exitFullscreen"]').text()).toBe('imageStudio.exitFullscreen')
    expect(wrapper.get('[aria-label="imageStudio.exitFullscreen"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('#studio-prompt').element).toBe(prompt.element)
    expect((prompt.element as HTMLTextAreaElement).value).toBe('Keep this draft')
    await wrapper.findAll('button').find(button => button.text() === 'imageStudio.workflows')!.trigger('click')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(wrapper.find('[aria-label="imageStudio.exitFullscreen"]').exists()).toBe(true)
    wrapper.getComponent({ name: 'WorkflowLibrary' }).vm.$emit('close')
    await nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(wrapper.get('[aria-label="imageStudio.enterFullscreen"]').attributes('aria-pressed')).toBe('false')
    await wrapper.get('[aria-label="imageStudio.enterFullscreen"]').trigger('click')
    await wrapper.get('[aria-label="imageStudio.exitFullscreen"]').trigger('click')
    expect(wrapper.find('[aria-label="imageStudio.enterFullscreen"]').exists()).toBe(true)
  })

  it('requires confirmation for another generation from either entry and submits once', async () => {
    fixture.state.activeCount = 1
    fixture.state.canGenerate = true
    const wrapper = render()
    await wrapper.get('form').trigger('submit')
    expect(fixture.state.submit).not.toHaveBeenCalled()
    expect(wrapper.getComponent(ConfirmDialog).props('show')).toBe(true)
    wrapper.getComponent(ConfirmDialog).vm.$emit('cancel')
    await nextTick()
    expect(fixture.state.submit).not.toHaveBeenCalled()
    observeSubmit(false)
    await nextTick()
    await wrapper.get('[data-generate]').trigger('click')
    wrapper.getComponent(ConfirmDialog).vm.$emit('confirm')
    wrapper.getComponent(ConfirmDialog).vm.$emit('confirm')
    await flushPromises()
    expect(fixture.state.submit).toHaveBeenCalledTimes(1)
  })

  it('makes favorites readable and dismisses completion feedback after five seconds', async () => {
    vi.useFakeTimers()
    fixture.state = reactive(fixture.state)
    fixture.state.history[0].favorite = true
    const wrapper = render()
    const favorite = wrapper.get('[aria-label="imageStudio.unfavorite"]')
    expect(favorite.text()).toContain('imageStudio.favorited')
    expect(favorite.find('icon-stub').attributes('name')).toBe('check')
    fixture.state.completedBatch = { id: 'new-batch', success: 2, failed: 0, cancelled: 0, unsaved: 0 }
    await nextTick()
    expect(wrapper.find('[data-studio-notice]').text()).toContain('imageStudio.batchCompleted')
    await vi.advanceTimersByTimeAsync(5000)
    expect(wrapper.find('[data-studio-notice]').exists()).toBe(false)
    wrapper.unmount()
    vi.useRealTimers()
  })

  it('offers a dock when the original submit is clipped, with the same validation and one submission', async () => {
    fixture.state = reactive(fixture.state)
    const wrapper = render()
    observeSubmit(false)
    await nextTick()
    const dock = wrapper.get('[data-generation-dock]')
    expect(dock.isVisible()).toBe(true)
    expect(dock.get('[data-generate]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('.composer-submit button[type="submit"]').isVisible()).toBe(false)
    fixture.state.canGenerate = true
    await nextTick()
    await dock.get('[data-generate]').trigger('click')
    expect(fixture.state.submit).toHaveBeenCalledTimes(1)
    observeSubmit(true)
    await nextTick()
    expect(wrapper.find('[data-generation-dock]').exists()).toBe(false)
    expect(wrapper.get('.composer-submit button[type="submit"]').isVisible()).toBe(true)
    wrapper.unmount()
  })

  it('keeps the action above the visual viewport when a keyboard covers the original button', async () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 })
    vi.stubGlobal('visualViewport', viewport)
    const wrapper = render()
    const anchor = wrapper.get('.composer-submit > div').element
    vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue({ bottom: 500 } as DOMRect)
    observeSubmit(true)
    await nextTick()
    expect(wrapper.find('[data-generation-dock]').exists()).toBe(false)
    viewport.height = 300
    viewport.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(wrapper.get('[data-generation-dock]').attributes('style')).toContain(`bottom: ${window.innerHeight - 300}px`)
    viewport.height = window.innerHeight
    viewport.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(wrapper.find('[data-generation-dock]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('hides the dock while a dialog is open and rejects invalid custom dimensions', async () => {
    fixture.state.canGenerate = true
    fixture.state.size = '17x17'
    fixture.state.selectedModel = { sizes: ['1024x1024'], qualities: ['auto'], supports_custom_size: true, pricing: { mode: 'token' } }
    const wrapper = render()
    observeSubmit(false)
    await nextTick()
    expect(wrapper.get('[data-generation-dock] [data-generate]').attributes('disabled')).toBeDefined()
    await wrapper.findAll('button').find(button => button.text() === 'imageStudio.workflows')!.trigger('click')
    expect(wrapper.find('[data-generation-dock]').exists()).toBe(false)
    expect(fixture.state.submit).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('reveals newly completed local work once without animating loaded history', async () => {
    fixture.state = reactive(fixture.state)
    const wrapper = render()
    expect(wrapper.find('[data-new-result="true"]').exists()).toBe(false)
    const task = { id: 'new', status: 'running', createdAt: Date.now(), snapshot: { prompt: 'New image', model: 'image-model', size: 'auto', quality: 'auto' } }
    fixture.state.tasks = [task]
    await nextTick()
    expect(wrapper.find('generation-pending-stub').attributes('status')).toBe('running')
    fixture.state.history = [{ ...fixture.state.history[0], id: 'new' }, ...fixture.state.history]
    fixture.state.tasks = []
    await nextTick()
    const result = wrapper.get('[data-new-result="true"]')
    await result.trigger('animationend')
    expect(wrapper.find('[data-new-result="true"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('pastes a single photo once even when the clipboard offers several formats', async () => {
    const wrapper = render()
    const image = new Blob(['png'], { type: 'image/png' })
    const getType = vi.fn(async () => image)
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      read: async () => [{ types: ['image/heic', 'image/png'], getType }]
    } })
    try {
      await wrapper.findAll('button').filter(b => b.text() === 'imageStudio.paste').at(-1)!.trigger('click')
      await flushPromises()
      expect(fixture.state.addReferences).toHaveBeenCalledWith([image])
      expect(getType).toHaveBeenCalledTimes(1)
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original)
      else Reflect.deleteProperty(navigator, 'clipboard')
      wrapper.unmount()
    }
  })

  it('pastes clipboard image files directly without reading clipboard permissions', async () => {
    const wrapper = render()
    const image = new File(['image'], 'paste.png', { type: 'image/png' })
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => image }], files: [image] } })
    document.dispatchEvent(event)
    await flushPromises()
    expect(event.defaultPrevented).toBe(true)
    expect(fixture.state.addReferences).toHaveBeenCalledTimes(1)
    expect(fixture.state.addReferences).toHaveBeenCalledWith([image])
    wrapper.unmount()
    document.dispatchEvent(event)
    expect(fixture.state.addReferences).toHaveBeenCalledTimes(1)
  })

  it('preserves plain text paste and ignores image paste in open dialogs', async () => {
    const wrapper = render()
    const text = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(text, 'clipboardData', { value: { items: [], files: [] } })
    document.dispatchEvent(text)
    expect(text.defaultPrevented).toBe(false)
    await wrapper.findAll('button').find(button => button.text() === 'imageStudio.workflows')!.trigger('click')
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { files: [new File(['image'], 'paste.png', { type: 'image/png' })] } })
    document.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    expect(fixture.state.addReferences).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('accepts phone images with missing MIME through both upload selectors and drop', async () => {
    const wrapper = render()
    const selectors = wrapper.findAll('input[type="file"]').filter(input => input.attributes('accept')?.includes('image/'))
    expect(selectors).toHaveLength(2)
    expect(selectors.every(input => input.attributes('accept')?.includes('.heic'))).toBe(true)
    const image = new File(['heic'], 'IMG_0001.HEIC')
    await wrapper.get('[data-reference-dropzone]').trigger('drop', { dataTransfer: { types: ['Files'], files: [image] } })
    expect(fixture.state.addReferences).toHaveBeenCalledWith([image])
  })
  it('highlights file drag within the reference zone and adds dropped images once', async () => {
    const wrapper = render()
    const image = new File(['image'], 'drop.png', { type: 'image/png' })
    const zone = wrapper.get('[data-reference-dropzone]')
    const dataTransfer = { types: ['Files'], files: [image], dropEffect: 'none' }
    await zone.trigger('dragenter', { dataTransfer })
    expect(zone.attributes('data-drag-active')).toBe('true')
    await zone.trigger('dragenter', { dataTransfer })
    await zone.trigger('dragleave', { dataTransfer })
    expect(zone.attributes('data-drag-active')).toBe('true')
    await zone.trigger('drop', { dataTransfer })
    expect(zone.attributes('data-drag-active')).toBe('false')
    expect(fixture.state.addReferences).toHaveBeenCalledTimes(1)
    expect(fixture.state.addReferences).toHaveBeenCalledWith([image])
    wrapper.unmount()
  })

  it('previews an uploaded asset without adding it as a reference or generating', async () => {
    fixture.state.assets = [{ id: 'asset', name: 'Uploaded landscape', image: new Blob(['asset'], { type: 'image/png' }) }]
    const wrapper = render()
    await wrapper.findAll('button').find(button => button.text() === 'imageStudio.assets')!.trigger('click')
    const previewButton = wrapper.find('[data-preview-asset]')
    expect(previewButton.exists()).toBe(true)
    await previewButton.trigger('click')
    expect(wrapper.find('[data-image-preview]').exists()).toBe(true)
    expect(fixture.state.addReferences).not.toHaveBeenCalled()
    expect(fixture.state.submit).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('allows inspecting the references saved with a generated result', async () => {
    fixture.state.history[0].references = [new Blob(['reference'], { type: 'image/png' })]
    const wrapper = render()
    const reference = wrapper.find('.result-card [data-preview-reference]')
    expect(reference.exists()).toBe(true)
    await reference.trigger('click')
    expect(wrapper.find('[data-image-preview]').exists()).toBe(true)
    expect(fixture.state.submit).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('closes image previews when the account changes', async () => {
    const wrapper = render()
    await wrapper.get('[aria-label="imageStudio.previewImage"]').trigger('click')
    expect(wrapper.find('input[type="range"]').exists()).toBe(true)
    fixture.auth.user.id = 2
    await nextTick()
    expect(wrapper.find('input[type="range"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows saved success only in history and loads its original snapshot', async () => {
    const wrapper = render()
    expect(wrapper.findAll('.result-card')).toHaveLength(1)
    await wrapper.findAll('button').find(button => button.text() === 'imageStudio.load')!.trigger('click')
    expect(fixture.state.loadHistory).toHaveBeenCalledWith(fixture.state.history[0])
    wrapper.unmount()
  })

  it('submits exactly one mask edit when the normal batch count is larger', async () => {
    fixture.state.count = 3
    fixture.state.selectedModel = { id: 'native', supports_mask: true, max_references: 3, pricing: { mode: 'token' } }
    const original = new Blob(['original'], { type: 'image/png' }), mask = new Blob(['mask'], { type: 'image/png' })
    const wrapper = render()
    await wrapper.findAll('button').find(button => button.text() === 'imageStudio.maskEdit')!.trigger('click')
    wrapper.getComponent(MaskEditor).vm.$emit('confirm', { original, mask, prompt: 'blue ceramic' })
    await flushPromises()
    expect(fixture.state.submit).toHaveBeenCalledWith(['imageStudio.nativeMaskPromptPrefixblue ceramic'], { modelID: 'native', references: [original], mask })
    expect(fixture.state.references).toEqual([])
    expect(fixture.state.prompt).toBe('')
    wrapper.unmount()
  })

  it('keeps guided edit inputs separate and confirms before submitting during an active task', async () => {
    fixture.state.selectedModel = { id: 'guided', supports_mask: false, max_references: 3, pricing: { mode: 'token' } }
    fixture.state.activeCount = 1
    const original = new Blob(['original'], { type: 'image/png' }), guide = new Blob(['guide'], { type: 'image/png' })
    const wrapper = render()
    await wrapper.findAll('button').find(button => button.text() === 'imageStudio.maskEdit')!.trigger('click')
    wrapper.getComponent(MaskEditor).vm.$emit('confirm', { original, guide, prompt: 'remove object' })
    await flushPromises()
    expect(fixture.state.submit).not.toHaveBeenCalled()
    wrapper.getComponent(ConfirmDialog).vm.$emit('confirm')
    wrapper.getComponent(ConfirmDialog).vm.$emit('confirm')
    await flushPromises()
    expect(fixture.state.submit).toHaveBeenCalledTimes(1)
    expect(fixture.state.submit).toHaveBeenCalledWith(['imageStudio.maskPromptPrefixremove object'], { modelID: 'guided', references: [original, guide] })
  })

  it('confirms before dismissing a failed task', async () => {
    fixture.state.tasks = [{ id: 'failed', status: 'failed', createdAt: Date.now(), snapshot: { prompt: 'Failed image', model: 'image-model', size: 'auto', quality: 'auto' } }]
    const wrapper = render()
    await wrapper.findAll('.result-card')[0].findAll('button').find(button => button.text() === 'imageStudio.delete')!.trigger('click')
    expect(fixture.state.dismissTasks).not.toHaveBeenCalled()
    wrapper.getComponent(ConfirmDialog).vm.$emit('confirm')
    await flushPromises()
    expect(fixture.state.dismissTasks).toHaveBeenCalledWith(['failed'])
    wrapper.unmount()
  })

  it('preserves existing categories when assigning a second category', async () => {
    const wrapper = render()
    await wrapper.findAll('button').find(button => button.text() === 'imageStudio.categorize' && button.attributes('disabled') === undefined)!.trigger('click')
    const categories = wrapper.findAll('[data-category-choice]')
    expect(categories).toHaveLength(2)
    expect((categories[0].element as HTMLInputElement).checked).toBe(true)
    await categories[1].setValue(true)
    await wrapper.findAll('button').find(button => button.text() === 'imageStudio.save')!.trigger('click')
    expect(fixture.state.categorize).toHaveBeenCalledWith(['one'], ['a', 'b'])
    wrapper.unmount()
  })

  function task(id: string, status = 'failed') {
    return { id, status, createdAt: 2, snapshot: { prompt: id, model: 'image-model', size: 'auto', quality: 'auto' } }
  }

  it('selects multiple failed records without successful images and confirms deletion once', async () => {
    fixture.state.history = []
    fixture.state.tasks = [task('failed-a'), task('failed-b'), task('keep')]
    fixture.state = reactive(fixture.state)
    fixture.state.dismissTasks.mockImplementation(async (ids: string[]) => {
      fixture.state.tasks = fixture.state.tasks.filter((item: { id: string }) => !ids.includes(item.id))
    })
    const wrapper = render()
    const choices = wrapper.findAll('.result-card input[type="checkbox"]')
    expect(choices).toHaveLength(3)
    await choices[0].setValue(true)
    await choices[1].setValue(true)
    const toolbar = wrapper.get('.results-toolbar')
    const button = (key: string) => toolbar.findAll('button').find(item => item.text() === `imageStudio.${key}`)!
    expect(button('download').attributes('disabled')).toBeDefined()
    expect(button('categorize').attributes('disabled')).toBeDefined()
    await button('delete').trigger('click')
    expect(fixture.state.dismissTasks).not.toHaveBeenCalled()
    wrapper.getComponent(ConfirmDialog).vm.$emit('cancel')
    await nextTick()
    expect(fixture.state.dismissTasks).not.toHaveBeenCalled()
    await button('delete').trigger('click')
    wrapper.getComponent(ConfirmDialog).vm.$emit('confirm')
    wrapper.getComponent(ConfirmDialog).vm.$emit('confirm')
    await flushPromises()
    expect(fixture.state.dismissTasks.mock.calls).toEqual([[['failed-a', 'failed-b']]])
    expect(fixture.state.deleteHistory).not.toHaveBeenCalled()
    expect(wrapper.findAll('.result-card')).toHaveLength(1)
    expect(button('delete').attributes('disabled')).toBeDefined()
  })

  it('selects all deletable results including collapsed batches but keeps active and unsaved work', async () => {
    fixture.state.tasks = ['failed', 'cancelled', 'interrupted', 'queued', 'running', 'success'].map(status => task(status, status))
    fixture.state.tasks[0].batch = { id: 'batch', index: 0, total: 2 }
    fixture.state.tasks[1].batch = { id: 'batch', index: 1, total: 2 }
    const wrapper = render()
    const all = wrapper.get('[aria-label="imageStudio.selectAll"]')
    await all.setValue(true)
    expect((all.element as HTMLInputElement).checked).toBe(true)
    await all.setValue(false)
    expect(wrapper.findAll('.result-card input:checked')).toHaveLength(0)
    await all.setValue(true)
    await wrapper.findAll('[data-result-batch] button').find(item => item.text().includes('imageStudio.expandBatch'))!.trigger('click')
    expect(wrapper.findAll('.result-card input:checked')).toHaveLength(4)
    await wrapper.get('.results-toolbar').findAll('button').find(item => item.text() === 'imageStudio.delete')!.trigger('click')
    wrapper.getComponent(ConfirmDialog).vm.$emit('confirm')
    await flushPromises()
    expect(fixture.state.deleteHistory).toHaveBeenCalledWith(['one'])
    expect(fixture.state.dismissTasks.mock.calls).toEqual([[['failed', 'cancelled', 'interrupted']]])
    expect(fixture.state.cancel).not.toHaveBeenCalled()
  })

  it('clears hidden selections and selects only matching failed records', async () => {
    fixture.state.tasks = [task('match-failure'), task('hidden-failure')]
    const wrapper = render()
    await wrapper.get('[aria-label="imageStudio.selectAll"]').setValue(true)
    await wrapper.get('[aria-label="imageStudio.searchHistory"]').setValue('match')
    expect(wrapper.findAll('.result-card')).toHaveLength(1)
    await wrapper.get('.results-toolbar').findAll('button').find(item => item.text() === 'imageStudio.delete')!.trigger('click')
    wrapper.getComponent(ConfirmDialog).vm.$emit('confirm')
    await flushPromises()
    expect(fixture.state.dismissTasks.mock.calls).toEqual([[['match-failure']]])
    expect(fixture.state.deleteHistory).not.toHaveBeenCalled()
  })

  it('excludes failed tasks from favorites and named categories', async () => {
    fixture.state.tasks = [task('failed')]
    fixture.state.history[0].favorite = true
    const wrapper = render()
    const favorites = wrapper.get('.results-toolbar').findAll('label').find(item => item.text() === 'imageStudio.favoritesOnly')!.get('input')
    await favorites.setValue(true)
    expect(wrapper.findAll('.result-card')).toHaveLength(1)
    expect(wrapper.find('[aria-label="imageStudio.selectTask"]').exists()).toBe(false)
    await favorites.setValue(false)
    await wrapper.findAll('button').find(item => item.text() === 'imageStudio.byCategory')!.trigger('click')
    await wrapper.findAll('button').find(item => item.text().startsWith('Design'))!.trigger('click')
    expect(wrapper.find('[aria-label="imageStudio.selectTask"]').exists()).toBe(false)
    expect(wrapper.findAll('.result-card')).toHaveLength(1)
  })

  it('categorizes only saved images in a mixed selection', async () => {
    fixture.state.tasks = [task('failed')]
    const wrapper = render()
    await wrapper.get('[aria-label="imageStudio.selectAll"]').setValue(true)
    await wrapper.get('.results-toolbar').findAll('button').find(item => item.text() === 'imageStudio.categorize')!.trigger('click')
    await wrapper.findAll('button').find(item => item.text() === 'imageStudio.save')!.trigger('click')
    expect(fixture.state.categorize).toHaveBeenCalledWith(['one'], ['a'])
  })

  it('does not delete tasks for a different account after deleting selected history', async () => {
    fixture.state.tasks = [task('first'), task('second')]
    fixture.state.deleteHistory.mockImplementationOnce(async () => { fixture.auth.user.id = 2 })
    const wrapper = render()
    await wrapper.get('[aria-label="imageStudio.selectAll"]').setValue(true)
    await wrapper.get('.results-toolbar').findAll('button').find(item => item.text() === 'imageStudio.delete')!.trigger('click')
    wrapper.getComponent(ConfirmDialog).vm.$emit('confirm')
    await flushPromises()
    expect(fixture.state.deleteHistory).toHaveBeenCalledWith(['one'])
    expect(fixture.state.dismissTasks).not.toHaveBeenCalled()
  })
})
