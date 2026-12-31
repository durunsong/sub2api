import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import RedeemView from '../RedeemView.vue'

const { redeem, getHistory, refreshUser, fetchActiveSubscriptions, showError, showWarning, showSuccess } = vi.hoisted(() => ({
  redeem: vi.fn(),
  getHistory: vi.fn(),
  refreshUser: vi.fn(),
  fetchActiveSubscriptions: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
  showSuccess: vi.fn(),
}))

vi.mock('@/api', () => ({
  redeemAPI: { redeem, getHistory },
  authAPI: { getPublicSettings: vi.fn().mockResolvedValue({}) },
}))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ user: { balance: 10, concurrency: 2 }, refreshUser }),
}))
vi.mock('@/stores/subscriptions', () => ({
  useSubscriptionStore: () => ({ fetchActiveSubscriptions }),
}))
vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ showError, showWarning, showSuccess }),
}))
vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return { ...actual, useI18n: () => ({ t: (key: string) => key }) }
})

async function submitCode() {
  const wrapper = mount(RedeemView, {
    global: { stubs: { RechargeCampaignPanel: true, AppLayout: { template: '<div><slot /></div>' }, Icon: true } },
  })
  await flushPromises()
  await wrapper.get('textarea#code').setValue(' REDEEM-CODE ')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(wrapper.getComponent({ name: 'RechargeCampaignPanel' }).props('page')).toBe('redeem')
  return wrapper
}

describe('RedeemView refresh after redemption', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    redeem.mockResolvedValue({ type: 'balance', value: 20, message: 'Code applied' })
    getHistory.mockResolvedValue({ items: [], total: 0 })
    refreshUser.mockResolvedValue({ balance: 30, concurrency: 2 })
    fetchActiveSubscriptions.mockResolvedValue([])
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows permanent token redemption and history without the compatibility term', async () => {
    const item = { id: 1, code: 'TOKEN-CODE', type: 'subscription', value: 60_000_000, validity_days: 30, used_at: '2026-11-30T00:00:00Z', group: { id: 42, name: 'Token pack', token_quota: { enabled: true, total_tokens: 100_000_000, base_model: 'base', model_multipliers: { base: 1, flash: 4 } } } }
    redeem.mockResolvedValue(item)
    getHistory.mockResolvedValue({ items: [item], total: 1 })
    const wrapper = await submitCode()
    expect(wrapper.text()).toContain('tokenQuota.permanent')
    expect(wrapper.text()).toContain('tokenQuota.redeemHint')
    expect(wrapper.text()).toContain('60,000,000')
    expect(wrapper.text()).not.toContain('100,000,000')
    expect(wrapper.text()).not.toContain('redeem.subscriptionDays')
    expect(wrapper.text()).not.toContain('30redeem.days')
    wrapper.unmount()
  })

  it('shows reset card redemption in the subscription history format', async () => {
    const item = { id: 1, code: 'RESET-CARD', type: 'reset_card', value: 0, validity_days: 14, used_at: '2026-11-30T00:00:00Z', group: { id: 42, name: 'Term pack' } }
    redeem.mockResolvedValue({ ...item, message: 'Reset card applied' })
    getHistory.mockResolvedValue({ items: [item], total: 1 })
    const wrapper = await submitCode()
    expect(wrapper.text()).toContain('redeem.resetCardAssigned')
    expect(wrapper.text()).toContain('14redeem.days')
    expect(fetchActiveSubscriptions).toHaveBeenCalledWith(true)
    wrapper.unmount()
  })

  it('keeps fixed-term redemption days for legacy subscription codes', async () => {
    const item = { id: 1, code: 'TERM-CODE', type: 'subscription', value: 30, validity_days: 30, used_at: '2026-11-30T00:00:00Z', group: { id: 42, name: 'Term pack' } }
    redeem.mockResolvedValue({ ...item, message: 'Code applied' })
    getHistory.mockResolvedValue({ items: [item], total: 1 })
    const wrapper = await submitCode()
    expect(wrapper.text()).toContain('redeem.subscriptionDays')
    expect(wrapper.text()).toContain('30redeem.days')
    expect(wrapper.text()).not.toContain('tokenQuota.permanent')
    wrapper.unmount()
  })

  it.each(['balance', 'concurrency', 'subscription'])(
    'keeps a successful %s redemption when profile refresh fails', async (type) => {
      redeem.mockResolvedValue({ type, value: 20, message: 'Code applied' })
      refreshUser.mockRejectedValue({ status: 503, message: 'Service unavailable' })
      getHistory.mockResolvedValueOnce({ items: [], total: 0 }).mockResolvedValueOnce({ total: 1, items: [{
        id: 1, code: 'REDEEM-CODE', type, value: 20, used_at: '2026-03-08T00:00:00Z',
      }] })

      const wrapper = await submitCode()

      expect(redeem).toHaveBeenCalledWith('REDEEM-CODE')
      expect(showError).not.toHaveBeenCalled()
      expect(showWarning).toHaveBeenCalledWith('redeem.userRefreshFailed')
      expect(showSuccess).toHaveBeenCalledWith('redeem.codeRedeemSuccess')
      expect(wrapper.text()).toContain('Code applied')
      expect(wrapper.text()).not.toContain('redeem.failedToRedeem')
      expect((wrapper.get('textarea#code').element as HTMLTextAreaElement).value).toBe('')
      expect((wrapper.get('textarea#code').element as HTMLTextAreaElement).disabled).toBe(false)
      expect(getHistory).toHaveBeenCalledTimes(2)
      expect(wrapper.text()).toContain('REDEEM-C...')
      if (type === 'subscription') {
        expect(fetchActiveSubscriptions).toHaveBeenCalledWith(true)
      } else {
        expect(fetchActiveSubscriptions).not.toHaveBeenCalled()
      }
      wrapper.unmount()
    }
  )

  it('pages on the server, changes size, and resets page and total after redeeming', async () => {
    getHistory.mockResolvedValue({ items: [], total: 101 })
    const wrapper = mount(RedeemView, {
      global: { stubs: { RechargeCampaignPanel: true, AppLayout: { template: '<div><slot /></div>' }, Icon: true } },
    })
    await flushPromises()
    const button = (text: string) => wrapper.findAll('button').find(b => b.text() === text)!
    expect(getHistory).toHaveBeenLastCalledWith(1, 20)
    expect(button('pagination.previous').attributes('disabled')).toBeDefined()
    await button('pagination.next').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(2, 20)
    await button('pagination.previous').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(1, 20)
    expect(wrapper.findAll('select option').map(o => o.text())).toEqual(['20', '50', '100'])
    await wrapper.get('select').setValue('50')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(1, 50)
    await wrapper.get('select').setValue('100')
    await flushPromises()
    await button('pagination.next').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(2, 100)
    expect(button('pagination.next').attributes('disabled')).toBeDefined()
    getHistory.mockResolvedValue({ items: [], total: 102 })
    await wrapper.get('textarea#code').setValue('NEW-CODE')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(1, 100)
    expect(wrapper.text()).toContain('102')
    expect(button('pagination.previous').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('restores the loaded size and keeps rows and navigation usable after a size request fails', async () => {
    const item = { id: 1, code: 'OLD-ROWS', type: 'balance', value: 20, used_at: '2026-03-08T00:00:00Z' }
    getHistory.mockResolvedValue({ items: [item], total: 61 })
    const wrapper = mount(RedeemView, {
      global: { stubs: { RechargeCampaignPanel: true, AppLayout: { template: '<div><slot /></div>' }, Icon: true } },
    })
    await flushPromises()
    const button = (text: string) => wrapper.findAll('button').find(b => b.text() === text)!
    await button('pagination.next').trigger('click')
    await flushPromises()
    let rejectRequest!: (error: Error) => void
    getHistory.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectRequest = reject }))
    await wrapper.get('select').setValue('50')
    expect(getHistory).toHaveBeenLastCalledWith(1, 50)
    expect(button('pagination.next').attributes('disabled')).toBeDefined()
    rejectRequest(new Error('Network error'))
    await flushPromises()
    expect(wrapper.get('select').element.value).toBe('20')
    expect(wrapper.text()).toContain('OLD-ROWS')
    expect(wrapper.text()).toContain('61')
    expect(button('pagination.previous').attributes('disabled')).toBeUndefined()
    expect(button('pagination.next').attributes('disabled')).toBeUndefined()
    expect(showError).toHaveBeenCalledWith('redeem.historyLoadFailed')
    await button('pagination.next').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(3, 20)
    await wrapper.get('select').setValue('50')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(1, 50)
    expect(wrapper.get('select').element.value).toBe('50')
    expect(button('pagination.previous').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it.each(['success', 'failure'])('ignores a stale history %s after a newer size request succeeds', async (outcome) => {
    let resolveOld!: (value: unknown) => void
    let rejectOld!: (error: Error) => void
    getHistory.mockImplementationOnce(() => new Promise((resolve, reject) => {
      resolveOld = resolve
      rejectOld = reject
    }))
    const wrapper = mount(RedeemView, {
      global: { stubs: { RechargeCampaignPanel: true, AppLayout: { template: '<div><slot /></div>' }, Icon: true } },
    })
    getHistory.mockResolvedValue({ items: [{
      id: 2, code: 'NEW-ROWS', type: 'balance', value: 30, used_at: '2026-03-08T00:00:00Z',
    }], total: 61 })
    // Force overlapping requests to exercise responses arriving out of order.
    await wrapper.get('select').setValue('50')
    await flushPromises()
    const button = (text: string) => wrapper.findAll('button').find(b => b.text() === text)!
    await button('pagination.next').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(2, 50)
    if (outcome === 'success') {
      resolveOld({ items: [], total: 0 })
    } else {
      rejectOld(new Error('Stale network error'))
    }
    await flushPromises()
    expect(wrapper.get('select').element.value).toBe('50')
    expect(wrapper.text()).toContain('NEW-ROWS')
    expect(wrapper.text()).toContain('61')
    expect(button('pagination.previous').attributes('disabled')).toBeUndefined()
    expect(button('pagination.next').attributes('disabled')).toBeDefined()
    expect(wrapper.get('select').attributes('disabled')).toBeUndefined()
    expect(showError).not.toHaveBeenCalled()
    await button('pagination.previous').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(1, 50)
    wrapper.unmount()
  })

  it('disables both paging buttons for empty history', async () => {
    const wrapper = await submitCode()
    for (const button of wrapper.findAll('button').filter(b => b.text().startsWith('pagination.'))) {
      expect(button.attributes('disabled')).toBeDefined()
    }
    wrapper.unmount()
  })

  it('finishes normally without a warning when profile refresh succeeds', async () => {
    const wrapper = await submitCode()

    expect(refreshUser).toHaveBeenCalledOnce()
    expect(showWarning).not.toHaveBeenCalled()
    expect(showError).not.toHaveBeenCalled()
    expect(showSuccess).toHaveBeenCalledWith('redeem.codeRedeemSuccess')
    expect((wrapper.get('textarea#code').element as HTMLTextAreaElement).value).toBe('')
    wrapper.unmount()
  })

  it('preserves the existing subscription refresh warning after successful redemption', async () => {
    redeem.mockResolvedValue({ type: 'subscription', value: 20, message: 'Code applied' })
    fetchActiveSubscriptions.mockRejectedValue(new Error('Network Error'))
    const wrapper = await submitCode()

    expect(showWarning).toHaveBeenCalledWith('redeem.subscriptionRefreshFailed')
    expect(showError).not.toHaveBeenCalled()
    expect(showSuccess).toHaveBeenCalledWith('redeem.codeRedeemSuccess')
    expect(getHistory).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('keeps the code and reports failure when the redemption request itself fails', async () => {
    redeem.mockRejectedValue({ response: { data: { detail: 'Invalid code' } } })
    const wrapper = await submitCode()

    expect(showError).toHaveBeenCalledWith('redeem.redeemFailed')
    expect(wrapper.text()).toContain('Invalid code')
    expect(wrapper.text()).not.toContain('Code applied')
    expect((wrapper.get('textarea#code').element as HTMLTextAreaElement).value).toBe(' REDEEM-CODE ')
    expect(refreshUser).not.toHaveBeenCalled()
    expect(fetchActiveSubscriptions).not.toHaveBeenCalled()
    expect(getHistory).toHaveBeenCalledOnce()
    expect(showSuccess).not.toHaveBeenCalled()
    expect(showWarning).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  async function mountRedeem() {
    const wrapper = mount(RedeemView, {
      global: { stubs: { RechargeCampaignPanel: true, AppLayout: { template: '<div><slot /></div>' }, Icon: true } },
    })
    await flushPromises()
    return wrapper
  }

  it('redeems each pasted code once and leaves only the failed code for retry', async () => {
    redeem.mockImplementation(async (code: string) => {
      if (code === 'BAD') return Promise.reject({ response: { data: { detail: 'Invalid code' } } })
      if (code === 'SUB') return { type: 'subscription', value: 30, message: 'sub ok', group_name: 'Pro', validity_days: 30 }
      return { type: 'balance', value: 5, message: `ok ${code}`, new_balance: 15 }
    })
    const wrapper = await mountRedeem()
    await wrapper.get('textarea#code').setValue('GOOD\nBAD\nGOOD\nSUB')
    expect(wrapper.text()).toContain('redeem.recognizedCount')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(redeem.mock.calls.map((call) => call[0])).toEqual(['GOOD', 'BAD', 'SUB'])
    expect(wrapper.text()).toContain('ok GOOD')
    expect(wrapper.text()).toContain('Invalid code')
    expect(wrapper.text()).toContain('sub ok')
    expect((wrapper.get('textarea#code').element as HTMLTextAreaElement).value).toBe('BAD')
    expect(refreshUser).toHaveBeenCalledOnce()
    expect(fetchActiveSubscriptions).toHaveBeenCalledWith(true)
    expect(getHistory).toHaveBeenCalledTimes(2)
    expect(showWarning).toHaveBeenCalledWith('redeem.batchPartialSuccess')
    expect(showSuccess).not.toHaveBeenCalled()
    expect(showError).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('stops after a rate limit and keeps the unsent codes', async () => {
    redeem
      .mockResolvedValueOnce({ type: 'balance', value: 1, message: 'ok first' })
      .mockRejectedValueOnce({ status: 429, reason: 'REDEEM_RATE_LIMITED', message: 'too many failed attempts' })
    const wrapper = await mountRedeem()
    await wrapper.get('textarea#code').setValue('OK1\nBAD\nLATER')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(redeem.mock.calls.map((call) => call[0])).toEqual(['OK1', 'BAD'])
    expect(wrapper.text()).toContain('too many failed attempts')
    expect(wrapper.text()).toContain('redeem.batchStopped')
    expect(wrapper.text()).toContain('redeem.notAttempted')
    expect((wrapper.get('textarea#code').element as HTMLTextAreaElement).value).toBe('BAD\nLATER')
    expect(showWarning).toHaveBeenCalledWith('redeem.batchPartialSuccess')
    expect(refreshUser).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('clears the box when every pasted code succeeds', async () => {
    const wrapper = await mountRedeem()
    await wrapper.get('textarea#code').setValue('A B')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(redeem).toHaveBeenCalledTimes(2)
    expect((wrapper.get('textarea#code').element as HTMLTextAreaElement).value).toBe('')
    expect(showSuccess).toHaveBeenCalledWith('redeem.batchAllSuccess')
    expect(wrapper.text()).toContain('Code applied')
    wrapper.unmount()
  })

  it('does not call the API when more than 50 codes are pasted', async () => {
    const codes = Array.from({ length: 51 }, (_, index) => `CODE${String(index).padStart(3, '0')}`)
    const wrapper = await mountRedeem()
    await wrapper.get('textarea#code').setValue(codes.join('\n'))
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(redeem).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalledWith('redeem.tooManyCodes')
    expect((wrapper.get('textarea#code').element as HTMLTextAreaElement).value).toBe(codes.join('\n'))
    wrapper.unmount()
  })
})
