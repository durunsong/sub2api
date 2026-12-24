import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import EcommerceProjectsPanel from './EcommerceProjectsPanel.vue'

const mocks = vi.hoisted(() => ({
  db: {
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
vi.mock('../storage', () => ({ createImageStudioDB: () => mocks.db }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

afterEach(() => { vi.clearAllMocks() })

function render() {
  return mount(EcommerceProjectsPanel, { props: { userID: 41 }, global: { stubs: { BlobImage: true } } })
}

describe('EcommerceProjectsPanel', () => {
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

  it('copies a project with a fresh ID and an editable SKU', async () => {
    const source = { id: 'original', name: 'Bottle', sku: 'B-1', brand: 'Northstar', createdAt: 1, updatedAt: 1, category: '', platforms: [], audience: '', sellingPoints: [], identity: { shape: '', color: '', material: '', logo: '', textDetails: '' }, identityLockedAt: null, primaryAssetID: 'shared-asset', secondaryAssetIDs: [], historyIDs: [], planSnapshot: { templateID: null, templateVersion: '', skillVersions: {}, parsedAt: null, promptSnapshots: [] } }
    mocks.db.listEcommerceProjects.mockResolvedValueOnce([source])
    const wrapper = render()
    await flushPromises()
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
    await wrapper.get('li > div button:last-child').trigger('click')
    expect(mocks.db.deleteEcommerceProject).not.toHaveBeenCalled()
    await wrapper.get('[role="dialog"] .btn-danger').trigger('click')
    expect(mocks.db.deleteEcommerceProject).toHaveBeenCalledWith('original')
    expect(mocks.db.deleteAsset).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
