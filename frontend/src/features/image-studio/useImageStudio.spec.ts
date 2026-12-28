import { defineComponent, h, nextTick, reactive } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useImageStudio } from './useImageStudio'

const mocks = vi.hoisted(() => ({ prepare: vi.fn(), generate: vi.fn(), catalog: vi.fn(), activeOwners: vi.fn(), releaseOwner: vi.fn(), db: {} as Record<string, ReturnType<typeof vi.fn>>, user: { user: { id: 7 } } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mocks.user }))
vi.mock('./api', () => ({ imageStudioAPI: { catalog: mocks.catalog }, generateImages: mocks.generate, imageToDataURL: async () => 'data:image/png;base64,YQ==' }))
vi.mock('./imageImport', () => ({ prepareImageImport: mocks.prepare }))
vi.mock('./taskOwner', () => ({ createTaskOwner: () => ({ id: 'current-owner', ready: Promise.resolve(), release: mocks.releaseOwner, activeOwners: mocks.activeOwners }) }))
vi.mock('./storage', () => ({ createImageStudioDB: () => mocks.db }))
let studio: ReturnType<typeof useImageStudio>
let wrapper: ReturnType<typeof mount>
const model = { id: '7:gpt-image-2', group_id: 7, group_name: 'Images', model: 'gpt-image-2', label: 'GPT Image', protocol: 'images', sizes: ['1024x1024'], qualities: ['auto'], max_images: 10, max_references: 4, supports_mask: false, pricing: { currency: 'USD', mode: 'image', rate_multiplier: 1, image_price_1k: 0.03, image_price_2k: null, image_price_4k: null } }
async function setup() {
  wrapper = mount(defineComponent({ setup() { studio = useImageStudio(); return () => null } }))
  await flushPromises()
}
async function setupNavigation() {
  const view = defineComponent({ setup() { studio = useImageStudio(); return () => h('div', String(studio.activeCount.value)) } })
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/image-studio', component: view },
    { path: '/other', component: { render: () => h('div', 'Other menu') } }
  ] })
  await router.push('/image-studio')
  wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } })
  await flushPromises()
  return router
}
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.setItem('auth_user', JSON.stringify({ id: 7 }))
  localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ user_id: 7 }))}.fixture`)
  mocks.prepare.mockImplementation(async (image: Blob) => image)
  mocks.activeOwners.mockResolvedValue(new Set(['current-owner']))
  mocks.user = reactive({ user: { id: 7 } })
  mocks.catalog.mockResolvedValue({ enabled: true, models: [model] })
  for (const name of ['listHistory','listAssets','listCategories','listTasks','listPrompts']) mocks.db[name] = vi.fn().mockResolvedValue([])
  mocks.db.getDraft = vi.fn().mockResolvedValue(null)
  for (const name of ['saveAsset','saveHistory','saveTask','deleteTask','saveDraft','close']) mocks.db[name] = vi.fn().mockResolvedValue(undefined)
  mocks.generate.mockResolvedValue({ images: [new Blob(['png'], { type: 'image/png' })] })
})
afterEach(() => { wrapper?.unmount(); vi.useRealTimers(); localStorage.clear() })

describe('image studio task lifecycle', () => {
  it('does not refresh the authenticated catalog after logging out away from the studio', async () => {
    const router = await setupNavigation()
    await router.push('/other')
    Reflect.set(mocks.user, 'user', null)
    await flushPromises()
    mocks.catalog.mockClear()
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    await studio.refresh()
    await flushPromises()
    expect(mocks.catalog).not.toHaveBeenCalled()
  })

  it.each([false, true])('resets account-specific parameters before restoring the new account draft (%s)', async hasDraft => {
    mocks.catalog.mockResolvedValue({ enabled: true, models: [{ ...model, sizes: ['1024x1024', '1536x1024'], qualities: ['auto', 'high'] }] })
    const router = await setupNavigation()
    studio.count.value = 4
    studio.size.value = '1536x1024'
    studio.quality.value = 'high'
    studio.aspectRatio.value = '16:9'
    studio.layout.value = 'bottom'
    await router.push('/other')
    mocks.db.getDraft.mockResolvedValue(hasDraft ? { snapshot: { modelID: model.id, groupID: 7, model: model.model, prompt: 'B draft', size: '1536x1024', quality: 'high', count: 2, aspectRatio: '4:3' }, references: [], layout: 'bottom' } : null)
    localStorage.setItem('auth_user', JSON.stringify({ id: 8 }))
    localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ user_id: 8 }))}.fixture`)
    mocks.user.user.id = 8
    await flushPromises()
    await router.push('/image-studio')
    await flushPromises()
    expect(studio.count.value).toBe(hasDraft ? 2 : 1)
    expect(studio.size.value).toBe(hasDraft ? '1536x1024' : '1024x1024')
    expect(studio.quality.value).toBe(hasDraft ? 'high' : 'auto')
    expect(studio.aspectRatio.value).toBe(hasDraft ? '4:3' : '1:1')
    expect(studio.layout.value).toBe(hasDraft ? 'bottom' : 'side')
  })

  it('stops the background queue when another tab replaces the stored login', async () => {
    const finishes: ((result: { images: Blob[] }) => void)[] = []
    mocks.generate.mockImplementation(() => new Promise(resolve => finishes.push(resolve)))
    const router = await setupNavigation()
    studio.prompt.value = 'A private prompt'
    studio.count.value = 4
    await studio.submit()
    await flushPromises()
    await router.push('/other')
    const signals = mocks.generate.mock.calls.map(([, signal]) => signal as AbortSignal)
    localStorage.setItem('auth_user', JSON.stringify({ id: 8 }))
    localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ user_id: 8 }))}.fixture`)
    window.dispatchEvent(new StorageEvent('storage', { key: 'auth_user' }))
    expect(signals.every(signal => signal.aborted)).toBe(true)
    expect(studio.prompt.value).toBe('')
    finishes.forEach(finish => finish({ images: [new Blob(['private'])] }))
    await flushPromises()
    expect(mocks.generate).toHaveBeenCalledTimes(3)
    expect(mocks.db.saveHistory).not.toHaveBeenCalled()
  })

  it('isolates sessions and disposal between separate Vue applications', async () => {
    mocks.generate.mockImplementation(() => new Promise(() => {}))
    await setup()
    const first = studio
    first.prompt.value = 'First app'
    await first.submit()
    await flushPromises()
    const signal = mocks.generate.mock.calls[0][1] as AbortSignal
    let second!: ReturnType<typeof useImageStudio>
    const otherApp = mount(defineComponent({ setup() { second = useImageStudio(); return () => null } }))
    try {
      await flushPromises()
      expect(second === first).toBe(false)
      expect(second.prompt.value).toBe('')
      expect(second.activeCount.value).toBe(0)
    } finally { otherApp.unmount() }
    expect(signal.aborted).toBe(false)
    expect(first.prompt.value).toBe('First app')
    expect(first.activeCount.value).toBe(1)
  })

  it('keeps the same request, owner and draft across repeated route changes', async () => {
    mocks.generate.mockImplementation(() => new Promise(() => {}))
    const router = await setupNavigation()
    const original = studio
    studio.prompt.value = 'Keep working'
    await studio.submit()
    await flushPromises()
    const task = studio.tasks.value[0]
    const signal = mocks.generate.mock.calls[0][1] as AbortSignal
    for (let i = 0; i < 2; i++) {
      await router.push('/other')
      await flushPromises()
      expect(signal.aborted).toBe(false)
      expect(mocks.releaseOwner).not.toHaveBeenCalled()
      expect(mocks.db.close).not.toHaveBeenCalled()
      await router.push('/image-studio')
      await flushPromises()
      expect(studio === original).toBe(true)
      expect(studio.tasks.value[0]).toBe(task)
      expect(studio.prompt.value).toBe('Keep working')
    }
    expect(mocks.generate).toHaveBeenCalledTimes(1)
    expect(mocks.catalog).toHaveBeenCalledTimes(1)
  })

  it('drains queued requests and saves results while the route is absent', async () => {
    const resolvers: ((result: { images: Blob[] }) => void)[] = []
    mocks.generate.mockImplementation(() => new Promise(resolve => resolvers.push(resolve)))
    const saved: unknown[] = []
    mocks.db.saveHistory.mockImplementation(async row => { saved.push(row) })
    mocks.db.listHistory.mockImplementation(async () => [...saved])
    const router = await setupNavigation()
    studio.prompt.value = 'Background batch'
    studio.count.value = 4
    await studio.submit()
    await flushPromises()
    expect(mocks.generate).toHaveBeenCalledTimes(3)
    await router.push('/other')
    const result = { images: [new Blob(['png'], { type: 'image/png' })] }
    resolvers[0](result)
    await flushPromises()
    expect(mocks.generate).toHaveBeenCalledTimes(4)
    for (const finish of resolvers.slice(1)) finish(result)
    await flushPromises()
    expect(saved).toHaveLength(4)
    await router.push('/image-studio')
    await flushPromises()
    expect(studio.history.value).toHaveLength(4)
    expect(studio.activeCount.value).toBe(0)
    expect(studio.completedBatch.value).toMatchObject({ success: 4, unsaved: 0 })
    expect(mocks.generate).toHaveBeenCalledTimes(4)
  })

  it('retains an unsaved result for explicit saving after navigating back', async () => {
    let finish!: (result: { images: Blob[] }) => void
    mocks.generate.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    mocks.db.saveHistory.mockRejectedValueOnce(new Error('quota'))
    const router = await setupNavigation()
    studio.prompt.value = 'Unsaved result'
    await studio.submit()
    await flushPromises()
    await router.push('/other')
    const image = new Blob(['png'], { type: 'image/png' })
    finish({ images: [image] })
    await flushPromises()
    await router.push('/image-studio')
    await flushPromises()
    const task = studio.tasks.value[0]
    expect(task).toMatchObject({ status: 'success', saved: false, images: [image] })
    expect(studio.storageError.value).toBeTruthy()
    await studio.saveUnsaved(task)
    expect(mocks.db.saveHistory).toHaveBeenCalledTimes(2)
    expect(mocks.generate).toHaveBeenCalledTimes(1)
  })

  it.each([null, { id: 8 }])('clears old work immediately on account change away from the studio (%j)', async user => {
    let finish!: (result: { images: Blob[] }) => void
    mocks.generate.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const router = await setupNavigation()
    studio.prompt.value = 'Private prompt'
    studio.count.value = 4
    await studio.submit()
    await flushPromises()
    const signals = mocks.generate.mock.calls.map(([, signal]) => signal as AbortSignal)
    await router.push('/other')
    Reflect.set(mocks.user, 'user', user)
    expect(signals.every(signal => signal.aborted)).toBe(true)
    expect(studio.tasks.value).toEqual([])
    expect(studio.prompt.value).toBe('')
    finish({ images: [new Blob(['old account'])] })
    await flushPromises()
    await router.push('/image-studio')
    await flushPromises()
    expect(mocks.db.saveHistory).not.toHaveBeenCalled()
    expect(mocks.generate).toHaveBeenCalledTimes(3)
    expect(studio.tasks.value).toEqual([])
  })

  it('cancels the original running request after navigating back', async () => {
    mocks.generate.mockImplementation((_, signal: AbortSignal) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
    }))
    const router = await setupNavigation()
    studio.prompt.value = 'Cancel after return'
    await studio.submit()
    await flushPromises()
    const id = studio.tasks.value[0].id
    const signal = mocks.generate.mock.calls[0][1] as AbortSignal
    await router.push('/other')
    await router.push('/image-studio')
    await flushPromises()
    expect(signal.aborted).toBe(false)
    studio.cancel(id)
    await flushPromises()
    expect(signal.aborted).toBe(true)
    expect(studio.tasks.value[0]).toMatchObject({ id, status: 'cancelled' })
    expect(mocks.generate).toHaveBeenCalledTimes(1)
  })

  it('finishes initialization only once if navigation happens while the catalog is loading', async () => {
    let finish!: (catalog: unknown) => void
    mocks.catalog.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const router = await setupNavigation()
    const original = studio
    await router.push('/other')
    await router.push('/image-studio')
    await flushPromises()
    expect(studio === original).toBe(true)
    expect(mocks.catalog).toHaveBeenCalledTimes(1)
    finish({ enabled: true, models: [model] })
    await flushPromises()
    expect(studio.loading.value).toBe(false)
    expect(studio.selectedModel.value?.id).toBe(model.id)
  })

  it('keeps draft autosave and unload protection alive away from the route, then disposes with the app', async () => {
    mocks.generate.mockImplementation(() => new Promise(() => {}))
    const router = await setupNavigation()
    vi.useFakeTimers()
    studio.prompt.value = 'Saved after leaving'
    await studio.submit()
    await flushPromises()
    const signal = mocks.generate.mock.calls[0][1] as AbortSignal
    await router.push('/other')
    await vi.advanceTimersByTimeAsync(400)
    expect(mocks.db.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ snapshot: expect.objectContaining({ prompt: 'Saved after leaving' }) }))
    const beforeUnload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnload)
    expect(beforeUnload.defaultPrevented).toBe(true)
    expect(signal.aborted).toBe(false)
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
    expect(mocks.releaseOwner).toHaveBeenCalledTimes(1)
    expect(mocks.db.close).toHaveBeenCalledTimes(1)
    const catalogCalls = mocks.catalog.mock.calls.length
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    const afterUnload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(afterUnload)
    await flushPromises()
    expect(afterUnload.defaultPrevented).toBe(false)
    expect(mocks.catalog).toHaveBeenCalledTimes(catalogCalls)
  })

  it('validates trimmed prompts by Unicode code point before any task is queued', async () => {
    await setup()
    const limit = '🎨中'.repeat(8000)
    studio.prompt.value = limit + '中'
    expect(studio.canGenerate.value).toBe(false)
    await studio.submit(['valid', studio.prompt.value])
    expect(studio.tasks.value).toHaveLength(0)
    expect(mocks.generate).not.toHaveBeenCalled()
    studio.prompt.value = ` ${limit} `
    expect(studio.canGenerate.value).toBe(true)
    await studio.submit()
    await flushPromises()
    expect(mocks.generate.mock.calls[0]?.[0].prompt === limit).toBe(true)
  })

  it('submits one n=1 request per generation and counts every returned image', async () => {
    await setup()
    mocks.generate.mockResolvedValue({ images: [new Blob(['one']), new Blob(['two'])] })
    studio.count.value = 2
    studio.prompt.value = 'variations'
    await studio.submit()
    await flushPromises()
    expect(mocks.generate.mock.calls.map(([request]) => request.n)).toEqual([1, 1])
    expect(studio.completedBatch.value?.success).toBe(4)
  })

  it('normalizes imported references and assets before storing them', async () => {
    await setup()
    const source = new Blob(['heic'], { type: 'image/heic' })
    const normalized = new Blob(['jpeg'], { type: 'image/jpeg' })
    mocks.prepare.mockResolvedValue(normalized)
    await studio.addReferences([source])
    expect(studio.references.value[0]).toBe(normalized)
    await studio.saveAsset(source, 'phone.heic')
    expect(mocks.db.saveAsset.mock.calls[0][0].image).toBe(normalized)
  })
  it('keeps valid references and assets and reports failures even when the last file succeeds', async () => {
    await setup()
    const files = [new File(['bad'], 'bad.jpg'), new File(['heic'], 'photo.HEIC')]
    const png = new Blob(['png'], { type: 'image/png' })
    const reason = 'imageStudio.errors.importDecode'
    mocks.prepare.mockRejectedValueOnce(new Error(reason)).mockResolvedValueOnce(png)
    await studio.addReferences(files)
    expect(studio.references.value).toEqual([png])
    expect(studio.importReport.value).toEqual({ success: 1, failed: 1, reason })
    mocks.prepare.mockRejectedValueOnce(new Error(reason)).mockResolvedValueOnce(png)
    await studio.uploadAssets(files)
    expect(mocks.db.saveAsset).toHaveBeenCalledWith(expect.objectContaining({ image: png, name: 'photo.png' }))
    expect(studio.importReport.value).toEqual({ success: 1, failed: 1, reason })
    expect(studio.error.value).toBe(reason)
    expect(studio.storageError.value).toBe('')
  })
  it('shows import progress and blocks generation until conversion completes', async () => {
    await setup()
    studio.prompt.value = 'portrait'
    let finish!: (image: Blob) => void
    mocks.prepare.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const pending = studio.addReferences([new Blob(['heic'])])
    expect(studio.importing.value).toBe(true)
    expect(studio.canGenerate.value).toBe(false)
    await studio.submit()
    expect(mocks.generate).not.toHaveBeenCalled()
    finish(new Blob(['jpeg'], { type: 'image/jpeg' }))
    await pending
    expect(studio.importing.value).toBe(false)
    expect(studio.canGenerate.value).toBe(true)
  })
  it('does not import converted references into a new draft', async () => {
    await setup()
    let finish!: (image: Blob) => void
    mocks.prepare.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const pending = studio.addReferences([new Blob(['heic'])])
    studio.newDraft()
    finish(new Blob(['jpeg'], { type: 'image/jpeg' }))
    await pending
    expect(studio.references.value).toEqual([])
  })
  it('does not save a converted asset into a different account', async () => {
    await setup()
    let finish!: (image: Blob) => void
    mocks.prepare.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const pending = studio.saveAsset(new Blob(['heic']))
    mocks.user.user.id = 8
    await flushPromises()
    finish(new Blob(['jpeg'], { type: 'image/jpeg' }))
    await pending
    expect(mocks.db.saveAsset).not.toHaveBeenCalled()
    expect(studio.importing.value).toBe(false)
  })
  it('leaves references intact and reports an import error when any file cannot be decoded', async () => {
    await setup()
    mocks.prepare.mockRejectedValueOnce(new Error('imageStudio.errors.importDecode'))
    await studio.addReferences([new Blob(['broken'])])
    expect(studio.references.value).toEqual([])
    expect(studio.error.value).toBe('imageStudio.errors.importDecode')
    expect(studio.importing.value).toBe(false)
  })
  it('sends and persists an edit mask with the original image, retries it, and isolates ordinary generation', async () => {
    mocks.catalog.mockResolvedValue({ enabled: true, models: [{ ...model, supports_mask: true }] })
    await setup()
    const original = new Blob(['original'], { type: 'image/png' })
    const mask = new Blob(['mask'], { type: 'image/png' })
    studio.references.value = [new Blob(['unrelated'], { type: 'image/png' })]
    await studio.submit(['Edit only here'], { modelID: model.id, references: [original], mask })
    await flushPromises()
    expect(mocks.generate).toHaveBeenLastCalledWith(expect.objectContaining({ mask: expect.any(String), references: [expect.any(String)] }), expect.any(AbortSignal), 7)
    const saved = mocks.db.saveHistory.mock.calls[0][0]
    expect(saved.snapshot.mask).toBe(mask)
    expect(saved.references).toEqual([original])
    await studio.retry(saved)
    await flushPromises()
    expect(mocks.generate.mock.calls[1][0].mask).toEqual(expect.any(String))
    studio.prompt.value = 'ordinary'
    await studio.submit()
    await flushPromises()
    expect(mocks.generate.mock.calls[2][0].mask).toBeUndefined()
  })

  it('rejects stale models and unsupported masks before generating', async () => {
    await setup()
    const original = new Blob(['original'], { type: 'image/png' })
    const mask = new Blob(['mask'], { type: 'image/png' })
    await studio.submit(['edit'], { modelID: model.id, references: [original], mask })
    await studio.submit(['edit'], { modelID: 'stale-model', references: [original] })
    await flushPromises()
    expect(mocks.generate).not.toHaveBeenCalled()
    expect(mocks.db.saveTask).not.toHaveBeenCalled()
  })

  it('does not report a successfully re-saved image as unsaved when its batch finishes', async () => {
    await setup()
    studio.prompt.value = 'Re-save before batch finishes'
    studio.count.value = 2
    const resolvers: ((result: unknown) => void)[] = []
    mocks.generate.mockImplementation(() => new Promise(resolve => resolvers.push(resolve)))
    mocks.db.saveHistory.mockRejectedValueOnce(new Error('quota'))
    await studio.submit()
    await flushPromises()
    const image = { images: [new Blob(['png'], { type: 'image/png' })] }
    resolvers[0](image)
    await flushPromises()
    const unsaved = studio.tasks.value.find(task => task.status === 'success')!
    expect(unsaved.saved).toBe(false)
    await studio.saveUnsaved(unsaved)
    await flushPromises()
    resolvers[1](image)
    await flushPromises()
    expect(studio.completedBatch.value).toMatchObject({ success: 2, unsaved: 0 })
  })

  it('keeps one persistent batch identity for a submission and reports completion once', async () => {
    await setup()
    studio.prompt.value = 'Batch'
    studio.count.value = 2
    const resolvers: ((result: unknown) => void)[] = []
    mocks.generate.mockImplementation(() => new Promise(resolve => resolvers.push(resolve)))
    await studio.submit()
    await flushPromises()
    const tasks = [...studio.tasks.value]
    expect(tasks[0].batch).toEqual({ id: expect.any(String), index: 0, total: 2 })
    expect(tasks[1].batch).toEqual({ ...tasks[0].batch, index: 1 })
    expect(mocks.db.saveTask).toHaveBeenCalledWith(expect.objectContaining({ batch: tasks[0].batch }))
    resolvers[0]({ images: [new Blob(['png'], { type: 'image/png' })] })
    await flushPromises()
    expect(studio.completedBatch.value).toBeNull()
    expect(mocks.db.saveHistory).toHaveBeenCalledWith(expect.objectContaining({ batch: tasks[0].batch }))
    resolvers[1]({ images: [new Blob(['png'], { type: 'image/png' })] })
    await flushPromises()
    expect(studio.completedBatch.value).toMatchObject({ id: tasks[0].batch!.id, success: 2, failed: 0, cancelled: 0, unsaved: 0 })
    const completed = studio.completedBatch.value
    await studio.refresh()
    expect(studio.completedBatch.value).toBe(completed)
  })

  it('completes a batch after queued cancellation and partial failure without replay', async () => {
    await setup()
    studio.prompt.value = 'Mixed batch'
    studio.count.value = 4
    const rejectors: ((reason: Error) => void)[] = []
    mocks.generate.mockImplementation(() => new Promise((_, reject) => rejectors.push(reject)))
    await studio.submit()
    await flushPromises()
    studio.cancel(studio.tasks.value[3].id)
    rejectors.forEach(reject => reject(new Error('failed')))
    await flushPromises()
    expect(studio.completedBatch.value).toMatchObject({ success: 0, failed: 3, cancelled: 1 })
    expect(mocks.generate).toHaveBeenCalledTimes(3)
  })

  it('restores imported draft contents and cancels the pending old autosave', async () => {
    await setup()
    vi.useFakeTimers()
    studio.prompt.value = 'old prompt'
    await nextTick()
    const image = new Blob(['reference'], { type: 'image/png' })
    const imported = { id: 'current', snapshot: { modelID: model.id, model: model.model, groupID: 7, prompt: 'imported prompt', size: '1024x1024', quality: 'auto', count: 3 }, references: [image], layout: 'bottom', updatedAt: 1 }
    mocks.db.importBackup = vi.fn().mockResolvedValue(imported)
    await studio.importBackup(new Blob(['backup']))
    await vi.advanceTimersByTimeAsync(500)
    expect(studio.prompt.value).toBe('imported prompt')
    expect(studio.references.value).toEqual([image])
    expect(studio.count.value).toBe(3)
    expect(studio.layout.value).toBe('bottom')
    expect(mocks.db.saveDraft).not.toHaveBeenCalled()
    studio.count.value = 2
    await nextTick()
    await vi.advanceTimersByTimeAsync(500)
    expect(mocks.db.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ snapshot: expect.objectContaining({ prompt: 'imported prompt', count: 2 }), references: [image], layout: 'bottom' }))
  })
  it('finishes an already started draft write before importing its replacement', async () => {
    await setup()
    vi.useFakeTimers()
    let finishSave!: () => void
    let storedPrompt = ''
    mocks.db.saveDraft.mockImplementationOnce((draft) => new Promise<void>(resolve => {
      finishSave = () => { storedPrompt = draft.snapshot.prompt; resolve() }
    }))
    studio.prompt.value = 'old prompt'
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    mocks.db.importBackup = vi.fn(async () => { storedPrompt = 'imported prompt' })
    const importing = studio.importBackup(new Blob(['backup']))
    await nextTick()
    finishSave()
    await importing
    expect(storedPrompt).toBe('imported prompt')
  })
  it('does not restore an imported draft into a different account', async () => {
    await setup()
    let finishImport!: (draft: unknown) => void
    mocks.db.importBackup = vi.fn(() => new Promise(resolve => { finishImport = resolve }))
    const importing = studio.importBackup(new Blob(['backup']))
    await flushPromises()
    expect(finishImport).toBeTypeOf('function')
    mocks.user.user.id = 8
    await flushPromises()
    studio.prompt.value = 'new account'
    finishImport({ snapshot: { modelID: model.id, model: model.model, groupID: 7, prompt: 'old account secret', size: '1024x1024', quality: 'auto', count: 1 }, references: [], layout: 'bottom' })
    await importing
    expect(studio.prompt.value).toBe('new account')
  })
  it('retains the current draft and resumes autosave after an invalid import', async () => {
    await setup()
    vi.useFakeTimers()
    studio.prompt.value = 'keep this draft'
    await nextTick()
    mocks.db.importBackup = vi.fn().mockRejectedValue(new Error('invalid backup'))
    await studio.importBackup(new Blob(['invalid']))
    await vi.advanceTimersByTimeAsync(500)
    expect(studio.prompt.value).toBe('keep this draft')
    expect(mocks.db.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ snapshot: expect.objectContaining({ prompt: 'keep this draft' }) }))
    expect(studio.storageError.value).toBeTruthy()
  })
  it('preserves unsaved edits when the backup contains no draft', async () => {
    await setup()
    vi.useFakeTimers()
    studio.prompt.value = 'unsaved edits'
    await nextTick()
    mocks.db.importBackup = vi.fn().mockResolvedValue(null)
    mocks.db.getDraft.mockResolvedValue({ snapshot: { modelID: model.id, model: model.model, groupID: 7, prompt: 'stale disk version', size: '1024x1024', quality: 'auto', count: 1 }, references: [], layout: 'side' })
    await studio.importBackup(new Blob(['backup']))
    await vi.advanceTimersByTimeAsync(500)
    expect(studio.prompt.value).toBe('unsaved edits')
    expect(mocks.db.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ snapshot: expect.objectContaining({ prompt: 'unsaved edits' }) }))
  })
  it('ignores an old account autosave failure after switching accounts', async () => {
    await setup()
    vi.useFakeTimers()
    let failSave!: (error: Error) => void
    mocks.db.saveDraft.mockImplementationOnce(() => new Promise((_resolve, reject) => { failSave = reject }))
    studio.prompt.value = 'old account draft'
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    mocks.user.user.id = 8
    await flushPromises()
    failSave(new Error('old database closed'))
    await flushPromises()
    expect(studio.storageError.value).toBe('')
  })
  it('enforces the reference limit when paste and drop arrive together', async () => {
    await setup()
    const image = new Blob(['png'], { type: 'image/png' })
    studio.references.value = [image, image, image]
    await Promise.all([studio.addReferences([image]), studio.addReferences([image])])
    expect(studio.references.value).toHaveLength(4)
    expect(studio.error.value).toBe('imageStudio.errors.tooManyReferences')
  })
  it('selects an authorized model automatically and splits counts into independent requests', async () => {
    await setup()
    expect(studio.modelID.value).toBe(model.id)
    studio.prompt.value = 'mountains'
    studio.count.value = 3
    await studio.submit()
    await flushPromises()
    expect(mocks.generate).toHaveBeenCalledTimes(3)
    expect(mocks.generate.mock.calls.every(([request]) => request.n === 1 && request.prompt === 'mountains')).toBe(true)
    expect(mocks.db.saveHistory).toHaveBeenCalledTimes(3)
  })
  it('keeps a failed local save out of history and retains a downloadable session result', async () => {
    mocks.db.saveHistory.mockRejectedValue(new Error('quota'))
    await setup()
    studio.prompt.value = 'mountains'
    await studio.submit()
    await flushPromises()
    expect(studio.history.value).toEqual([])
    expect(studio.tasks.value.find(task => task.images?.length)?.saved).toBe(false)
    expect(studio.storageError.value).toBeTruthy()
  })
  it('marks old running work interrupted without resubmitting after refresh', async () => {
    mocks.db.listTasks.mockResolvedValue([{ id: 'old', createdAt: 1, status: 'running', snapshot: { modelID: model.id, model: model.model, groupID: 7, prompt: 'old', size: '1024x1024', quality: 'auto', count: 1 }, references: [] }])
    await setup()
    expect(studio.tasks.value[0]?.status).toBe('interrupted')
    expect(mocks.generate).not.toHaveBeenCalled()
  })
  it('does not interrupt or offer retry for another live tab task', async () => {
    mocks.activeOwners.mockResolvedValue(new Set(['current-owner', 'other-tab']))
    const task = { id: 'other', ownerID: 'other-tab', createdAt: 1, status: 'running', snapshot: { modelID: model.id, model: model.model, groupID: 7, prompt: 'other', size: '1024x1024', quality: 'auto', count: 1 }, references: [] }
    mocks.db.listTasks.mockResolvedValue([task])
    await setup()
    expect(studio.tasks.value).toEqual([])
    expect(studio.externalTasksCount.value).toBe(1)
    expect(mocks.db.saveTask).not.toHaveBeenCalled()
    expect(mocks.generate).not.toHaveBeenCalled()
    mocks.activeOwners.mockResolvedValue(new Set(['current-owner']))
    await studio.refresh()
    expect(studio.tasks.value[0]?.status).toBe('interrupted')
    expect(studio.externalTasksCount.value).toBe(0)
    expect(mocks.generate).not.toHaveBeenCalled()
  })
  it('allows explicit recovery without rewriting unknown running tasks when Web Locks are unavailable', async () => {
    mocks.activeOwners.mockResolvedValue(null)
    mocks.db.listTasks.mockResolvedValue([{ id: 'unknown', status: 'running' }])
    await setup()
    expect(studio.tasks.value[0]?.status).toBe('interrupted')
    expect(studio.tasks.value[0]?.error).toBe('imageStudio.untrackedTaskHint')
    expect((await mocks.db.listTasks())[0].status).toBe('running')
    expect(mocks.db.saveTask).not.toHaveBeenCalled()
    expect(mocks.generate).not.toHaveBeenCalled()
  })
  it('does not recover a legacy running task whose result is already saved', async () => {
    mocks.db.listHistory.mockResolvedValue([{ id: 'saved' }])
    mocks.db.listTasks.mockResolvedValue([{ id: 'saved', status: 'running' }])
    await setup()
    expect(studio.tasks.value).toEqual([])
    expect(mocks.generate).not.toHaveBeenCalled()
  })
  it('ignores an older local-read failure after a newer refresh succeeds', async () => {
    await setup()
    let rejectOld!: (error: Error) => void
    mocks.db.listHistory.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectOld = reject }))
    const oldRefresh = studio.refresh()
    mocks.db.listHistory.mockResolvedValueOnce([{ id: 'new' }])
    await studio.refresh()
    rejectOld(new Error('old read failed'))
    await oldRefresh
    expect(studio.history.value).toEqual([{ id: 'new' }])
    expect(studio.storageError.value).toBe('')
  })
  it('removes externally deleted history on refresh rather than merging stale memory', async () => {
    mocks.db.listHistory.mockResolvedValueOnce([{ id: 'old' }])
    await setup()
    expect(studio.history.value).toHaveLength(1)
    await studio.refresh()
    expect(studio.history.value).toEqual([])
  })
  it('does not send requests when the model disappears from the catalog', async () => {
    await setup()
    mocks.catalog.mockResolvedValue({ enabled: true, models: [] })
    await studio.refresh()
    studio.prompt.value = 'mountains'
    await nextTick()
    await studio.submit()
    expect(mocks.generate).not.toHaveBeenCalled()
  })
  it('restores a same-model draft using the current catalog before submitting', async () => {
    mocks.catalog.mockResolvedValue({ enabled: true, models: [{ ...model, qualities: ['low', 'high'] }] })
    const snapshot = { modelID: model.id, groupID: 7, model: model.model, prompt: 'saved', size: '2048x2048', quality: 'retired', count: 1 }
    mocks.db.getDraft.mockResolvedValue({ snapshot, references: [] })
    await setup()
    expect([studio.size.value, studio.quality.value]).toEqual(['1024x1024', 'low'])
    await studio.submit()
    await flushPromises()
    expect(mocks.generate.mock.calls[0][0]).toMatchObject({ size: '1024x1024', quality: 'low' })
  })

  it.each([
    ['1600x1024', '1600x1024'], ['1601x1024', '1024x1024'], ['3200x800', '1024x1024'],
  ])('immediately retries a saved custom size %s as %s', async (size, expected) => {
    mocks.catalog.mockResolvedValue({ enabled: true, models: [{ ...model, supports_custom_size: true, size_multiple: 16, qualities: ['low', 'high'] }] })
    await setup()
    const snapshot = { modelID: model.id, model: model.model, groupID: 7, prompt: 'retry', size, quality: 'high', count: 1 }
    await studio.retry({ id: 'old', createdAt: 1, status: 'failed', references: [], snapshot })
    await flushPromises()
    expect(mocks.generate.mock.calls[0][0]).toMatchObject({ size: expected, quality: 'high' })
    expect(snapshot.size).toBe(size)
  })

  it.each([['invalid', '1:1'], ['4:5', '4:5']])('restores Gemini ratio %s and submits immediately with the current resolution', async (ratio, expected) => {
    mocks.catalog.mockResolvedValue({ enabled: true, models: [{ ...model, protocol: 'gemini', sizes: ['2K'], qualities: [] }] })
    await setup()
    const snapshot = { modelID: model.id, model: model.model, groupID: 7, prompt: 'history', size: '4K', quality: 'retired', count: 1, aspectRatio: ratio, resolution: '4K' }
    studio.loadHistory({ id: 'saved', createdAt: 1, status: 'success', favorite: false, images: [], references: [], snapshot })
    const submission = studio.submit()
    expect([studio.aspectRatio.value, studio.resolution.value]).toEqual([expected, '2K'])
    await submission
    await flushPromises()
    expect(mocks.generate.mock.calls[0][0]).toMatchObject({ size: '2K', resolution: '2K', aspect_ratio: expected })
    expect(mocks.generate.mock.calls[0][0]).not.toHaveProperty('quality')
  })

  it('preserves a supported custom size across catalog refreshes', async () => {
    mocks.catalog.mockImplementation(async () => ({ enabled: true, models: [{ ...model, supports_custom_size: true, size_multiple: 16 }] }))
    await setup()
    studio.size.value = '1600x1024'
    await studio.refresh()
    await nextTick()
    expect(studio.size.value).toBe('1600x1024')
  })
  it('releases saved session images once IndexedDB owns the history', async () => {
    await setup()
    studio.prompt.value = 'mountains'
    await studio.submit()
    await flushPromises()
    expect(mocks.db.saveHistory).toHaveBeenCalledTimes(1)
    expect(studio.tasks.value).toEqual([])
  })
  it('keeps submitted snapshots independent when the draft changes during a request', async () => {
    let finish!: (value: { images: Blob[] }) => void
    mocks.generate.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await setup()
    studio.prompt.value = 'original'
    await studio.submit()
    await flushPromises()
    studio.prompt.value = 'changed'
    finish({ images: [new Blob(['png'], { type: 'image/png' })] })
    await flushPromises()
    expect(mocks.db.saveHistory.mock.calls[0]?.[0].snapshot.prompt).toBe('original')
  })
  it('discards a completed response after an account switch', async () => {
    let finish!: (value: { images: Blob[] }) => void
    mocks.generate.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await setup()
    studio.prompt.value = 'private'
    await studio.submit()
    await flushPromises()
    mocks.user.user.id = 8
    await flushPromises()
    finish({ images: [new Blob(['png'], { type: 'image/png' })] })
    await flushPromises()
    expect(mocks.db.saveHistory).not.toHaveBeenCalled()
    expect(studio.tasks.value).toEqual([])
  })
  it('cancels a queued task without a billable request and leaves other tasks running', async () => {
    mocks.generate.mockImplementation(() => new Promise(() => {}))
    await setup()
    studio.prompt.value = 'queued'; studio.count.value = 4
    await studio.submit()
    await flushPromises()
    const pending = studio.tasks.value.find(task => task.status === 'queued')!
    studio.cancel(pending.id)
    expect(pending.status).toBe('cancelled')
    expect(mocks.generate).toHaveBeenCalledTimes(3)
    expect(studio.activeCount.value).toBe(3)
  })
  it('persists queued snapshots before dispatch so refresh can recover interrupted work', async () => {
    mocks.generate.mockImplementation(() => new Promise(() => {}))
    await setup()
    studio.prompt.value = 'queued'; studio.count.value = 4
    await studio.submit()
    await flushPromises()
    const pending = studio.tasks.value.find(task => task.status === 'queued')!
    expect(mocks.db.saveTask.mock.calls.some(([saved]) => saved.id === pending.id && saved.status === 'queued')).toBe(true)
  })
  it('removes its own finished task after another tab deletes the stored record', async () => {
    mocks.generate.mockRejectedValueOnce(new Error('failed'))
    await setup()
    studio.prompt.value = 'failure'
    await studio.submit()
    await flushPromises()
    expect(studio.tasks.value[0]?.status).toBe('failed')
    expect(mocks.db.saveTask).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', completedAt: studio.tasks.value[0]!.completedAt }))
    await studio.refresh()
    expect(studio.tasks.value).toEqual([])
  })
  it('removes a dismissed failure from local storage and the task tray', async () => {
    mocks.generate.mockRejectedValue(new Error('provider failed'))
    await setup()
    studio.prompt.value = 'mountains'
    await studio.submit()
    await flushPromises()
    const failed = studio.tasks.value[0]!
    await studio.dismissTasks([failed.id])
    expect(mocks.db.deleteTask).toHaveBeenCalledWith(failed.id)
    expect(studio.tasks.value).toEqual([])
  })

  it('refreshes local image records only once when dismissing a full batch', async () => {
    mocks.generate.mockRejectedValue(new Error('provider failed'))
    await setup()
    studio.prompt.value = 'mountains'
    await studio.submit()
    await flushPromises()
    const failed = studio.tasks.value[0]!
    let records = Array.from({ length: 30 }, (_, index) => ({ ...failed, id: `failed-${index}` }))
    studio.tasks.value = records
    mocks.db.listTasks.mockImplementation(async () => records)
    mocks.db.deleteTask.mockImplementation(async id => { records = records.filter(task => task.id !== id) })
    for (const name of ['listHistory', 'listAssets', 'listCategories', 'listTasks', 'listPrompts']) mocks.db[name].mockClear()
    await studio.dismissTasks(records.map(task => task.id))
    expect(mocks.db.deleteTask).toHaveBeenCalledTimes(30)
    expect(studio.tasks.value).toEqual([])
    for (const name of ['listHistory', 'listAssets', 'listCategories', 'listTasks', 'listPrompts']) expect(mocks.db[name]).toHaveBeenCalledTimes(1)
  })

  it('stops a task deletion batch when the account changes during a pending delete', async () => {
    mocks.generate.mockRejectedValue(new Error('provider failed'))
    await setup()
    studio.prompt.value = 'mountains'
    await studio.submit()
    await flushPromises()
    const failed = studio.tasks.value[0]!
    studio.tasks.value = [{ ...failed, id: 'first' }, { ...failed, id: 'second' }]
    let finish!: () => void
    mocks.db.deleteTask.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
    const pending = studio.dismissTasks(['first', 'second'])
    mocks.user.user.id = 8
    await flushPromises()
    finish()
    await pending
    expect(mocks.db.deleteTask.mock.calls).toEqual([['first']])
  })

  it('protects active and unsaved successful tasks even when their IDs enter a deletion batch', async () => {
    mocks.generate.mockRejectedValue(new Error('provider failed'))
    await setup()
    studio.prompt.value = 'mountains'
    await studio.submit()
    await flushPromises()
    const failed = studio.tasks.value[0]!
    studio.tasks.value = [
      { ...failed, id: 'failed' },
      { ...failed, id: 'queued', status: 'queued' },
      { ...failed, id: 'running', status: 'running' },
      { ...failed, id: 'unsaved', status: 'success', saved: false, images: [new Blob(['png'])] }
    ]
    await studio.dismissTasks(['failed', 'queued', 'running', 'unsaved'])
    expect(mocks.db.deleteTask.mock.calls).toEqual([['failed']])
    expect(studio.tasks.value.map(task => task.id)).toEqual(['queued', 'running', 'unsaved'])
  })

})
