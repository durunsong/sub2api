import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import { useAnnualReportStore } from '../annualReport'

const auth = reactive({ user: { id: 1 } })
const get = vi.fn(), post = vi.fn()
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/api/client', () => ({ apiClient: { get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args) } }))
beforeEach(() => { setActivePinia(createPinia()); auth.user.id = 1 })

it('discards pending results on account change', async () => {
  const store = useAnnualReportStore()
  post.mockResolvedValue({ data: { available: true, report: { days: 22 } } })
  const pending = store.act('open')
  auth.user.id = 2
  expect(await pending).toBeUndefined()
  expect(store.status?.available).toBeFalsy()
})

it('does not let a delayed menu response restore NEW after opening', async () => {
  const store = useAnnualReportStore()
  let finish!: () => void
  get.mockReturnValue(new Promise(resolve => { finish = () => resolve({ data: { available: true, new: true } }) }))
  const pending = store.refresh()
  post.mockResolvedValue({ data: { available: true, new: false, report: { days: 22 } } })
  expect((await store.act('open'))?.days).toBe(22)
  finish(); await pending
  expect(store.status?.new).toBe(false)
})
