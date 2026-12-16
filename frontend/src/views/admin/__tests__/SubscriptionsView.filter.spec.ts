import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

import SubscriptionsView from '../SubscriptionsView.vue'

const { listSubscriptions, getAllGroups } = vi.hoisted(() => ({
  listSubscriptions: vi.fn(),
  getAllGroups: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    subscriptions: {
      list: listSubscriptions
    },
    groups: {
      getAll: getAllGroups
    },
    usage: {
      searchUsers: vi.fn()
    }
  }
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError: vi.fn(),
    showSuccess: vi.fn()
  })
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key
    })
  }
})

const getResetHistory = vi.hoisted(() => vi.fn().mockResolvedValue({ items: [], total: 0 }))
vi.mock('@/api/admin/subscriptions', () => ({ default: { getResetHistory } }))

const SelectStub = {
  props: ['modelValue', 'options'],
  emits: ['update:modelValue', 'change'],
  template: `
    <div>
      <button
        v-for="option in options"
        :key="String(option.value)"
        :data-option="option.value"
        @click="$emit('update:modelValue', option.value); $emit('change', option.value, option)"
      >
        {{ option.label }}
      </button>
    </div>
  `
}

const mountSubscriptionsView = () => mount(SubscriptionsView, {
  global: {
    stubs: {
      AppLayout: { template: '<div><slot /></div>' },
      TablePageLayout: {
        template: '<div><slot name="filters" /><slot name="table" /><slot name="pagination" /></div>'
      },
      DataTable: {
        name: 'DataTable',
        props: ['data', 'columns'],
        template: '<div><div v-for="row in data" :key="row.id"><slot name="cell-reset_cards" :row="row" /><slot name="cell-actions" :row="row" /></div></div>'
      },
      Pagination: true,
      BaseDialog: true,
      ConfirmDialog: true,
      EmptyState: true,
      Select: SelectStub,
      GroupBadge: true,
      GroupOptionItem: true,
      Icon: true,
      RouterLink: true,
      Teleport: true
    }
  }
})

describe('admin SubscriptionsView filters', () => {
  beforeEach(() => {
    localStorage.clear()
    listSubscriptions.mockReset()
    getAllGroups.mockReset()
    listSubscriptions.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 20,
      pages: 0
    })
    getAllGroups.mockResolvedValue([])
  })

  it('opens reset history for a revoked subscription', async () => {
    listSubscriptions.mockResolvedValue({ items: [{ id: 42, status: 'revoked', group: { name: 'Plan' } }], total: 1, pages: 1 })
    const wrapper = mountSubscriptionsView()
    await flushPromises()
    await wrapper.get('[data-test=reset-history]').trigger('click')
    await flushPromises()
    expect(getResetHistory).toHaveBeenLastCalledWith(42, 1, 20, expect.any(AbortSignal))
    const dialog = wrapper.getComponent({ name: 'SubscriptionResetHistoryDialog' })
    expect(dialog.props('admin')).toBe(true)
    expect(dialog.props('subscriptionId')).toBe(42)
    wrapper.unmount()
  })

  it('defaults to active subscriptions with quota remaining', async () => {
    mountSubscriptionsView()
    await flushPromises()

    const filters = listSubscriptions.mock.calls.at(-1)?.[2]
    expect(filters).toMatchObject({ status: 'active_available' })
  })

  it('opts into Token billing independently and resets pagination on each toggle', async () => {
    listSubscriptions.mockResolvedValue({ items: [], total: 80, pages: 4 })
    const wrapper = mountSubscriptionsView()
    await flushPromises()
    const lastRequest = () => listSubscriptions.mock.calls.at(-1)!
    expect(lastRequest()[2]).not.toHaveProperty('token_quota_only')
    const checkbox = wrapper.get<HTMLInputElement>('input[type="checkbox"][name="token_quota_only"]')
    expect(checkbox.element.checked).toBe(false)
    await wrapper.get('[data-option="revoked"]').trigger('click')
    const pagination = wrapper.getComponent({ name: 'Pagination' })
    pagination.vm.$emit('update:page', 2)
    await flushPromises()
    expect(lastRequest()[0]).toBe(2)
    await checkbox.setValue(true)
    await flushPromises()
    expect(lastRequest()[0]).toBe(1)
    expect(lastRequest()[2]).toMatchObject({ status: 'revoked', token_quota_only: true })
    pagination.vm.$emit('update:page', 2)
    await flushPromises()
    expect(lastRequest()[2].token_quota_only).toBe(true)
    await checkbox.setValue(false)
    await flushPromises()
    expect(lastRequest()[0]).toBe(1)
    expect(lastRequest()[2]).not.toHaveProperty('token_quota_only')
    expect(lastRequest()[2].status).toBe('revoked')
    wrapper.unmount()
  })

  it('shows the reset card column and only marks subscriptions with card details', async () => {
    listSubscriptions.mockResolvedValueOnce({
      items: [
        { id: 1, reset_cards: { total: 2, groups: [{ validity_days: 30, count: 2 }] } },
        { id: 2, manual_reset_credits: 99, reset_cards: { total: 0, groups: [] } },
      ], total: 2, page: 1, page_size: 20, pages: 1,
    })
    const wrapper = mountSubscriptionsView()
    await flushPromises()
    expect(wrapper.findAll('[data-test=admin-reset-cards]')).toHaveLength(1)
    expect(wrapper.get('[data-test=admin-reset-cards]').text()).toContain('userSubscriptions.resetCards.term')
    const table = wrapper.findComponent({ name: 'DataTable' })
    expect(table.props('columns')).toEqual(expect.arrayContaining([expect.objectContaining({ key: 'reset_cards' })]))
  })

  it('requests active subscriptions with quota remaining from the combined status option', async () => {
    const wrapper = mountSubscriptionsView()
    await flushPromises()

    const option = wrapper.find('[data-option="active_available"]')
    expect(option.exists()).toBe(true)
    expect(option.text()).toBe('admin.subscriptions.status.activeAvailable')

    await option.trigger('click')
    await flushPromises()

    const filters = listSubscriptions.mock.calls.at(-1)?.[2]
    expect(filters).toMatchObject({ status: 'active_available' })
  })
})
