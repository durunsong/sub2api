import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import SubscriptionsView from '../SubscriptionsView.vue'
import type { UserSubscription } from '@/types'

const push = vi.hoisted(() => vi.fn())
const getMySubscriptions = vi.hoisted(() => vi.fn())
const setAutoReset = vi.hoisted(() => vi.fn())
const consumeResetCard = vi.hoisted(() => vi.fn())
const getResetHistory = vi.hoisted(() => vi.fn().mockResolvedValue({ items: [], total: 0 }))
const showError = vi.hoisted(() => vi.fn())
const showSuccess = vi.hoisted(() => vi.fn())

vi.mock('@/api/subscriptions', () => ({ default: { getMySubscriptions, setAutoReset, consumeResetCard, getResetHistory } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 7 } }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError, showSuccess }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return { ...actual, useI18n: () => ({ t: (key: string, params?: Record<string, number>) => {
    if (!params) return key
    return key + ':' + Object.values(params).join(',')
  } }) }
})

const now = Date.now()
function subscription(overrides: Partial<UserSubscription> = {}): UserSubscription {
  return {
    id: 1, user_id: 7, group_id: 3, status: 'active',
    starts_at: new Date(now - 60 * 60 * 1000).toISOString(),
    expires_at: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
    daily_usage_usd: 5, weekly_usage_usd: 5, monthly_usage_usd: 5,
    daily_usage_tokens: 50, weekly_usage_tokens: 50, monthly_usage_tokens: 50,
    manual_reset_credits: 9, reset_cards: { total: 3, groups: [{ validity_days: 1, count: 2 }, { validity_days: 30, count: 1 }] },
    daily_window_start: null, weekly_window_start: null, monthly_window_start: null,
    created_at: new Date(now).toISOString(), updated_at: new Date(now).toISOString(),
    group: { id: 3, name: 'Plan', description: '', platform: 'openai', daily_limit_usd: 10, weekly_limit_usd: 20, monthly_limit_usd: 30 } as UserSubscription['group'],
    ...overrides,
  }
}

async function mountView(items: UserSubscription[]) {
  getMySubscriptions.mockResolvedValueOnce(items)
  const wrapper = mount(SubscriptionsView, { global: { stubs: { Teleport: true, RechargeCampaignPanel: true, AppLayout: { template: '<div><slot /></div>' }, Icon: true } } })
  await flushPromises()
  expect(wrapper.getComponent({ name: 'RechargeCampaignPanel' }).props('page')).toBe('subscriptions')
  return wrapper
}

function cardButtons(wrapper: Awaited<ReturnType<typeof mountView>>) {
  return wrapper.findAll('button').filter(button => button.text().includes('userSubscriptions.resetCards.action'))
}

describe('SubscriptionsView renewal', () => {
  it.each([
    ['zhipu', '智谱-GLM-月卡-1亿-token', '', 'zhipu'],
    ['openai', 'GLM Plan', '', 'zhipu-glm'],
    ['openai', 'Plan', 'Supports glm models', 'zhipu-glm'],
    ['openai', 'GPT', '', 'openai'],
    ['kiro', 'Plan', '', 'claude'],
    ['anthropic', 'Plan', '', 'claude'],
    ['gemini', 'Plan', '', 'gemini'],
    ['', '', '', 'all'],
  ])('opens the %s / %s category without selecting a group', async (platform, name, description, filter) => {
    const group = platform ? { ...subscription().group!, platform, name, description } : undefined
    const wrapper = await mountView([subscription({ group })])
    await wrapper.findAll('button').find(button => button.text() === 'payment.renewNow')!.trigger('click')
    expect(push).toHaveBeenLastCalledWith({ path: '/purchase', query: { tab: 'subscription', filter } })
    wrapper.unmount()
  })
})

describe('SubscriptionsView reset cards', () => {
  it('separates actual model usage from shared baseline equivalents in two open sections', async () => {
    const wrapper = await mountView([subscription({
      is_token_quota: true, token_quota_total: 410_000_000, token_quota_used: 246_000_000,
      monthly_usage_tokens: 410_000_000, token_usage_by_model: { 'glm-5.3': 82_000_000, 'glm-5.3-flash': 328_000_000 },
      group: { ...subscription().group!, token_quota: { enabled: true, total_tokens: 410_000_000, base_model: 'glm-5.3', model_multipliers: { 'glm-5.3': 1, 'glm-5.3-flash': 2 } } },
    })])
    const card = wrapper.get('[data-test=token-quota-summary]')
    expect(card.get('[role=meter]').attributes('aria-valuenow')).toBe('40')
    expect(card.text()).toContain('tokenQuota.actualUsed410,000,000')
    expect(card.text()).toContain('tokenQuota.baselineDebited246,000,000')
    const [available, actual] = card.findAll('details')
    expect(available.element.open).toBe(true)
    expect(actual.element.open).toBe(true)
    expect(available.findAll('dd').map(el => el.text())).toEqual(['164,000,000', '328,000,000'])
    expect(actual.findAll('dd').map(el => el.text())).toEqual(['82,000,00020%', '328,000,00080%'])
    await available.get('summary').trigger('click')
    expect(available.element.open).toBe(false)
    expect(actual.element.open).toBe(true)
    wrapper.unmount()
  })

  it('keeps retired models and attributes missing history to neither current model', async () => {
    const wrapper = await mountView([subscription({
      is_token_quota: true, token_quota_total: 200, token_quota_used: 60,
      monthly_usage_tokens: 100, token_usage_by_model: { retired: 25, flash: 55 },
      group: { ...subscription().group!, token_quota: { enabled: true, total_tokens: 200, base_model: 'base', model_multipliers: { base: 1, flash: 2 } } },
    })])
    const [available, actual] = wrapper.findAll('details')
    expect(available.text()).not.toContain('retired')
    expect(actual.findAll('dt').map(el => el.text())).toEqual(['retired', 'flash 2×', 'tokenQuota.unallocated'])
    expect(actual.findAll('dd').map(el => el.text())).toEqual(['2525%', '5555%', '2020%'])
    expect(actual.text()).toContain('tokenQuota.incompleteUsage')
    wrapper.unmount()
  })

  it.each([
    [0, undefined, 'tokenQuota.noUsage'],
    [10, { flash: 11 }, 'tokenQuota.usageUnavailable'],
    [undefined, undefined, 'tokenQuota.usageUnavailable'],
  ] as const)('does not infer model usage when the raw total is %s', async (raw, usage, message) => {
    const wrapper = await mountView([subscription({
      is_token_quota: true, token_quota_total: 100, monthly_usage_tokens: raw, token_usage_by_model: usage,
    })])
    const actual = wrapper.get('details')
    expect(actual.text()).toContain(message)
    expect(actual.find('dd').exists()).toBe(false)
    expect(wrapper.text()).toContain(`tokenQuota.actualUsed${raw ?? '—'}`)
    wrapper.unmount()
  })

  it('shows permanent normalized quota and model equivalents without reset actions or USD limits', async () => {
    const wrapper = await mountView([subscription({
      is_token_quota: true, token_quota_total: 100_000_000, token_quota_used: 80_000_000, token_quota_remaining: 20_000_000,
      group: { ...subscription().group!, token_quota: { enabled: true, total_tokens: 100_000_000, base_model: 'base', model_multipliers: { base: 1, flash: 4 } } },
    })])
    expect(wrapper.text()).toContain('tokenQuota.permanent')
    expect(wrapper.text()).toContain('20,000,000')
    expect(wrapper.text()).toContain('80,000,000')
    expect(wrapper.get('[role=meter]').attributes('aria-valuenow')).toBe('20')
    await wrapper.findAll('button').find(button => button.text() === 'tokenQuota.buyMore')!.trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/purchase', query: { tab: 'subscription', filter: 'permanent' } })
    const details = wrapper.get('details')
    expect(details.element.open).toBe(true)
    expect(details.text()).toContain('flash')
    expect(wrapper.text()).not.toContain('$')
    expect(wrapper.find('[role=switch]').exists()).toBe(false)
    expect(wrapper.find('[data-test=reset-history]').exists()).toBe(false)
    expect(wrapper.find('[data-test=reset-cards]').exists()).toBe(false)
    expect(wrapper.find('[data-test=reset-card-notice]').exists()).toBe(false)
  })

  it.each([
    [410_000_000, 86_919, '99.98%'],
    [100, 100, '0%'],
    [100, 120, '0%'],
    [0, 0, '—'],
    [1_000_000, 999_999, '<0.01%'],
  ] as const)('handles remaining quota for total %i and used %i', async (total, used, expected) => {
    const wrapper = await mountView([subscription({ is_token_quota: true, token_quota_total: total, token_quota_used: used })])
    expect(wrapper.get('[data-test=token-quota-summary]').text()).toContain(expected)
    expect(wrapper.find('[role=meter]').exists()).toBe(total > 0)
    expect(wrapper.get('details').text()).toContain('tokenQuota.usageUnavailable')
    wrapper.unmount()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    getMySubscriptions.mockReset()
    consumeResetCard.mockReset()
    setAutoReset.mockReset()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  it('explains automatic reset and leaves the switch off when cancelled', async () => {
    const wrapper = await mountView([subscription()])
    const toggle = wrapper.get('[role=switch]')
    await toggle.trigger('click')
    expect(setAutoReset).not.toHaveBeenCalled()
    expect(toggle.attributes('aria-checked')).toBe('false')
    const dialog = wrapper.get('[role=dialog]')
    expect(dialog.text()).toContain('userSubscriptions.autoReset.confirmMessage:Plan')
    expect(dialog.text()).toContain('userSubscriptions.autoReset.confirmImpact')
    await dialog.findAll('button').find(button => button.text() === 'common.cancel')!.trigger('click')
    expect(wrapper.find('[role=dialog]').exists()).toBe(false)
    expect(setAutoReset).not.toHaveBeenCalled()
    expect(toggle.attributes('aria-checked')).toBe('false')
    wrapper.unmount()
  })

  it('enables only the confirmed subscription after saving, then disables directly without losing cards', async () => {
    const wrapper = await mountView([subscription(), subscription({ id: 2 })])
    const [first, toggle] = wrapper.findAll('[role=switch]')
    let resolveSave!: (value: UserSubscription) => void
    setAutoReset.mockReturnValueOnce(new Promise<UserSubscription>(resolve => { resolveSave = resolve }))
    await toggle.trigger('click')
    const confirm = wrapper.get('[role=dialog]').findAll('button').find(button => button.text() === 'userSubscriptions.autoReset.confirmAction')!
    await confirm.trigger('click')
    await toggle.trigger('click')
    expect(setAutoReset).toHaveBeenCalledTimes(1)
    expect(setAutoReset).toHaveBeenCalledWith(2, true)
    expect(toggle.attributes('disabled')).toBeDefined()
    expect(toggle.attributes('aria-checked')).toBe('false')

    const saved = subscription({ id: 2, auto_reset_enabled: true, reset_cards: { total: 0, groups: [] } })
    resolveSave(saved)
    await flushPromises()
    expect(first.attributes('aria-checked')).toBe('false')
    expect(toggle.attributes('aria-checked')).toBe('true')
    expect(wrapper.findAll('[data-test=reset-cards]')).toHaveLength(2)

    setAutoReset.mockResolvedValueOnce({ ...saved, auto_reset_enabled: false })
    await toggle.trigger('click')
    await flushPromises()
    expect(wrapper.find('[role=dialog]').exists()).toBe(false)
    expect(setAutoReset).toHaveBeenLastCalledWith(2, false)
    expect(toggle.attributes('aria-checked')).toBe('false')
    expect(wrapper.get('[data-test=reset-card-notice]').text()).toContain('userSubscriptions.resetCards.notice:6')
    expect(consumeResetCard).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps the previous automatic reset setting and permits retry after a save error', async () => {
    const wrapper = await mountView([subscription({ auto_reset_enabled: true })])
    setAutoReset.mockRejectedValueOnce({ message: 'Save rejected' })
    const toggle = wrapper.get('[role=switch]')
    await toggle.trigger('click')
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('Save rejected')
    expect(toggle.attributes('aria-checked')).toBe('true')
    expect(toggle.attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('renders the full 90-day quota countdown after consuming a card', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-14T04:17:00+08:00'))
    const updated = subscription({
      starts_at: '2026-11-14T03:17:00+08:00', expires_at: '2027-02-12T03:17:00+08:00',
      monthly_window_start: '2026-11-14T03:17:00+08:00',
      monthly_usage_usd: 0, monthly_usage_tokens: 0, reset_cards: { total: 0, groups: [] },
    })
    consumeResetCard.mockResolvedValueOnce(updated)
    const wrapper = await mountView([subscription({ reset_cards: { total: 1, groups: [{ validity_days: 90, count: 1 }] } })])
    try {
      await cardButtons(wrapper)[0].trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('userSubscriptions.quotaEndsIn:userSubscriptions.durationDaysHours:89,23')
      expect(wrapper.text()).not.toContain('userSubscriptions.durationDaysHours:29,23')
      expect(wrapper.find('[data-test=reset-cards]').exists()).toBe(false)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('shows the benefit bar after the header and hides it when total is zero', async () => {
    const wrapper = await mountView([subscription()])
    expect(wrapper.text()).toContain('userSubscriptions.resetCards.title:3')
    expect(wrapper.text()).toContain('userSubscriptions.resetCards.permanent')
    expect(wrapper.get('[data-test=reset-card-notice]').text()).toContain('userSubscriptions.resetCards.notice:3')
    expect(cardButtons(wrapper).map(button => button.text())).toEqual([
      'userSubscriptions.resetCards.action:1,2',
      'userSubscriptions.resetCards.action:30,1',
    ])
    const autoReset = wrapper.get('[data-test=auto-reset-setting]')
    expect(autoReset.element.previousElementSibling?.textContent).toContain('Plan')
    expect(wrapper.get('[data-test=reset-cards]').element.previousElementSibling).toBe(autoReset.element)
    expect(wrapper.find('[data-test=reset-cards]').element.nextElementSibling?.textContent).toContain('userSubscriptions.expires')

    const hidden = await mountView([subscription({ reset_cards: { total: 0, groups: [] } })])
    expect(hidden.find('[data-test=reset-cards]').exists()).toBe(false)
    expect(hidden.find('[data-test=reset-card-notice]').exists()).toBe(false)
    expect(hidden.text()).not.toContain('userSubscriptions.manualReset')
  })

  it.each([
    ['active', false], ['expired', false], ['suspended', true], ['revoked', true],
  ] as const)('sets all card buttons disabled for %s subscriptions', async (status, disabled) => {
    const wrapper = await mountView([subscription({ status })])
    expect(cardButtons(wrapper).every(button => (button.attributes('disabled') !== undefined) === disabled)).toBe(true)
  })

  it('confirms the full reset impact, disables the subscription, and replaces the complete response', async () => {
    const updated = subscription({
      starts_at: '2026-08-16T00:00:00Z', expires_at: '2026-09-15T00:00:00Z',
      daily_usage_usd: 0, weekly_usage_usd: 0, monthly_usage_usd: 0,
      daily_usage_tokens: 0, weekly_usage_tokens: 0, monthly_usage_tokens: 0,
      reset_cards: { total: 2, groups: [{ validity_days: 1, count: 2 }] }, group: undefined,
    })
    let resolveConsume!: (value: UserSubscription) => void
    consumeResetCard.mockReturnValue(new Promise<UserSubscription>(resolve => { resolveConsume = resolve }))
    const wrapper = await mountView([subscription()])
    const buttons = cardButtons(wrapper)
    await buttons[1].trigger('click')
    await buttons[0].trigger('click')

    expect(window.confirm).toHaveBeenCalledWith('userSubscriptions.resetCards.confirm:30')
    expect(consumeResetCard).toHaveBeenCalledTimes(1)
    expect(consumeResetCard).toHaveBeenCalledWith(1, 30, expect.stringMatching(/^[A-Za-z0-9._:-]{8,128}$/))
    expect(cardButtons(wrapper).every(button => button.attributes('disabled') !== undefined)).toBe(true)
    expect(buttons[1].text()).toBe('userSubscriptions.resetCards.processing')

    resolveConsume(updated)
    await flushPromises()
    const rendered = (wrapper.vm as unknown as { subscriptions: UserSubscription[] }).subscriptions[0]
    expect(rendered).toEqual(updated)
    expect(wrapper.get('[data-test=reset-card-notice]').text()).toContain('userSubscriptions.resetCards.notice:2')
    expect(wrapper.text()).not.toContain('Plan')
    expect(showSuccess).toHaveBeenCalledWith('userSubscriptions.resetCards.success:30')
  })

  it('counts cards on expired subscriptions and does not use the legacy counter', async () => {
    const wrapper = await mountView([
      subscription(),
      subscription({ id: 2, status: 'expired', reset_cards: { total: 2, groups: [{ validity_days: 7, count: 2 }] } }),
      subscription({ id: 3, manual_reset_credits: 99, reset_cards: undefined }),
    ])
    expect(wrapper.get('[data-test=reset-card-notice]').text()).toContain('userSubscriptions.resetCards.notice:5')
  })

  it('keeps the backend error and silently refreshes after failure', async () => {
    consumeResetCard.mockRejectedValueOnce({ message: 'server consume rejected' })
    const wrapper = await mountView([subscription()])
    let resolveRefresh!: (value: UserSubscription[]) => void
    getMySubscriptions.mockReturnValueOnce(new Promise<UserSubscription[]>(resolve => { resolveRefresh = resolve }))
    await cardButtons(wrapper)[0].trigger('click')
    await flushPromises()

    expect(getMySubscriptions).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Plan')
    expect(wrapper.find('[data-test=reset-cards]').exists()).toBe(true)

    resolveRefresh([subscription({ reset_cards: { total: 0, groups: [] } })])
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('server consume rejected')
    expect(wrapper.find('[data-test=reset-cards]').exists()).toBe(false)
  })

  it('does not overwrite the original error when silent refresh fails', async () => {
    consumeResetCard.mockRejectedValueOnce({ message: 'original consume error' })
    const wrapper = await mountView([subscription()])
    getMySubscriptions.mockRejectedValueOnce(new Error('refresh failed'))
    await cardButtons(wrapper)[0].trigger('click')
    await flushPromises()
    expect(showError).toHaveBeenCalledTimes(1)
    expect(showError).toHaveBeenCalledWith('original consume error')
  })
})

describe('SubscriptionsView reset history', () => {
  it('opens history for subscriptions even when they have no cards', async () => {
    const wrapper = await mountView([subscription({ reset_cards: { total: 0, groups: [] } })])
    await wrapper.get('[data-test=reset-history]').trigger('click')
    await flushPromises()
    expect(getResetHistory).toHaveBeenLastCalledWith(1, 1, 20, expect.any(AbortSignal))
    const dialog = wrapper.getComponent({ name: 'SubscriptionResetHistoryDialog' })
    expect(dialog.props('subscriptionId')).toBe(1)
    dialog.vm.$emit('close')
    await flushPromises()
    expect(dialog.props('subscriptionId')).toBeNull()
    wrapper.unmount()
  })
})
