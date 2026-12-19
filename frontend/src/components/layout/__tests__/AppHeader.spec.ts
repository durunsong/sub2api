import { enableAutoUnmount, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppHeader from '../AppHeader.vue'

const settings = vi.hoisted(() => ({ model_plaza_enabled: false, subscription_enabled: false }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: settings }) }))
vi.mock('@/stores', () => ({
  useAppStore: () => ({ contactInfo: 'Support', contactQrCode: '' }),
  useAuthStore: () => ({ user: { username: 'Demo', balance: 977203.05, frozen_balance: 25, role: 'user' } }),
  useOnboardingStore: () => ({})
}))
vi.mock('@/stores/adminSettings', () => ({ useAdminSettingsStore: () => ({}) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: 'zh' } }) }))
vi.mock('@/i18n', () => ({ availableLocales: [{ code: 'zh', name: '中文', flag: '🇨🇳' }] }))
vi.mock('vue-router', () => ({ useRouter: () => ({}), useRoute: () => ({ meta: { title: '使用记录' } }) }))

enableAutoUnmount(afterEach)
function renderHeader(extended = false) {
  settings.model_plaza_enabled = settings.subscription_enabled = extended
  return mount(AppHeader, {
    attachTo: document.body,
    global: { stubs: { RouterLink: RouterLinkStub, AnnouncementBell: true, SubscriptionProgressMini: true } }
  })
}

describe('AppHeader', () => {
  it('groups services before account tools and keeps disabled features unmounted', () => {
    const header = renderHeader()
    const services = header.get('nav')
    expect(services.findAllComponents(RouterLinkStub).map(link => link.props('to'))).toEqual(['/invoice', '/guides'])
    expect(services.find('[aria-label="nav.supportWechat"]').exists()).toBe(true)
    expect(header.find('subscription-progress-mini-stub').exists()).toBe(false)
    expect(header.text()).toContain('$977,203.05')
    expect(header.text()).toContain('$25.00')
    expect(header.text()).toContain('$977,228.05')
    expect(header.text()).not.toContain('🇨🇳')
  })

  it('keeps optional services reachable once and closes More on Escape and navigation', async () => {
    const header = renderHeader(true)
    const more = header.get('[aria-label="common.more"]')
    await more.trigger('click')
    expect(more.attributes('aria-expanded')).toBe('true')
    expect(header.findAll('subscription-progress-mini-stub')).toHaveLength(1)
    const plaza = header.get('nav').findAllComponents(RouterLinkStub).at(-1)!
    expect(plaza.props('to')).toEqual({ path: '/model-plaza', query: { embedded: '1' } })
    await plaza.trigger('keydown', { key: 'Escape' })
    expect(more.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(more.element)
    await more.trigger('click')
    await plaza.trigger('click')
    expect(more.attributes('aria-expanded')).toBe('false')
  })
})
