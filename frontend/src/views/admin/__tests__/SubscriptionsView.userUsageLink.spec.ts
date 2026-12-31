import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'

import SubscriptionsView from '../SubscriptionsView.vue'

const { listSubscriptions, assignSubscription, getAllGroups, listUsers, searchUsageUsers, showError } = vi.hoisted(() => ({
  listSubscriptions: vi.fn(),
  assignSubscription: vi.fn(),
  showError: vi.fn(),
  getAllGroups: vi.fn(),
  listUsers: vi.fn(),
  searchUsageUsers: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    subscriptions: { list: listSubscriptions, assign: assignSubscription },
    groups: { getAll: getAllGroups },
    users: { list: listUsers },
    usage: { searchUsers: searchUsageUsers }
  }
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError,
    showSuccess: vi.fn()
  })
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: { id?: number; days?: number; hours?: number; used?: string; total?: string; percent?: string }) =>
        key === 'tokenQuota.usedPercent' ? `已用 ${params?.percent}` :
        key === 'tokenQuota.rawUsed' ? `已用 ${params?.used}` :
        key === 'tokenQuota.usedOfTotal' ? `${params?.used} / ${params?.total}` :
          key === 'admin.redeem.userPrefix' ? `User #${params?.id}` :
          key === 'admin.subscriptions.quotaEndsInDaysHours' ? `${key}:${params?.days},${params?.hours}` : key
    })
  }
})

const DataTableStub = {
  props: ['data'],
  template: `
    <div>
      <div v-for="row in data" :key="row.id">
        <slot name="cell-user" :row="row" />
        <slot name="cell-usage" :row="row" />
      </div>
    </div>
  `
}

const RouterLinkStub = defineComponent({
  name: 'RouterLink',
  props: { to: { type: Object, required: true } },
  template: '<a :href="`${to.path}?user_id=${to.query.user_id}`"><slot /></a>'
})

describe('admin subscription users', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    listSubscriptions.mockResolvedValue({
      items: [{
        id: 9,
        user_id: 42,
        group_id: 3,
        status: 'active',
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: null,
        daily_usage_usd: 0,
        weekly_usage_usd: 0,
        monthly_usage_usd: 0,
        daily_window_start: null,
        weekly_window_start: null,
        monthly_window_start: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        user: { email: 'reader@example.com', username: 'Reader' }
      }],
      total: 1,
      pages: 1
    })
    assignSubscription.mockResolvedValue({})
    getAllGroups.mockResolvedValue([])
    listUsers.mockResolvedValue({
      items: [{ id: 42, email: 'reader@example.com' }],
      total: 1,
      pages: 1
    })
    searchUsageUsers.mockResolvedValue([
      { id: 14, email: 'deleted@example.com', deleted: true }
    ])
  })

  const mountView = (attachTo?: HTMLElement) => mount(SubscriptionsView, {
    attachTo,
    global: {
      stubs: {
        AppLayout: { template: '<div><slot /></div>' },
        TablePageLayout: { template: '<div><slot name="filters" /><slot name="table" /></div>' },
        DataTable: DataTableStub,
        RouterLink: RouterLinkStub,
        Pagination: true,
        BaseDialog: {
          props: ['show'],
          template: '<div v-if="show"><slot /><slot name="footer" /></div>'
        },
        ConfirmDialog: true,
        EmptyState: true,
        Select: true,
        GroupBadge: true,
        GroupOptionItem: true,
        Icon: true,
        Teleport: !attachTo
      }
    }
  })

  it.each([
    [658_680_000, '658,680,000'],
    [undefined, '—'],
  ] as const)('shows raw Token usage %s with baseline total and weighted progress', async (raw, label) => {
    listSubscriptions.mockResolvedValueOnce({ items: [{
      id: 9, group_id: 3, user_id: 42, status: 'active', is_token_quota: true,
      token_quota_total: 410_000_000, token_quota_used: 407_542_551.59090966, monthly_usage_tokens: raw,
      group: { name: 'Plan', token_quota: { enabled: true, base_model: 'base', model_multipliers: { flash: 4 } } },
    }], total: 1, pages: 1 })
    const wrapper = mountView()
    await flushPromises()
    const cell = wrapper.get('[data-test=token-quota-summary]')
    expect(Number(cell.get('[role=meter]').attributes('aria-valuenow'))).toBeCloseTo(99.4, 2)
    expect(cell.text()).toContain('已用 99.4%')
    expect(cell.text()).toContain(`${label} / 410,000,000`)
    expect(cell.text()).not.toContain('407,542,551')
    expect(cell.text()).not.toContain('flash')
    const trigger = cell.get('button[aria-label="tokenQuota.usageDetails"]')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    await trigger.trigger('mouseenter')
    const details = cell.get('[role="dialog"]')
    expect(details.findAll('dd').map(item => item.text())).toEqual([
      label, '407,542,551.59', '410,000,000', '2,457,448.41'
    ])
    expect(details.text()).toContain('99.4%')
    await trigger.trigger('mouseleave', { relatedTarget: details.element })
    expect(trigger.attributes('aria-expanded')).toBe('true')
    await details.trigger('mouseleave')
    expect(cell.find('[role="dialog"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('pins one usage panel at a time and closes on toggle, outside click, Escape or close', async () => {
    const items = [9, 10].map(id => ({
      id, group_id: 3, user_id: 42, status: 'active', is_token_quota: true,
      token_quota_total: 100, token_quota_used: 50, monthly_usage_tokens: 100,
    }))
    listSubscriptions.mockResolvedValueOnce({ items, total: 2, pages: 1 })
    const wrapper = mountView(document.body)
    try {
      await flushPromises()
      const [first, second] = wrapper.findAll('button[aria-label="tokenQuota.usageDetails"]')
      const panels = () => document.querySelectorAll('[role="dialog"][aria-label="tokenQuota.usageDetails"]')
      await first.trigger('mouseenter')
      await first.trigger('click')
      await first.trigger('mouseleave')
      expect(panels()).toHaveLength(1)
      await second.trigger('mouseenter')
      expect(second.attributes('aria-expanded')).toBe('false')
      await second.trigger('click')
      expect(first.attributes('aria-expanded')).toBe('false')
      expect(panels()).toHaveLength(1)
      expect(panels()[0].id).toBe(second.attributes('aria-controls'))
      await second.trigger('click')
      expect(panels()).toHaveLength(0)

      await first.trigger('click')
      panels()[0].querySelector('dd')!.click()
      await flushPromises()
      expect(panels()).toHaveLength(1)
      panels()[0].querySelector<HTMLButtonElement>('[aria-label="common.close"]')!.click()
      await flushPromises()
      expect(panels()).toHaveLength(0)
      await first.trigger('click')
      document.body.click()
      await flushPromises()
      expect(panels()).toHaveLength(0)
      await first.trigger('click')
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await flushPromises()
      expect(panels()).toHaveLength(0)
    } finally {
      wrapper.unmount()
    }
  })

  it('shows 89 days 23 hours for the quota of a newly reset 90-day subscription', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-14T04:17:00+08:00'))
    listSubscriptions.mockResolvedValue({
      items: [{
        id: 9, user_id: 42, group_id: 3, status: 'active',
        starts_at: '2026-11-14T03:17:00+08:00',
        expires_at: '2027-02-12T03:17:00+08:00',
        monthly_window_start: '2026-11-14T03:17:00+08:00',
        monthly_usage_usd: 0, monthly_usage_tokens: 0,
        group: { id: 3, name: '90-day plan', monthly_limit_usd: 10000 },
        user: { email: 'reader@example.com', username: 'Reader' }
      }], total: 1, pages: 1
    })
    const wrapper = mountView()
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('admin.subscriptions.quotaEndsInDaysHours:89,23')
      expect(wrapper.text()).not.toContain('admin.subscriptions.quotaEndsInDaysHours:29,23')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('searches current users when assigning a subscription', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountView()
    try {
      await flushPromises()
      await wrapper.findAll('button')
        .find((button) => button.text() === 'admin.subscriptions.assignSubscription')!
        .trigger('click')
      const search = wrapper.get('[data-assign-user-search] input')
      await search.trigger('focus')
      await search.setValue('  example.com  ')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()

      expect(listUsers).toHaveBeenCalledWith(1, 30, {
        search: 'example.com', sort_by: 'email', sort_order: 'asc'
      })
      expect(searchUsageUsers).not.toHaveBeenCalled()
      const picker = wrapper.get('[data-assign-user-search]')
      expect(picker.text()).toContain('reader@example.com')
      expect(picker.text()).not.toContain('deleted@example.com')
      await picker.get('button').trigger('click')
      expect((search.element as HTMLInputElement).value).toBe('reader@example.com')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it.each(['another', ''])('clears the assignment user immediately when input changes to %j', async (keyword) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountView()
    try {
      await flushPromises()
      await wrapper.findAll('button')
        .find((button) => button.text() === 'admin.subscriptions.assignSubscription')!
        .trigger('click')
      const form = wrapper.get('#assign-subscription-form')
      form.getComponent({ name: 'Select' }).vm.$emit('update:modelValue', 3)
      const search = wrapper.get('[data-assign-user-search] input')
      await search.trigger('focus')
      await search.setValue('reader')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      await wrapper.get('[data-assign-user-search] button').trigger('click')

      await search.setValue(keyword)
      await form.trigger('submit')
      await flushPromises()

      expect(assignSubscription).not.toHaveBeenCalled()
      expect(showError).toHaveBeenCalledWith('admin.subscriptions.pleaseSelectUser')
      expect(listUsers).toHaveBeenCalledTimes(1)

      listUsers.mockResolvedValue({ items: [{ id: 84, email: 'another@example.com' }] })
      await search.trigger('focus')
      await search.setValue('another')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      await wrapper.get('[data-assign-user-search] button').trigger('click')
      await form.trigger('submit')
      await flushPromises()

      expect(assignSubscription).toHaveBeenCalledTimes(1)
      expect(assignSubscription).toHaveBeenCalledWith({
        user_id: 84, group_id: 3, validity_days: 30
      })
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('keeps deleted users available when filtering subscription history', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountView()
    try {
      await flushPromises()
      const search = wrapper.get('[data-filter-user-search] input')
      await search.trigger('focus')
      await search.setValue('deleted')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()

      expect(searchUsageUsers).toHaveBeenCalledWith('deleted')
      expect(listUsers).not.toHaveBeenCalled()
      const picker = wrapper.get('[data-filter-user-search]')
      expect(picker.text()).toContain('deleted@example.com')
      await picker.get('button').trigger('click')
      expect(listSubscriptions).toHaveBeenLastCalledWith(
        1, expect.any(Number), expect.objectContaining({ user_id: 14 }), expect.any(Object)
      )
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('renders the user email as a link to that user filtered usage records', async () => {
    const wrapper = mountView()

    await flushPromises()

    const link = wrapper.getComponent(RouterLinkStub)
    expect(link.text()).toBe('reader@example.com')
    expect(link.props('to')).toEqual({ path: '/admin/usage', query: { user_id: 42 } })
  })

  it('uses the user ID label for the usage link when username mode has no username', async () => {
    localStorage.setItem('subscription-user-column-mode', 'username')
    listSubscriptions.mockResolvedValue({
      items: [{
        id: 9,
        user_id: 42,
        group_id: 3,
        status: 'active',
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: null,
        daily_usage_usd: 0,
        weekly_usage_usd: 0,
        monthly_usage_usd: 0,
        daily_window_start: null,
        weekly_window_start: null,
        monthly_window_start: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        user: { email: 'reader@example.com' }
      }],
      total: 1,
      pages: 1
    })

    const wrapper = mountView()
    await flushPromises()

    const link = wrapper.getComponent(RouterLinkStub)
    expect(link.text()).toBe('User #42')
    expect(link.props('to')).toEqual({ path: '/admin/usage', query: { user_id: 42 } })
  })
})
