import { mount, flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import SupplierEditor from '../SupplierEditor.vue'
import { upstreams } from '@/api/admin/upstreams'

vi.mock('vue-i18n', () => ({useI18n: () => ({t: (k: string) => k})}))
vi.mock('@/api/admin/upstreams', () => ({upstreams: {options: vi.fn(), save: vi.fn()}}))
const accounts = [1,2].map(id => ({id, name:'same',platform:'kiro'}))
const stubs = {BaseDialog:{template:'<section><slot/><slot name="footer"/></section>'}}

describe('supplier editor', () => {
  it('uses IDs and keeps the draft after a conflict without double submitting', async () => {
    vi.mocked(upstreams.options).mockResolvedValue(accounts)
    vi.mocked(upstreams.save).mockRejectedValue({status:409})
    const supplier = {id:7, version:1, name:'yf',accounts:[accounts[0]]}
    const w = mount(SupplierEditor, {props:{supplier},global:{stubs}})
    await flushPromises()
    expect(w.text()).toContain('#2')
    await w.findAll('input[type=checkbox]')[1].setValue(true)
    await Promise.all([w.get('form').trigger('submit'),w.get('form').trigger('submit')])
    await flushPromises()
    expect(upstreams.save).toHaveBeenCalledTimes(1)
    expect(upstreams.save).toHaveBeenCalledWith(7,expect.objectContaining({account_ids:[1,2]}))
    expect(w.find('[role=alert]').exists()).toBe(true)
    expect(w.findAll('input:checked')).toHaveLength(2)
    await w.get('button[data-cancel]').trigger('click')
    expect(w.emitted('close')).toBeTruthy()
    expect(supplier.accounts).toHaveLength(1)
  })
})
