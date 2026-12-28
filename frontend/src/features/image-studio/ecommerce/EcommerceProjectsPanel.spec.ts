import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import EcommerceProjectsPanel from './EcommerceProjectsPanel.vue'

const mocks = vi.hoisted(() => ({
  prepare: vi.fn(),
  db: {
    saveAsset: vi.fn(),
    listEcommerceProjects: vi.fn(async () => []),
    listAssets: vi.fn(async () => [{ id: 'shared-asset', name: 'Shared', image: new Blob(['asset']), createdAt: 1, categoryID: null }]),
    listHistory: vi.fn(async () => []),
    saveEcommerceProject: vi.fn(async () => undefined),
    deleteEcommerceProject: vi.fn(async () => undefined),
    deleteAsset: vi.fn(async () => undefined),
    exportBackup: vi.fn(async () => new Blob(['{}'])),
    importBackup: vi.fn(async () => null),
    close: vi.fn()
  }
}))
vi.mock('../imageImport', () => ({ IMAGE_IMPORT_ACCEPT: 'image/*', prepareImageImport: mocks.prepare }))
vi.mock('../storage', () => ({ createImageStudioDB: () => mocks.db }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

afterEach(() => { vi.clearAllMocks() })

function render() {
  return mount(EcommerceProjectsPanel, { props: { userID: 41 }, global: { stubs: { BlobImage: true } } })
}

describe('EcommerceProjectsPanel', () => {
  it('links valid images around a failed upload and retains the report after autosave', async () => {
    const wrapper = render()
    await flushPromises()
    await wrapper.get('[data-project-create]').trigger('click')
    const input = wrapper.get('input[type=file][multiple]')
    const files = ['one.heic', 'bad.jpg', 'two.avif'].map(name => new File(['data'], name))
    Object.defineProperty(input.element, 'files', { value: files })
    const png = new Blob(['png'], { type: 'image/png' })
    mocks.prepare.mockResolvedValueOnce(png).mockRejectedValueOnce(new Error('imageStudio.errors.importDecode')).mockResolvedValueOnce(png)
    await input.trigger('change')
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 420))
    expect(mocks.db.saveAsset).toHaveBeenCalledTimes(2)
    const [first, second] = mocks.db.saveAsset.mock.calls.map(([asset]) => asset)
    expect(mocks.db.saveEcommerceProject).toHaveBeenCalledWith(expect.objectContaining({ primaryAssetID: first.id, secondaryAssetIDs: [second.id] }))
    expect(wrapper.get('[role=alert]').text()).toContain('imageStudio.importSummary')
    wrapper.unmount()
  })

  it('creates an image-free concept project and autosaves its product identity', async () => {
    mocks.db.listAssets.mockResolvedValueOnce([])
    const wrapper = render()
    await flushPromises()
    await wrapper.get('[data-project-create]').trigger('click')
    await wrapper.get('input[maxlength="256"]').setValue('Northstar')
    await new Promise(resolve => setTimeout(resolve, 420))
    expect(mocks.db.saveEcommerceProject).toHaveBeenCalledWith(expect.objectContaining({ brand: 'Northstar', primaryAssetID: null, secondaryAssetIDs: [] }))
    expect(wrapper.text()).toContain('ecommerceProjects.noImagesConcept')
    wrapper.unmount()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(mocks.db.close).toHaveBeenCalledOnce()
  })

  it('keeps project search out of the editing flow and closes it on Escape', async () => {
    const wrapper = render()
    await flushPromises()
    const picker = wrapper.get('[data-project-picker]')
    expect(picker.attributes('aria-expanded')).toBe('false')
    await picker.trigger('click')
    const search = wrapper.get('input[type=search]')
    await search.setValue('missing')
    expect(wrapper.text()).toContain('ecommerceProjects.noResults')
    await search.trigger('keydown', { key: 'Escape' })
    expect(picker.attributes('aria-expanded')).toBe('false')
    await picker.trigger('click')
    expect((wrapper.get('input[type=search]').element as HTMLInputElement).value).toBe('')
    wrapper.unmount()
  })

  it('flushes edits to the old project before switching without waiting for debounce', async () => {
    const wrapper = render()
    await flushPromises()
    await wrapper.get('[data-project-create]').trigger('click')
    await wrapper.get('input[maxlength="256"]').setValue('Quick edit')
    await wrapper.get('[data-project-create]').trigger('click')
    await flushPromises()
    expect(mocks.db.saveEcommerceProject).toHaveBeenCalledWith(expect.objectContaining({ brand: 'Quick edit' }))
    expect((wrapper.get('input[maxlength="256"]').element as HTMLInputElement).value).toBe('')
    wrapper.unmount()
    await flushPromises()
  })

  it('copies a project with a fresh ID and an editable SKU', async () => {
    const source = { id: 'original', name: 'Bottle', sku: 'B-1', brand: 'Northstar', createdAt: 1, updatedAt: 1, category: '', platforms: [], audience: '', sellingPoints: [], identity: { shape: '', color: '', material: '', logo: '', textDetails: '' }, identityLockedAt: null, primaryAssetID: 'shared-asset', secondaryAssetIDs: [], historyIDs: [], planSnapshot: { templateID: null, templateVersion: '', skillVersions: {}, parsedAt: null, promptSnapshots: [] } }
    mocks.db.listEcommerceProjects.mockResolvedValueOnce([source])
    const wrapper = render()
    await flushPromises()
    await wrapper.get('[data-project-picker]').trigger('click')
    await wrapper.get('li > div button:first-child').trigger('click')
    await new Promise(resolve => setTimeout(resolve, 420))
    expect(mocks.db.saveEcommerceProject).toHaveBeenCalledWith(expect.objectContaining({ id: expect.not.stringMatching('original'), name: 'Bottle ecommerceProjects.copySuffix', sku: '', primaryAssetID: 'shared-asset' }))
    wrapper.unmount()
  })

  it('confirms project deletion and keeps shared image assets', async () => {
    const source = { id: 'original', name: 'Bottle', sku: 'B-1', brand: '', createdAt: 1, updatedAt: 1, category: '', platforms: [], audience: '', sellingPoints: [], identity: { shape: '', color: '', material: '', logo: '', textDetails: '' }, identityLockedAt: null, primaryAssetID: null, secondaryAssetIDs: [], historyIDs: [], planSnapshot: { templateID: null, templateVersion: '', skillVersions: {}, parsedAt: null, promptSnapshots: [] } }
    mocks.db.listEcommerceProjects.mockResolvedValueOnce([source])
    const wrapper = render()
    await flushPromises()
    await wrapper.get('[data-project-picker]').trigger('click')
    await wrapper.get('li > div button:last-child').trigger('click')
    expect(mocks.db.deleteEcommerceProject).not.toHaveBeenCalled()
    await wrapper.get('[role="dialog"] .btn-danger').trigger('click')
    expect(mocks.db.deleteEcommerceProject).toHaveBeenCalledWith('original')
    expect(mocks.db.deleteAsset).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
