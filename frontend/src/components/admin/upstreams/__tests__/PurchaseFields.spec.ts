import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import PurchaseFields from '../PurchaseFields.vue'
import { upstreams } from '@/api/admin/upstreams'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
vi.mock('@/api/admin/upstreams', () => ({ upstreams: { preview: vi.fn() } }))
it('previews selected accounts, rejects late quotes and clears configuration explicitly', async () => {
  const api = vi.mocked(upstreams.preview)
  let late!: (x: Awaited<ReturnType<typeof upstreams.preview>>) => void
  api
    .mockReturnValueOnce(
      new Promise((resolve) => {
        late = resolve
      })
    )
    .mockResolvedValue({
      unit_price: '0.5000',
      cost: { amount: '1348.50', plot: '1348.5', priced: 1, unpriced: 0, missing_credits: 0 }
    })
  const w = mount(PurchaseFields, {
    props: {
      modelValue: { paid: '2900', points: '5000', unit: 'kiro_credits' },
      accounts: [1, 2],
      supplierId: 1,
      days: 30
    }
  })
  await w.setProps({ modelValue: { paid: '2500', points: '5000', unit: 'kiro_credits' } })
  await flushPromises()
  late({
    unit_price: '0.5800',
    cost: { amount: '1564.26', plot: '1564.26', priced: 1, unpriced: 0, missing_credits: 0 }
  })
  await flushPromises()
  expect(w.text()).toContain('0.5000')
  expect(w.text()).not.toContain('0.5800')
  expect(w.text()).toContain('1348.50')
  expect(api).toHaveBeenLastCalledWith(
    {
      supplier_id: 1,
      days: 30,
      account_ids: [1, 2],
      purchase: { paid: '2500', points: '5000', unit: 'kiro_credits' }
    },
    expect.any(AbortSignal)
  )
  await w.get('[data-clear-purchase]').trigger('click')
  expect(w.emitted('update:modelValue')?.at(-1)).toEqual([{ paid: null, points: null, unit: null }])
  w.unmount()
})
