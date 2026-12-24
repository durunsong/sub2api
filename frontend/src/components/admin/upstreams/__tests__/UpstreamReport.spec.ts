import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import UpstreamReport from '../UpstreamReport.vue'
import { upstreams, type UsageReport } from '@/api/admin/upstreams'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
vi.mock('@/api/admin/upstreams', () => ({ upstreams: { usage: vi.fn() } }))
vi.mock('vue-chartjs', () => ({ Line: { template: '<div />' } }))
const result = (tokens: number) =>
  ({
    total: { tokens, requests: tokens ? 15 : 0 },
    trend: [],
    vendors: [{ key: 'Anthropic', name: 'Anthropic', tokens, requests: 15 }],
    rows: [],
    end: new Date(Date.now() + 3600000).toISOString()
  }) as unknown as UsageReport
const props = { suppliers: [{ id: 1, name: 'yf', version: 1, accounts: [] }] }
it('intersects supplier, vendor and search, ignores late results, retries and resets', async () => {
  const api = vi.mocked(upstreams.usage)
  api.mockResolvedValue(result(482000000))
  const w = mount(UpstreamReport, { props })
  await flushPromises()
  await w.get('[data-supplier]').setValue('1')
  await flushPromises()
  expect(w.text()).toContain('482,000,000')
  api.mockResolvedValueOnce(result(138000000))
  await w.get('[data-vendor="Anthropic"]').trigger('click')
  await flushPromises()
  expect(w.text()).toContain('138,000,000')
  let late!: (r: UsageReport) => void
  api.mockReturnValueOnce(
    new Promise<UsageReport>((resolve) => {
      late = resolve
    })
  )
  await w.get('input[type=search]').setValue('son')
  api.mockResolvedValueOnce(result(114000000))
  await w.get('input[type=search]').setValue('sonnet')
  await flushPromises()
  late(result(0))
  await flushPromises()
  expect(w.text()).toContain('114,000,000')
  expect(api).toHaveBeenLastCalledWith(
    expect.objectContaining({ supplier_id: 1, q: 'sonnet', vendor: 'Anthropic' })
  )
  api.mockRejectedValueOnce(new Error())
  await w.get('[data-reset]').trigger('click')
  await flushPromises()
  api.mockResolvedValueOnce(result(0))
  await w.get('[data-retry]').trigger('click')
  await flushPromises()
  expect(w.text()).toContain('common.noData')
  expect(w.text()).not.toContain('NaN')
  w.unmount()
})

it('loads a new site day without retaining the previous report', async () => {
  vi.useFakeTimers()
  try {
    const api = vi
      .mocked(upstreams.usage)
      .mockResolvedValueOnce(result(42))
      .mockResolvedValueOnce(result(43))
    const w = mount(UpstreamReport, { props })
    await vi.advanceTimersByTimeAsync(3600200)
    expect(w.text()).toContain('43')
    w.unmount()
  } finally {
    vi.useRealTimers()
  }
})
