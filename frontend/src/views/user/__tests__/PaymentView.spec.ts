import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import PaymentView from '../PaymentView.vue'
import { PAYMENT_RECOVERY_STORAGE_KEY } from '@/components/payment/paymentFlow'
import { formatPaymentAmount } from '@/components/payment/currency'
import AmountInput from '@/components/payment/AmountInput.vue'
import SubscriptionPlanCard from '@/components/payment/SubscriptionPlanCard.vue'
import { userFacingPlatformText } from '@/utils/platformColors'
import en from '@/i18n/locales/en'
import zh from '@/i18n/locales/zh'
import type { CheckoutInfoResponse, MethodLimit, SubscriptionPlan } from '@/types/payment'

const routeState = vi.hoisted(() => ({
  name: 'PurchaseSubscription',
  path: '/purchase',
  query: {} as Record<string, unknown>,
}))

const routeStateOverride = vi.hoisted(() => ({ value: null as typeof routeState | null }))
const routerReplace = vi.hoisted(() => vi.fn())
const routerPush = vi.hoisted(() => vi.fn())
const routerResolve = vi.hoisted(() => vi.fn(() => ({ href: '/payment/stripe?mock=1' })))
const createOrder = vi.hoisted(() => vi.fn())
const refreshUser = vi.hoisted(() => vi.fn())
const fetchActiveSubscriptions = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const showError = vi.hoisted(() => vi.fn())
const showInfo = vi.hoisted(() => vi.fn())
const showWarning = vi.hoisted(() => vi.fn())
const getCheckoutInfo = vi.hoisted(() => vi.fn())
const bridgeInvoke = vi.hoisted(() => vi.fn())
const translate = vi.hoisted(() =>
  vi.fn(
    (key: string) =>
      ({
        'payment.durationFilter.day': '天卡',
        'payment.durationFilter.week': '周卡',
        'payment.durationFilter.oneMonth': '1月卡',
        'payment.durationFilter.threeMonths': '3月卡',
      })[key] || key
  )
)
// Public settings live in a reactive holder so tests can flip feature flags after mount
// and exercise the watchers that react to them.
const appStoreState = vi.hoisted(() => ({
  setPublicSettings: (_value: Record<string, unknown> | undefined) => {},
}))

vi.mock('vue-router', async () => {
  const actual = await vi.importActual<typeof import('vue-router')>('vue-router')
  return {
    ...actual,
    useRoute: () => routeStateOverride.value ?? routeState,
    useRouter: () => ({
      replace: routerReplace,
      push: routerPush,
      resolve: routerResolve,
    }),
  }
})

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: translate,
    }),
  }
})

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    user: {
      username: 'demo-user',
      balance: 0,
    },
    refreshUser,
  }),
}))

vi.mock('@/stores/payment', () => ({
  usePaymentStore: () => ({
    createOrder,
  }),
}))

vi.mock('@/stores/subscriptions', () => ({
  useSubscriptionStore: () => ({
    activeSubscriptions: [],
    fetchActiveSubscriptions,
  }),
}))

vi.mock('@/stores', async () => {
  const { reactive } = await import('vue')
  const state = reactive({ cachedPublicSettings: undefined as Record<string, unknown> | undefined })
  appStoreState.setPublicSettings = (value) => {
    state.cachedPublicSettings = value
  }
  return {
    useAppStore: () => ({
      showError,
      showInfo,
      showWarning,
      get cachedPublicSettings() {
        return state.cachedPublicSettings
      },
    }),
  }
})

vi.mock('@/api/payment', () => ({
  paymentAPI: {
    getCheckoutInfo,
  },
}))

vi.mock('@/utils/device', () => ({
  isMobileDevice: () => true,
}))

function checkoutInfoFixture(overrides: Partial<CheckoutInfoResponse> = {}) {
  const wxpayMethod: MethodLimit = {
    daily_limit: 0,
    daily_used: 0,
    daily_remaining: 0,
    single_min: 0,
    single_max: 0,
    fee_rate: 0,
    available: true,
  }
  const data: CheckoutInfoResponse = {
    methods: {
      wxpay: wxpayMethod,
    },
    global_min: 0,
    global_max: 0,
    plans: [],
    balance_disabled: false,
    balance_recharge_multiplier: 1,
    subscription_usd_to_cny_rate: 0,
    recharge_fee_rate: 0,
    help_text: '',
    help_image_url: '',
    stripe_publishable_key: '',
  }

  return {
    data: { ...data, ...overrides },
  }
}

function checkoutInfoWithPlansFixture(options: {
  checkout?: Partial<CheckoutInfoResponse>
  method?: Partial<MethodLimit>
  plan?: Partial<SubscriptionPlan>
} = {}) {
  const base = checkoutInfoFixture(options.checkout).data
  const plan: SubscriptionPlan = {
    id: 7,
    group_id: 3,
    name: 'Starter',
    description: '',
    price: 128,
    original_price: 0,
    validity_days: 30,
    validity_unit: 'day',
    rate_multiplier: 1,
    daily_limit_usd: null,
    weekly_limit_usd: null,
    monthly_limit_usd: null,
    features: [],
    group_platform: 'openai',
    sort_order: 1,
    for_sale: true,
    group_name: 'OpenAI',
    ...options.plan,
  }

  return {
    data: {
      ...base,
      methods: {
        ...base.methods,
        wxpay: {
          ...base.methods.wxpay,
          ...options.method,
        },
      },
      plans: [plan],
    },
  }
}

function jsapiOrderFixture(resumeToken: string) {
  return {
    order_id: 123,
    amount: 88,
    pay_amount: 88,
    fee_rate: 0,
    expires_at: '2099-01-01T00:10:00.000Z',
    payment_type: 'wxpay',
    out_trade_no: 'sub2_jsapi_123',
    result_type: 'jsapi_ready' as const,
    resume_token: resumeToken,
    jsapi: {
      appId: 'wx123',
      timeStamp: '1712345678',
      nonceStr: 'nonce',
      package: 'prepay_id=wx123',
      signType: 'RSA',
      paySign: 'signed',
    },
  }
}

function oauthOrderFixture() {
  return {
    order_id: 456,
    amount: 128,
    pay_amount: 128,
    fee_rate: 0,
    expires_at: '2099-01-01T00:10:00.000Z',
    payment_type: 'wxpay',
    result_type: 'oauth_required' as const,
    oauth: {
      authorize_url: '/api/v1/auth/oauth/wechat/payment/start?payment_type=wxpay&redirect=%2Fpurchase%3Ffrom%3Dwechat',
      appid: 'wx123',
      scope: 'snsapi_base',
      redirect_url: '/auth/wechat/payment/callback',
    },
  }
}

async function mountSubscriptionConfirm(options: Parameters<typeof checkoutInfoWithPlansFixture>[0] = {}) {
  vi.useRealTimers()
  routeState.path = '/purchase'
  routeState.query = {
    tab: 'subscription',
    group: '3',
  }
  routerReplace.mockReset().mockResolvedValue(undefined)
  routerPush.mockReset().mockResolvedValue(undefined)
  routerResolve.mockClear()
  createOrder.mockReset()
  refreshUser.mockReset()
  fetchActiveSubscriptions.mockReset().mockResolvedValue(undefined)
  showError.mockReset()
  showInfo.mockReset()
  showWarning.mockReset()
  getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoWithPlansFixture(options))
  bridgeInvoke.mockReset()
  window.localStorage.clear()
  ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = undefined

  const wrapper = shallowMount(PaymentView, {
    global: {
      stubs: {
        AppLayout: {
          template: '<div><slot /></div>',
        },
        Teleport: true,
        Transition: false,
      },
    },
  })
  await flushPromises()
  await flushPromises()
  return wrapper
}

function catalogRouter() {
  return createRouter({ history: createMemoryHistory(), routes: [{ name: 'PurchaseSubscription', path: '/purchase', component: PaymentView }] })
}

async function mountSubscriptionList(plans: SubscriptionPlan[], query: Record<string, string> = { tab: 'subscription' }, router = catalogRouter(), path = '/purchase') {
  vi.useRealTimers()
  await router.push({ path, query })
  routeStateOverride.value = { name: 'PurchaseSubscription', path, get query() { return router.currentRoute.value.query } }
  routerReplace.mockReset().mockImplementation(router.replace)
  routerPush.mockReset().mockImplementation(router.push)
  routerResolve.mockClear()
  createOrder.mockReset()
  refreshUser.mockReset()
  fetchActiveSubscriptions.mockReset().mockResolvedValue(undefined)
  showError.mockReset()
  showInfo.mockReset()
  showWarning.mockReset()
  getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture({ plans }))
  bridgeInvoke.mockReset()
  window.localStorage.clear()
  ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = undefined

  const wrapper = shallowMount(PaymentView, {
    global: {
      stubs: {
        AppLayout: {
          template: '<div><slot /></div>',
        },
        SubscriptionPlanCard: {
          props: ['plan'],
          template: '<div class="plan-card">{{ displayName }}</div>',
          setup(props: { plan: SubscriptionPlan }) { return { displayName: userFacingPlatformText(props.plan.name) } },
        },
        Teleport: true,
        Transition: false,
      },
    },
  })
  await flushPromises()
  await flushPromises()
  routeStateOverride.value = null
  return wrapper
}

describe('PaymentView subscription filters', () => {
  it('keeps the tabs and content in the same full-width layout when switching to recharge', async () => {
    const wrapper = await mountSubscriptionList(checkoutInfoWithPlansFixture().data.plans)
    const layout = '.mx-auto.max-w-7xl.space-y-6'
    expect(wrapper.get(layout).find('.plan-card').exists()).toBe(true)
    await wrapper.get(`${layout} button[aria-pressed="false"]`).trigger('click')
    await flushPromises()
    expect(wrapper.get(`${layout} button[aria-pressed="true"]`).text()).toBe('payment.tabTopUp')
    expect(wrapper.find(`${layout} [role="status"]`).exists()).toBe(true)
    wrapper.unmount()
  })

  it.each([{ tab: 'subscription', filter: 'permanent' }, { tab: 'subscription', group: '100' }])('lands on all permanent plans from %o', async query => {
    const base = checkoutInfoWithPlansFixture().data.plans[0]
    const quota = { enabled: true, total_tokens: 100, base_model: 'base', model_multipliers: { base: 1 } }
    const plans = [base, ...[100, 101].map(group => ({ ...base, id: group, group_id: group, name: `Pack ${group}`, token_quota: quota }))]
    const wrapper = await mountSubscriptionList(plans, { ...query, source: 'guide' } as Record<string, string>)
    expect(wrapper.findAll('.plan-card').map(card => card.text())).toEqual(['Pack 100', 'Pack 101'])
    await wrapper.findAll('button').find(button => button.text() === '1月卡')!.trigger('click')
    await flushPromises()
    expect(routerPush.mock.lastCall?.[0].query).toEqual({ tab: 'subscription', filter: 'oneMonth', source: 'guide' })
    await wrapper.findAll('button').find(button => button.text() === 'payment.tabTopUp')!.trigger('click')
    await flushPromises()
    expect(routerPush.mock.lastCall?.[0].query).toEqual({ tab: 'recharge', source: 'guide' })
    expect(createOrder).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps the permanent catalog shareable when all token packs are off sale', async () => {
    const router = catalogRouter()
    const wrapper = await mountSubscriptionList(checkoutInfoWithPlansFixture().data.plans, { tab: 'subscription', filter: 'permanent' }, router)
    expect(wrapper.findAll('.plan-card')).toHaveLength(0)
    expect(wrapper.text()).toContain('tokenQuota.noPacksOnSale')
    await wrapper.findAll('button').find(button => button.text() === 'payment.tabSubscribe')!.trigger('click')
    await flushPromises()
    expect(routerPush).not.toHaveBeenCalled()
    expect(router.currentRoute.value.query.filter).toBe('permanent')
    wrapper.unmount()
  })

  it('cleans the recovery token while preserving ordinary group renewal', async () => {
    const router = catalogRouter()
    const wrapper = await mountSubscriptionList(checkoutInfoWithPlansFixture().data.plans, { tab: 'subscription', group: '3', resume_token: 'fixture' }, router)
    expect(router.currentRoute.value.query).toEqual({ tab: 'subscription', group: '3' })
    expect(wrapper.findAll('.plan-card')).toHaveLength(0)
    wrapper.unmount()
  })

  it('normalizes a trailing-slash purchase link after consuming the recovery token', async () => {
    const router = catalogRouter()
    const wrapper = await mountSubscriptionList([], { tab: 'subscription', filter: 'retired', resume_token: 'fixture', source: 'guide' }, router, '/purchase/')
    expect(router.currentRoute.value.query).toEqual({ tab: 'subscription', filter: 'all', source: 'guide' })
    wrapper.unmount()
  })

  it('restores the visible catalog on history navigation and normalizes stale filters', async () => {
    const base = checkoutInfoWithPlansFixture().data.plans[0]
    const router = catalogRouter()
    const wrapper = await mountSubscriptionList([base, { ...base, name: 'Week', id: 77, validity_days: 7 }], { tab: 'subscription', filter: 'retired' }, router)
    expect(router.currentRoute.value.query.filter).toBe('all')
    await wrapper.findAll('button').find(button => button.text() === '周卡')!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.filter).toBe('week')
    expect(wrapper.findAll('.plan-card').map(card => card.text())).toEqual(['Week'])
    router.back()
    await flushPromises()
    expect(wrapper.findAll('.plan-card')).toHaveLength(2)
    router.forward()
    await flushPromises()
    expect(wrapper.findAll('.plan-card')).toHaveLength(1)
    wrapper.unmount()
  })

  it('separates permanent token plans from duration filters and shows permanent purchase confirmation', async () => {
    const basePlan = checkoutInfoWithPlansFixture().data.plans[0]
    const tokenPlan: SubscriptionPlan = { ...basePlan, id: 2, name: 'Permanent pack', token_quota: { enabled: true, total_tokens: 100_000_000, base_model: 'base', model_multipliers: { base: 1, flash: 4 } } }
    const wrapper = await mountSubscriptionList([{ ...basePlan, name: 'Monthly plan' }, tokenPlan])
    await wrapper.findAll('button').find(button => button.text() === '1月卡')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Monthly plan')
    expect(wrapper.text()).not.toContain('Permanent pack')
    await wrapper.findAll('button').find(button => button.text() === 'tokenQuota.permanent')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Permanent pack')
    expect(wrapper.text()).not.toContain('Monthly plan')
    wrapper.getComponent(SubscriptionPlanCard).vm.$emit('select', tokenPlan)
    await flushPromises()
    expect(wrapper.text()).toContain('tokenQuota.permanent')
    expect(wrapper.text()).not.toContain('payment.planCard.unlimited')
    wrapper.unmount()
  })

  it.each([
    ['openai', 'OpenAI', 'openai'],
    ['kiro', 'Claude', 'claude'],
    ['anthropic', 'Claude', 'claude'],
    ['gemini', 'Gemini', 'gemini'],
    ['zhipu', 'Zhipu', 'zhipu'],
    ['openai', 'GLM Plan', 'zhipu-glm'],
  ])('keeps permanent %s / %s packs out of platform filters', async (platform, groupName, filter) => {
    const base = checkoutInfoWithPlansFixture().data.plans[0]
    const regular = { ...base, id: 1, name: 'Regular plan', group_platform: platform, group_name: groupName }
    const quota = { enabled: true, total_tokens: 410_000_000, base_model: 'base', model_multipliers: { base: 1 } }
    const disabled = { ...regular, id: 2, name: 'Disabled token quota', token_quota: { ...quota, enabled: false } }
    const permanent = { ...regular, id: 3, name: 'Permanent pack', token_quota: quota }
    const router = catalogRouter()
    const wrapper = await mountSubscriptionList([regular, disabled, permanent], { tab: 'subscription', filter }, router)
    try {
      expect(router.currentRoute.value.query.filter).toBe(filter)
      expect(wrapper.findAll('.plan-card').map(card => card.text())).toEqual(['Regular plan', 'Disabled token quota'])
      await wrapper.findAll('button').find(button => button.text() === 'tokenQuota.permanent')!.trigger('click')
      await flushPromises()
      expect(wrapper.findAll('.plan-card').map(card => card.text())).toEqual(['Permanent pack'])
      await wrapper.findAll('button').find(button => button.text() === 'common.all')!.trigger('click')
      await flushPromises()
      expect(wrapper.findAll('.plan-card').map(card => card.text())).toEqual(['Regular plan', 'Disabled token quota', 'Permanent pack'])
    } finally {
      wrapper.unmount()
    }
  })

  it('does not offer empty platform tabs when only permanent packs are sold', async () => {
    const base = checkoutInfoWithPlansFixture().data.plans[0]
    const tokenQuota = { enabled: true, total_tokens: 100, base_model: 'base', model_multipliers: { base: 1 } }
    const plans = ['openai', 'kiro', 'anthropic', 'gemini', 'zhipu'].map((platform, index) => ({
      ...base, id: index + 1, name: `Pack ${index}`, group_platform: platform, token_quota: tokenQuota,
    }))
    plans.push({ ...plans[0], id: 6, name: 'GLM pack' })
    const router = catalogRouter()
    const wrapper = await mountSubscriptionList(plans, { tab: 'subscription', filter: 'openai' }, router)
    try {
      const labels = wrapper.findAll('button').map(button => button.text())
      expect(labels).toContain('tokenQuota.permanent')
      expect(labels).not.toContain('OpenAI(ChatGPT-Pro 50x)')
      expect(labels).not.toContain('Claude Max')
      expect(labels).not.toContain('Gemini Ultra')
      expect(labels).not.toContain('Zhipu GLM')
      expect(labels).not.toContain('智谱-GLM Plan MAX')
      expect(router.currentRoute.value.query.filter).toBe('all')
      expect(wrapper.findAll('.plan-card')).toHaveLength(6)
    } finally {
      wrapper.unmount()
    }
  })

  it('shows custom labels and switches between platform and duration filters', async () => {
    const basePlan = checkoutInfoWithPlansFixture().data.plans[0]
    const plans: SubscriptionPlan[] = [
      { ...basePlan, id: 1, name: 'Claude Day', group_platform: 'kiro', validity_days: 3 },
      { ...basePlan, id: 2, name: 'Claude Week', group_platform: 'kiro', validity_days: 7 },
      { ...basePlan, id: 3, name: 'Anthropic One Month', group_platform: 'anthropic', validity_days: 30 },
      { ...basePlan, id: 4, name: 'OpenAI Week', group_platform: 'openai', validity_days: 7 },
      { ...basePlan, id: 5, name: 'OpenAI Three Months', group_platform: 'openai', validity_days: 90 },
      { ...basePlan, id: 6, name: 'OpenAI Long', group_platform: 'openai', validity_days: 40 },
      { ...basePlan, id: 7, name: '智普套餐', description: '支持 GLM Coding', group_name: '智普编程套餐', group_platform: 'openai', validity_days: 30 },
    ]

    const wrapper = await mountSubscriptionList(plans)
    const filterLabels = wrapper.findAll('button').map(button => button.text())

    expect(wrapper.text()).toContain('智谱-GLM Plan MAX')
    expect(filterLabels.indexOf('智谱-GLM Plan MAX')).toBeLessThan(filterLabels.indexOf('Claude Max'))
    expect(filterLabels.indexOf('Claude Max')).toBeLessThan(filterLabels.indexOf('OpenAI(ChatGPT-Pro 50x)'))
    expect(filterLabels.filter(label => label === 'Claude Max')).toHaveLength(1)
    expect(wrapper.text()).toContain('Claude Max')
    expect(wrapper.text()).not.toContain('Claude(GLM coding Max)')
    expect(wrapper.text()).toContain('OpenAI(ChatGPT-Pro 50x)')
    expect(wrapper.text()).toContain('天卡')
    expect(wrapper.text()).toContain('周卡')
    expect(wrapper.text()).toContain('1月卡')
    expect(wrapper.text()).toContain('3月卡')

    await wrapper.findAll('button').find(button => button.text() === '周卡')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Claude Week')
    expect(wrapper.text()).toContain('OpenAI Week')
    expect(wrapper.text()).not.toContain('Claude Day')
    expect(wrapper.text()).not.toContain('Anthropic One Month')
    expect(wrapper.text()).not.toContain('OpenAI Three Months')
    expect(wrapper.text()).not.toContain('OpenAI Long')

    await wrapper.findAll('button').find(button => button.text() === '智谱-GLM Plan MAX')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('智谱套餐')
    expect(wrapper.text()).not.toContain('OpenAI Week')
    expect(wrapper.text()).not.toContain('Claude Day')

    await wrapper.findAll('button').find(button => button.text() === 'OpenAI(ChatGPT-Pro 50x)')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('OpenAI Week')
    expect(wrapper.text()).not.toContain('智谱套餐')

    await wrapper.findAll('button').find(button => button.text() === '3月卡')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('OpenAI Three Months')
    expect(wrapper.text()).not.toContain('Anthropic One Month')
    expect(wrapper.text()).not.toContain('OpenAI Week')

    await wrapper.findAll('button').find(button => button.text() === 'Claude Max')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Claude Week')
    expect(wrapper.text()).toContain('Claude Day')
    expect(wrapper.text()).toContain('Anthropic One Month')
    expect(wrapper.text()).not.toContain('OpenAI Week')
    expect(wrapper.text()).not.toContain('OpenAI Three Months')
  })

  it('filters plans by plural validity_unit values from checkout info', async () => {
    const basePlan = checkoutInfoWithPlansFixture().data.plans[0]
    const plans: SubscriptionPlan[] = [
      { ...basePlan, id: 1, name: 'Claude Day', group_platform: 'kiro', validity_days: 1, validity_unit: 'days' },
      { ...basePlan, id: 2, name: 'OpenAI Week', group_platform: 'openai', validity_days: 1, validity_unit: 'weeks' },
      { ...basePlan, id: 3, name: 'OpenAI One Month', group_platform: 'openai', validity_days: 1, validity_unit: 'months' },
      { ...basePlan, id: 4, name: 'OpenAI Three Months', group_platform: 'openai', validity_days: 3, validity_unit: 'months' },
    ]

    const wrapper = await mountSubscriptionList(plans)

    await wrapper.findAll('button').find(button => button.text() === '1月卡')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('OpenAI One Month')
    expect(wrapper.text()).not.toContain('OpenAI Three Months')
    expect(wrapper.text()).not.toContain('Claude Day')
    expect(wrapper.text()).not.toContain('OpenAI Week')

    await wrapper.findAll('button').find(button => button.text() === '3月卡')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('OpenAI Three Months')
    expect(wrapper.text()).not.toContain('OpenAI One Month')
    expect(wrapper.text()).not.toContain('OpenAI Week')

    await wrapper.findAll('button').find(button => button.text() === 'OpenAI(ChatGPT-Pro 50x)')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('OpenAI Week')
    expect(wrapper.text()).toContain('OpenAI One Month')
    expect(wrapper.text()).toContain('OpenAI Three Months')
    expect(wrapper.text()).not.toContain('Claude Day')
    expect(wrapper.text()).toContain('周卡')
    expect(wrapper.text()).toContain('1月卡')
    expect(wrapper.text()).toContain('3月卡')

    await wrapper.findAll('button').find(button => button.text() === 'Claude Max')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Claude Day')
    expect(wrapper.text()).not.toContain('OpenAI Week')
    expect(wrapper.text()).not.toContain('OpenAI One Month')
    expect(wrapper.text()).not.toContain('OpenAI Three Months')
    expect(wrapper.text()).toContain('天卡')
  })
  it('recognizes GLM in group name, plan name, or description case-insensitively', async () => {
    const basePlan = checkoutInfoWithPlansFixture().data.plans[0]
    const plans: SubscriptionPlan[] = [
      { ...basePlan, id: 1, name: 'Group match', group_name: 'GLM Plan', group_platform: 'openai' },
      { ...basePlan, id: 2, name: 'glm coding', group_name: 'Other', group_platform: 'openai' },
      { ...basePlan, id: 3, name: 'Description match', group_name: 'Other', description: 'Supports GlM models', group_platform: 'openai' },
      { ...basePlan, id: 4, name: 'OpenAI Plan', group_name: 'Codex', description: 'GPT models', group_platform: 'openai' },
      { ...basePlan, id: 5, name: 'Anthropic GLM Plan', group_name: 'Anthropic', group_platform: 'anthropic' },
    ]

    const wrapper = await mountSubscriptionList(plans)

    await wrapper.findAll('button').find(button => button.text() === '智谱-GLM Plan MAX')?.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.plan-card').map(card => card.text())).toEqual([
      'Group match',
      'glm coding',
      'Description match',
    ])

    await wrapper.findAll('button').find(button => button.text() === 'OpenAI(ChatGPT-Pro 50x)')?.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.plan-card').map(card => card.text())).toEqual(['OpenAI Plan'])
  })
})

async function mountSubscriptionPlanList(planCount: number) {
  vi.useRealTimers()
  routeState.path = '/purchase'
  routeState.query = { tab: 'subscription' }
  routerReplace.mockReset().mockResolvedValue(undefined)
  routerPush.mockReset().mockResolvedValue(undefined)
  routerResolve.mockClear()
  createOrder.mockReset()
  refreshUser.mockReset()
  fetchActiveSubscriptions.mockReset().mockResolvedValue(undefined)
  showError.mockReset()
  showInfo.mockReset()
  showWarning.mockReset()
  const basePlan = checkoutInfoWithPlansFixture().data.plans[0]
  const plans = Array.from({ length: planCount }, (_, index) => ({
    ...basePlan,
    id: index + 1,
    name: `Plan ${index + 1}`,
  }))
  getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture({ plans }))
  bridgeInvoke.mockReset()
  window.localStorage.clear()
  ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = undefined

  const wrapper = shallowMount(PaymentView, {
    global: {
      stubs: {
        AppLayout: {
          template: '<div><slot /></div>',
        },
        Teleport: true,
        Transition: false,
      },
    },
  })
  await flushPromises()
  await flushPromises()
  return wrapper
}

describe('PaymentView help text', () => {
  beforeEach(() => {
    vi.useRealTimers()
    routeState.path = '/purchase'
    routeState.query = {}
    createOrder.mockReset()
    window.localStorage.clear()
  })

  async function mountHelp(help_text: string, help_image_url = '') {
    getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture({ help_text, help_image_url }))
    const wrapper = shallowMount(PaymentView, {
      global: {
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    return wrapper
  }

  it('opens recharge help by default and lets the user collapse and reopen it', async () => {
    routeState.query = { tab: 'recharge' }
    const wrapper = await mountHelp('Recharge instructions')
    const help = wrapper.get('details')
    expect(help.element.open).toBe(true)
    await help.get('summary').trigger('click')
    expect(help.element.open).toBe(false)
    await help.get('summary').trigger('click')
    expect(help.element.open).toBe(true)
  })

  it('renders headings, emphasis, links, and lists in payment help without starting checkout', async () => {
    const wrapper = await mountHelp('## Recharge help\n\n**Read first**\n\n- [Contact support](https://example.com/help)')
    const help = wrapper.get('.markdown-body')
    expect(help.get('h2').text()).toBe('Recharge help')
    expect(help.get('strong').text()).toBe('Read first')
    expect(help.get('li a').attributes('href')).toBe('https://example.com/help')
    expect(createOrder).not.toHaveBeenCalled()
  })

  it('removes scripts, event handlers, and unsafe URLs from rendered help', async () => {
    const wrapper = await mountHelp([
      '<script>alert(1)</script>',
      '<img src="https://example.com/help.png" onerror="alert(1)">',
      '[Unsafe](javascript:alert%281%29)',
      '[Support](https://example.com/help)',
    ].join('\n\n'))
    const help = wrapper.get('.markdown-body')
    expect(help.find('script').exists()).toBe(false)
    expect(help.get('img').attributes('onerror')).toBeUndefined()
    expect(help.findAll('a').map(link => link.attributes('href'))).toEqual([undefined, 'https://example.com/help'])
  })

  it('keeps plain-text soft line breaks and the separate help image preview', async () => {
    const wrapper = await mountHelp('First line\nSecond line', 'https://example.com/help.png')
    const help = wrapper.get('.markdown-body')
    expect(help.get('p').text()).toBe('First line\nSecond line')
    expect(help.find('br').exists()).toBe(false)
    await wrapper.get('img').trigger('click')
    expect(wrapper.findAll('img')).toHaveLength(2)
    expect(wrapper.findAll('img')[1].attributes('src')).toBe('https://example.com/help.png')
  })

  it('keeps image-only help without an empty Markdown container', async () => {
    const wrapper = await mountHelp('', 'https://example.com/help.png')
    expect(wrapper.find('.markdown-body').exists()).toBe(false)
    expect(wrapper.get('img').attributes('src')).toBe('https://example.com/help.png')
  })
})

describe('PaymentView subscription plan grid', () => {
  it('keeps a usable grid and purchase actions when ResizeObserver is unavailable', async () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const wrapper = await mountSubscriptionPlanList(3)
    try {
      const cards = wrapper.findAllComponents(SubscriptionPlanCard)
      const grid = cards[0].element.closest('.grid') as HTMLElement
      expect(grid.style.height).toBe('')
      expect(Array.from(grid.children).every(item => (item as HTMLElement).style.position === '')).toBe(true)
      cards[0].vm.$emit('select', cards[0].props('plan'))
      await flushPromises()
      expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
      expect(wrapper.text()).toContain('Plan 1')
      expect(createOrder).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
      vi.unstubAllGlobals()
    }
  })

  function mockLayoutFrames() {
    const pending = new Map<number, FrameRequestCallback>()
    let id = 0
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      pending.set(++id, callback)
      return id
    })
    vi.stubGlobal('cancelAnimationFrame', (frame: number) => pending.delete(frame))
    return {
      pending,
      flush() {
        const callbacks = [...pending.values()]
        pending.clear()
        callbacks.forEach(callback => callback(0))
      },
    }
  }

  it('fills the shortest column without changing plan order and reflows when sizes change', async () => {
    let resize: () => void = () => {}
    const disconnect = vi.fn()
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resize = callback }
      observe() {}
      disconnect = disconnect
    })
    const frames = mockLayoutFrames()
    const flushFrame = frames.flush
    const wrapper = await mountSubscriptionPlanList(6)
    try {
      const cards = wrapper.findAllComponents(SubscriptionPlanCard)
      const grid = cards[0].element.closest('.grid') as HTMLElement
      const items = Array.from(grid.children) as HTMLElement[]
      let columns = '300px 300px 300px'
      const heights = [400, 500, 100, 100, 250, 120]
      const nativeStyle = window.getComputedStyle
      vi.spyOn(window, 'getComputedStyle').mockImplementation(element => element === grid
        ? { gridTemplateColumns: columns, columnGap: '16px', rowGap: '16px' } as CSSStyleDeclaration
        : nativeStyle(element))
      Object.defineProperty(grid, 'clientWidth', { configurable: true, value: 932 })
      items.forEach((item, index) => Object.defineProperty(item, 'offsetHeight', { configurable: true, get: () => heights[index] }))

      resize()
      flushFrame()
      expect(items.map(item => item.style.top)).toEqual(['0px', '0px', '0px', '116px', '232px', '416px'])
      expect(items.map(item => item.style.left)).toEqual(['0px', '316px', '632px', '632px', '632px', '0px'])
      expect(grid.style.height).toBe('536px')
      expect(wrapper.findAllComponents(SubscriptionPlanCard).map(card => card.props('plan').id)).toEqual([1, 2, 3, 4, 5, 6])

      columns = '458px 458px'
      resize()
      flushFrame()
      expect(items.map(item => item.style.top)).toEqual(['0px', '0px', '416px', '516px', '532px', '632px'])
      expect(grid.style.height).toBe('782px')

      columns = '932px'
      heights[0] = 420
      resize()
      flushFrame()
      expect(items.map(item => item.style.top)).toEqual(['0px', '436px', '952px', '1068px', '1184px', '1450px'])
      expect(grid.style.height).toBe('1570px')

      Object.defineProperty(grid, 'clientWidth', { configurable: true, value: 0 })
      heights[0] = 440
      resize()
      flushFrame()
      expect(grid.style.height).toBe('1570px')
      Object.defineProperty(grid, 'clientWidth', { configurable: true, value: 932 })
      resize()
      flushFrame()
      expect(grid.style.height).toBe('1590px')

      resize()
      wrapper.unmount()
      expect(frames.pending.size).toBe(0)
      expect(disconnect).toHaveBeenCalled()
    } finally {
      wrapper.unmount()
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  })

  it('moves the surviving filtered card to the top and restores the original catalog', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    const flushFrame = mockLayoutFrames().flush
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(932)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100)
    const nativeStyle = window.getComputedStyle
    vi.spyOn(window, 'getComputedStyle').mockImplementation(element => element.classList.contains('grid')
      ? { gridTemplateColumns: element.children.length > 2 ? '300px 300px 300px' : '458px 458px', columnGap: '16px', rowGap: '16px' } as CSSStyleDeclaration
      : nativeStyle(element))
    const base = checkoutInfoWithPlansFixture().data.plans[0]
    const wrapper = await mountSubscriptionList([
      { ...base, id: 1, name: 'First' },
      { ...base, id: 2, name: 'Second' },
      { ...base, id: 3, name: 'Gemini', group_platform: 'gemini' },
    ])
    try {
      flushFrame()
      expect((wrapper.findAll('.plan-card')[2].element.parentElement as HTMLElement).style.left).toBe('632px')
      await wrapper.findAll('button').find(button => button.text() === 'Gemini Ultra')!.trigger('click')
      await flushPromises()
      flushFrame()
      expect(wrapper.findAll('.plan-card').map(card => card.text())).toEqual(['Gemini'])
      const surviving = wrapper.get('.plan-card').element.parentElement as HTMLElement
      expect(surviving.style.top).toBe('0px')
      expect(surviving.style.left).toBe('0px')
      expect(surviving.style.width).toBe('458px')
      expect((surviving.parentElement as HTMLElement).style.height).toBe('100px')

      await wrapper.findAll('button').find(button => button.text() === 'common.all')!.trigger('click')
      await flushPromises()
      flushFrame()
      expect(wrapper.findAll('.plan-card').map(card => card.text())).toEqual(['First', 'Second', 'Gemini'])
      expect((wrapper.findAll('.plan-card')[2].element.parentElement as HTMLElement).style.left).toBe('632px')
    } finally {
      wrapper.unmount()
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  })


  it('enables summary cards in the purchase catalog and preserves plan order', async () => {
    const wrapper = await mountSubscriptionPlanList(3)
    const cards = wrapper.findAllComponents(SubscriptionPlanCard)
    expect(cards.map(card => card.props('summary'))).toEqual([true, true, true])
    expect(cards.map(card => card.props('plan').id)).toEqual([1, 2, 3])
    wrapper.unmount()
  })

  it.each([3, 4, 6])('keeps %i plans on the existing mobile/tablet/desktop grid', async (planCount) => {
    const wrapper = await mountSubscriptionPlanList(planCount)
    const cards = wrapper.findAllComponents(SubscriptionPlanCard)

    expect(cards).toHaveLength(planCount)
    // Fork 购买页网格：<=2 列用 lg:grid-cols-2；更多套餐用 md/xl 断点
    expect([...(cards[0].element.closest('.grid')?.classList ?? [])]).toEqual(expect.arrayContaining([
      'grid',
      'grid-cols-1',
      'md:grid-cols-2',
      'xl:grid-cols-3',
    ]))
  })
})

describe('PaymentView recharge rate preview', () => {
  it('uses the selected payment method currency in both locale templates', async () => {
    translate.mockClear()
    routeState.path = '/purchase'
    routeState.query = {}
    getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture({
      balance_recharge_multiplier: 0.5,
      methods: {
        stripe: {
          ...checkoutInfoFixture().data.methods.wxpay,
          currency: 'USD',
        },
      },
    }))

    const wrapper = shallowMount(PaymentView, {
      global: {
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    wrapper.getComponent(AmountInput).vm.$emit('update:modelValue', 10)
    await flushPromises()

    expect(translate).toHaveBeenCalledWith('payment.rechargeRatePreview', {
      currency: 'USD',
      usd: '0.50',
    })
    expect(en.payment.rechargeRatePreview).toBe('Current rate: 1 {currency} = {usd} USD')
    expect(zh.payment.rechargeRatePreview).toBe('当前倍率：1 {currency} = {usd} USD')
  })
})

describe('PaymentView subscription confirmation amounts', () => {
  it('shows Claude Max instead of the internal Anthropic platform name in the selected plan badge', async () => {
    const wrapper = await mountSubscriptionConfirm({
      plan: {
        group_platform: 'anthropic',
      },
    })

    expect(wrapper.text()).toContain('Claude Max')
    expect(wrapper.text()).not.toContain('Anthropic')
  })
  it.each([
    { field: 'name', value: 'GLM Coding Plan' },
    { field: 'group_name', value: '智普 GLM' },
    { field: 'description', value: 'Supports GLM models' },
  ] as const)('shows GLM instead of OpenAI when selected plan $field contains GLM', async ({ field, value }) => {
    const wrapper = await mountSubscriptionConfirm({
      plan: {
        group_platform: 'openai',
        [field]: value,
      },
    })

    expect(wrapper.text()).toContain('GLM')
    expect(wrapper.text()).not.toContain('OpenAI')
  })


  it('shows converted CNY pay amount using the subscription rate, not the balance multiplier', async () => {
    const wrapper = await mountSubscriptionConfirm({
      checkout: {
        balance_recharge_multiplier: 0.14,
        subscription_usd_to_cny_rate: 7.15,
      },
      method: {
        currency: 'CNY',
      },
      plan: {
        price: 9.99,
        original_price: 12.99,
      },
    })

    const text = wrapper.text()
    const convertedPrice = formatPaymentAmount(71.43, 'CNY')
    const convertedOriginalPrice = formatPaymentAmount(92.88, 'CNY')

    expect(text).toContain(convertedPrice)
    expect(text).toContain(convertedOriginalPrice)
    expect(text).not.toContain(formatPaymentAmount(9.99, 'CNY'))
    // 换算必须使用订阅汇率（×7.15），而不是余额倍率（÷0.14 = 71.36）
    expect(text).not.toContain(formatPaymentAmount(71.36, 'CNY'))
    expect(wrapper.findAll('button').some(button => button.text().includes(convertedPrice))).toBe(true)
  })

  it('keeps plan price when the subscription rate is not configured or payment currency is not CNY', async () => {
    // opt-in 回归锁：即使余额倍率已配置，未配置订阅汇率时 CNY 订阅仍按 price 直付
    const cnyWrapper = await mountSubscriptionConfirm({
      checkout: {
        balance_recharge_multiplier: 0.14,
        subscription_usd_to_cny_rate: 0,
      },
      method: {
        currency: 'CNY',
      },
      plan: {
        price: 7.99,
      },
    })

    expect(cnyWrapper.text()).toContain(formatPaymentAmount(7.99, 'CNY'))
    expect(cnyWrapper.text()).not.toContain(formatPaymentAmount(57.07, 'CNY'))
    expect(cnyWrapper.text()).not.toContain(formatPaymentAmount(57.13, 'CNY'))

    const usdWrapper = await mountSubscriptionConfirm({
      checkout: {
        subscription_usd_to_cny_rate: 7.15,
      },
      method: {
        currency: 'USD',
      },
      plan: {
        price: 7.99,
        original_price: 9.99,
      },
    })

    expect(usdWrapper.text()).toContain(formatPaymentAmount(7.99, 'USD'))
    expect(usdWrapper.text()).toContain(formatPaymentAmount(9.99, 'USD'))
  })

  it('adds fee rate after CNY rate conversion to match backend pay_amount', async () => {
    const wrapper = await mountSubscriptionConfirm({
      checkout: {
        subscription_usd_to_cny_rate: 7.15,
        recharge_fee_rate: 2.5,
      },
      method: {
        currency: 'CNY',
      },
      plan: {
        price: 9.99,
      },
    })

    const text = wrapper.text()
    const convertedPrice = formatPaymentAmount(71.43, 'CNY')
    const fee = formatPaymentAmount(1.79, 'CNY')
    const total = formatPaymentAmount(73.22, 'CNY')

    expect(text).toContain(convertedPrice)
    expect(text).toContain(fee)
    expect(text).toContain(total)
    expect(wrapper.findAll('button').some(button => button.text().includes(total))).toBe(true)
  })
})

describe('PaymentView payment recovery', () => {
  beforeEach(() => {
    vi.useRealTimers()
    routeState.path = '/purchase'
    routeState.query = {}
    routerReplace.mockReset().mockResolvedValue(undefined)
    routerPush.mockReset().mockResolvedValue(undefined)
    routerResolve.mockClear()
    createOrder.mockReset()
    refreshUser.mockReset()
    fetchActiveSubscriptions.mockReset().mockResolvedValue(undefined)
    showError.mockReset()
    showInfo.mockReset()
    showWarning.mockReset()
    bridgeInvoke.mockReset()
    window.localStorage.clear()
    ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = undefined
  })

  it('restores a custom EasyPay method as the selected payment method', async () => {
    getCheckoutInfo.mockResolvedValue(checkoutInfoFixture({
      methods: {
        wxpay: checkoutInfoFixture().data.methods.wxpay,
        ldc: {
          daily_limit: 0,
          daily_used: 0,
          daily_remaining: 0,
          single_min: 0,
          single_max: 0,
          fee_rate: 0,
          available: true,
          display_name: 'LDC Pay',
        },
      },
    }))
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({
      orderId: 888,
      amount: 66,
      qrCode: 'ldc-qr',
      expiresAt: '2099-01-01T00:10:00.000Z',
      paymentType: 'ldc',
      payUrl: 'https://pay.example.com/ldc',
      outTradeNo: 'sub2_ldc_888',
      clientSecret: '',
      intentId: '',
      currency: '',
      countryCode: '',
      paymentEnv: '',
      payAmount: 66,
      orderType: 'balance',
      paymentMode: 'popup',
      resumeToken: '',
      createdAt: Date.now(),
    }))

    const wrapper = shallowMount(PaymentView, {
      global: {
        stubs: {
          AppLayout: {
            template: '<div><slot /></div>',
          },
          PaymentStatusPanel: {
            template: '<button data-test="payment-done" @click="$emit(\'done\')" />',
          },
          PaymentMethodSelector: {
            props: ['selected'],
            template: '<div data-test="method-selector">{{ selected }}</div>',
          },
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()
    await wrapper.find('[data-test="payment-done"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="method-selector"]').text()).toBe('ldc')
  })
})

describe('PaymentView WeChat JSAPI flow', () => {
  beforeEach(() => {
    routeState.path = '/purchase'
    routeState.query = {
      wechat_resume: '1',
      wechat_resume_token: 'resume-token-123',
    }
    routerReplace.mockReset().mockResolvedValue(undefined)
    routerPush.mockReset().mockResolvedValue(undefined)
    routerResolve.mockClear()
    createOrder.mockReset()
    refreshUser.mockReset()
    fetchActiveSubscriptions.mockReset().mockResolvedValue(undefined)
    showError.mockReset()
    showInfo.mockReset()
    showWarning.mockReset()
    getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture())
    bridgeInvoke.mockReset()
    window.localStorage.clear()
    ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = {
      invoke: bridgeInvoke,
    }
  })

  it('resets payment state and redirects to /payment/result after JSAPI reports success', async () => {
    createOrder.mockResolvedValue(jsapiOrderFixture('resume-token-123'))
    bridgeInvoke.mockImplementation((_action, _payload, callback) => {
      callback({ err_msg: 'get_brand_wcpay_request:ok' })
    })

    shallowMount(PaymentView, {
      global: {
        stubs: {
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()

    expect(routerReplace).toHaveBeenCalledWith({ path: '/purchase', query: {} })
    expect(routerPush).toHaveBeenCalledWith({
      path: '/payment/result',
      query: {
        order_id: '123',
        out_trade_no: 'sub2_jsapi_123',
        resume_token: 'resume-token-123',
      },
    })
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it('resets payment state when JSAPI reports cancellation', async () => {
    createOrder.mockResolvedValue(jsapiOrderFixture('resume-token-cancel'))
    bridgeInvoke.mockImplementation((_action, _payload, callback) => {
      callback({ err_msg: 'get_brand_wcpay_request:cancel' })
    })

    shallowMount(PaymentView, {
      global: {
        stubs: {
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()

    expect(showInfo).toHaveBeenCalledWith('payment.qr.cancelled')
    expect(routerPush).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it('clears stale recovery state when JSAPI never becomes available', async () => {
    vi.useFakeTimers()
    createOrder.mockResolvedValue(jsapiOrderFixture('resume-token-missing-bridge'))
    ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = undefined

    const wrapper = shallowMount(PaymentView, {
      global: {
        stubs: {
          Teleport: true,
          Transition: false,
        },
      },
    })

    await flushPromises()
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    await flushPromises()

    expect(showError).toHaveBeenCalledWith(
      'payment.errors.wechatJsapiUnavailable payment.errors.wechatOpenInWeChatHint',
    )
    expect(routerPush).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
    expect(wrapper.html()).not.toContain('payment-status-panel-stub')
  })

  it('clears a stale recovery snapshot before handling wechat resume callback params', async () => {
    createOrder.mockRejectedValueOnce(new Error('resume failed'))
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({
      orderId: 999,
      amount: 66,
      qrCode: 'stale-qr',
      expiresAt: '2099-01-01T00:10:00.000Z',
      paymentType: 'alipay',
      payUrl: 'https://pay.example.com/stale',
      outTradeNo: 'stale-out-trade-no',
      clientSecret: '',
      intentId: '',
      currency: '',
      countryCode: '',
      paymentEnv: '',
      payAmount: 66,
      orderType: 'balance',
      paymentMode: 'popup',
      resumeToken: '',
      createdAt: Date.UTC(2099, 0, 1, 0, 0, 0),
    }))

    shallowMount(PaymentView, {
      global: {
        stubs: {
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()

    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({
      wechat_resume_token: 'resume-token-123',
    }))
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it('keeps subscription resume context for token-only WeChat callbacks', async () => {
    routeState.query = {
      wechat_resume: '1',
      wechat_resume_token: 'resume-subscription-7',
      payment_type: 'wxpay_direct',
      order_type: 'subscription',
      plan_id: '7',
    }
    getCheckoutInfo.mockResolvedValue(checkoutInfoWithPlansFixture())
    createOrder.mockResolvedValue(oauthOrderFixture())

    const originalLocation = window.location
    const locationState = {
      href: 'http://localhost/purchase',
      origin: 'http://localhost',
    }
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: locationState,
    })

    shallowMount(PaymentView, {
      global: {
        stubs: {
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()

    expect(routerReplace).toHaveBeenCalledWith({ path: '/purchase', query: {} })
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({
      payment_type: 'wxpay',
      order_type: 'subscription',
      plan_id: 7,
      wechat_resume_token: 'resume-subscription-7',
    }))
    expect(locationState.href).toContain('/api/v1/auth/oauth/wechat/payment/start?')
    expect(new URL(locationState.href, 'http://localhost').searchParams.get('redirect')).toBe(
      '/purchase?from=wechat&payment_type=wxpay&order_type=subscription&plan_id=7',
    )

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    })
  })

  it('falls back to QR flow when mobile WeChat payment is unavailable', async () => {
    routeState.query = {
      wechat_resume: '1',
      wechat_resume_token: 'resume-token-h5',
      payment_type: 'wxpay_direct',
    }
    createOrder
      .mockRejectedValueOnce({ reason: 'WECHAT_H5_NOT_AUTHORIZED' })
      .mockResolvedValueOnce({
        order_id: 778,
        amount: 88,
        pay_amount: 88,
        fee_rate: 0,
        expires_at: '2099-01-01T00:10:00.000Z',
        payment_type: 'wxpay',
        qr_code: 'weixin://wxpay/bizpayurl?pr=fallback-native',
        out_trade_no: 'sub2_qr_778',
      })

    shallowMount(PaymentView, {
      global: {
        stubs: {
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()

    expect(createOrder).toHaveBeenNthCalledWith(1, expect.objectContaining({
      payment_type: 'wxpay',
      is_mobile: true,
      wechat_resume_token: 'resume-token-h5',
    }))
    expect(createOrder).toHaveBeenNthCalledWith(2, expect.objectContaining({
      payment_type: 'wxpay',
      is_mobile: false,
      payment_source: 'hosted_redirect',
    }))
    expect(showWarning).toHaveBeenCalledWith('payment.errors.mobilePaymentFallbackToQr')
    expect(showError).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toContain('weixin://wxpay/bizpayurl?pr=fallback-native')
  })
})

describe('PaymentView subscription feature flag', () => {
  afterEach(() => {
    appStoreState.setPublicSettings(undefined)
  })

  function tabLabels(wrapper: Awaited<ReturnType<typeof mountSubscriptionPlanList>>) {
    return wrapper
      .findAll('button')
      .map((button) => button.text())
      .filter((text) => text === 'payment.tabTopUp' || text === 'payment.tabSubscribe')
  }

  it('keeps the top-up / subscribe switcher when subscription_enabled is absent (opt-out default)', async () => {
    const wrapper = await mountSubscriptionPlanList(2)

    expect(tabLabels(wrapper)).toEqual(['payment.tabTopUp', 'payment.tabSubscribe'])
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(2)
  })

  it('drops the subscribe tab, hides the switcher and ignores ?tab=subscription when subscriptions are disabled', async () => {
    appStoreState.setPublicSettings({ subscription_enabled: false })
    const wrapper = await mountSubscriptionPlanList(2)

    expect(tabLabels(wrapper)).toEqual([])
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
    expect(wrapper.text()).toContain('payment.rechargeAccount')
    expect(wrapper.text()).not.toContain('payment.allPlans')
    expect(wrapper.text()).not.toContain('payment.mySubscriptions')
  })

  it('shows an unavailable notice instead of a doomed top-up form when balance recharge is disabled too', async () => {
    appStoreState.setPublicSettings({ subscription_enabled: false })
    const wrapper = await mountSubscriptionConfirm({ checkout: { balance_disabled: true } })

    expect(tabLabels(wrapper)).toEqual([])
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
    expect(wrapper.text()).not.toContain('payment.confirmSubscription')
    expect(wrapper.text()).not.toContain('payment.rechargeAccount')
    expect(wrapper.text()).toContain('payment.billingUnavailable')
    wrapper.unmount()
  })

  it('falls back from the subscribe tab to top-up when the flag flips off after mount', async () => {
    const wrapper = await mountSubscriptionPlanList(2)
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(2)

    appStoreState.setPublicSettings({ subscription_enabled: false })
    await flushPromises()

    expect(tabLabels(wrapper)).toEqual([])
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
    expect(wrapper.text()).toContain('payment.rechargeAccount')
    wrapper.unmount()
  })

  it('enters the subscribe tab when a subscription-only site turns subscriptions back on', async () => {
    appStoreState.setPublicSettings({ subscription_enabled: false })
    const wrapper = await mountSubscriptionConfirm({ checkout: { balance_disabled: true } })
    expect(wrapper.text()).toContain('payment.billingUnavailable')

    appStoreState.setPublicSettings({ subscription_enabled: true })
    await flushPromises()

    expect(wrapper.text()).not.toContain('payment.billingUnavailable')
    expect(wrapper.text()).not.toContain('payment.rechargeAccount')
    expect(wrapper.findAllComponents(SubscriptionPlanCard).length).toBeGreaterThan(0)
    wrapper.unmount()
  })
})


describe('PaymentView Fork recharge promotions', () => {
  it('does not let a campaign prefill exceed the single payment input cap', async () => {
    routeState.query = { tab: 'recharge' }
    window.localStorage.clear()
    const fixture = checkoutInfoFixture()
    for (const method of Object.values(fixture.data.methods)) method.single_max = 0
    getCheckoutInfo.mockReset().mockResolvedValue(fixture)
    const wrapper = shallowMount(PaymentView, {
      global: { stubs: { AppLayout: { template: '<div><slot /></div>' }, Teleport: true } },
    })
    await flushPromises()
    const panel = wrapper.getComponent({ name: 'RechargeCampaignPanel' })
    panel.vm.$emit('select', 1500)
    await flushPromises()
    expect(wrapper.getComponent(AmountInput).props('modelValue')).toBeNull()
    expect(wrapper.get('button:disabled').text()).toContain('payment.rechargeNow')
    panel.vm.$emit('select', 500)
    await flushPromises()
    expect(wrapper.getComponent(AmountInput).props('modelValue')).toBe(500)
    wrapper.unmount()
  })

  it('keeps checkout disabled until a valid selection and clears the receipt with the input', async () => {
    routeState.query = { tab: 'recharge' }
    window.localStorage.clear()
    getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture({ balance_recharge_multiplier: 0.14 }))
    const wrapper = shallowMount(PaymentView, {
      global: { stubs: { AppLayout: { template: '<div><slot /></div>' }, AmountInput: false, Teleport: true } },
    })
    await flushPromises()
    const receipt = wrapper.get('[role="status"]')
    const submit = wrapper.get('button:disabled')
    expect(submit.text()).toContain('payment.rechargeNow')
    expect(receipt.text()).not.toContain('$0.00')
    await wrapper.get('input').setValue('10')
    expect(receipt.text()).toContain('$1.40')
    expect(submit.attributes('disabled')).toBeUndefined()
    await wrapper.get('input').setValue('')
    expect(receipt.text()).not.toContain('$1.40')
    expect(submit.attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it.each([
    { mode: 'bonus', credited: '$16.80', pay: '¥102.00', bonus: true },
    { mode: 'discount', credited: '$14.00', pay: '¥81.60', bonus: false },
  ])('preserves CNY/XorPay and credited USD with $mode tiers', async ({ mode, credited, pay, bonus }) => {
    routeState.path = '/purchase'
    routeState.query = {}
    window.localStorage.clear()
    getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture({
      balance_recharge_multiplier: 0.14,
      recharge_fee_rate: 2,
      recharge_bonus_mode: mode,
      recharge_bonus_tiers: [{ min_amount: 100, bonus_percent: 20 }],
      recharge_bonus_notice: '**Sale** <script>alert(1)</script>',
      methods: {
        xorpay: { ...checkoutInfoFixture().data.methods.wxpay, currency: 'CNY', display_name: 'XorPay（支付宝）' },
      },
    }))
    const wrapper = shallowMount(PaymentView, {
      global: {
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          AmountInput: false,
          Teleport: true,
          Transition: false,
        },
      },
    })
    try {
      await flushPromises()
      await wrapper.get('[data-testid="quick-amount-100"]').trigger('click')
      await flushPromises()
      expect(wrapper.get('[data-testid="quick-amount-100"]').text()).toContain('¥100')
      expect(wrapper.find('[data-testid="quick-amount-2000"]').exists()).toBe(false)
      expect(wrapper.get('[data-testid="recharge-credited-row"]').text()).toContain(credited)
      expect(wrapper.get('[role="status"]').text()).toContain(pay)
      expect(wrapper.get('[role="status"]').text().includes('payment.baseCredit')).toBe(bonus)
      expect(wrapper.find('[data-testid="recharge-bonus-row"]').exists()).toBe(bonus)
      expect(wrapper.find('[data-testid="recharge-discount-row"]').exists()).toBe(!bonus)
      expect(wrapper.get('[data-testid="recharge-bonus-notice"]').html()).toContain('<strong>Sale</strong>')
      expect(wrapper.get('[data-testid="recharge-bonus-notice"]').find('script').exists()).toBe(false)
      const submit = wrapper.findAll('button').find(button => button.text().includes('payment.rechargeNow'))
      expect(submit?.text()).toContain(pay)
      expect(wrapper.text()).not.toContain('payment.rateMultiplier')
    } finally {
      wrapper.unmount()
    }
  })
})
