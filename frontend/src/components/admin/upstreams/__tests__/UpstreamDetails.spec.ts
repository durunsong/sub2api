import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import UpstreamDetails from '../UpstreamDetails.vue'
import { upstreams, type UsageDetails, type UsageReport } from '@/api/admin/upstreams'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
vi.mock('@/api/admin/upstreams', () => ({ upstreams: { details: vi.fn() } }))
const totals = { tokens: 482000000, requests: 3, input: 482000000, output: 0, write: 0, read: 0 }
const report = {
  total: totals,
  rows: [{ key: '1', name: 'yf', ...totals }],
  row_count: 51
} as UsageReport
const details = {
  total: totals,
  rows: [
    {
      supplier_id: 1,
      account_id: 2,
      supplier: 'yf',
      account: 'YF-01',
      model: 'claude-sonnet',
      ...totals
    }
  ],
  accounts: [{ key: '2', name: 'YF-01', ...totals }],
  models: [
    { key: 'claude-sonnet', name: 'claude-sonnet', ...totals },
    { key: 'unknown', name: 'unknown', ...totals }
  ],
  row_count: 1
} as UsageDetails
it('paginates and sorts parents without altering totals, retries expansion, shows matrix, and drills inline', async () => {
  const api = vi
    .mocked(upstreams.details)
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue(details)
  const w = mount(UpstreamDetails, {
    props: {
      report,
      filter: {
        days: 30,
        vendor: 'Anthropic',
        q: 'Sonnet',
        group_by: 'supplier',
        page: 1,
        page_size: 25,
        sort: 'tokens',
        direction: 'desc'
      }
    }
  })
  expect(w.get('tfoot').text()).toContain('482,000,000')
  await w.get('[data-sort="tokens"]').trigger('click')
  expect(w.emitted('sort')).toEqual([['tokens']])
  await w.get('[data-next]').trigger('click')
  expect(w.emitted('page')).toEqual([[2]])
  await w.get('[data-expand]').trigger('click')
  await flushPromises()
  await w.get('[data-detail-retry]').trigger('click')
  await flushPromises()
  expect(api).toHaveBeenLastCalledWith(
    expect.objectContaining({ vendor: 'Anthropic', q: 'Sonnet', parent: '1' })
  )
  expect(w.get('[data-matrix]').text()).toContain('YF-01')
  expect(w.get('[data-matrix]').text()).toContain('—')
  await w.get('[data-drill]').trigger('click')
  expect(w.emitted('drill')).toEqual([[1]])
  await w.setProps({ filter: { ...w.props('filter'), group_by: 'model' } })
  expect(w.find('[data-matrix]').exists()).toBe(false)
})
