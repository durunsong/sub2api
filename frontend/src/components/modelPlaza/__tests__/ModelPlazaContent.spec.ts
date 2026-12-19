import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'
import ModelPlazaContent from '../ModelPlazaContent.vue'
import dashboard from '@/i18n/locales/zh/dashboard'

vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: null }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: true }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))

const video: PlazaModel = {
  name: 'video-beta', platform: 'openai', model_type: 'video', billing_unit: 'second', official_pricing: null,
  pricing: { billing_mode: 'video', input_price: null, output_price: null, cache_write_price: null,
    cache_read_price: null, image_input_price: null, image_output_price: null, per_request_price: 0.02, intervals: [] }
}
const group: ModelPlazaGroup = { id: 1, name: 'Alpha', platform: 'composite', display_multiplier: 10,
  peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1, long_context_pricing_enabled: false,
  is_exclusive: false, description: '', subscription_type: 'standard', models: [video, {
    name: 'art', platform: 'gemini', model_type: 'image', billing_unit: 'image', pricing: null, official_pricing: null
  }] }
const groups = [group, { ...group, id: 2, name: 'Beta', models: [{ ...video, pricing: null }] }]
function page(fx = 7, data: ModelPlazaGroup[] = groups) {
  return mount(ModelPlazaContent, {
    props: { loading: false, response: { exchange_rate: fx, recharge_multiplier: 5, groups: data, description: '' } },
    global: { plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh: dashboard }, missingWarn: false })],
      stubs: { BaseDialog: { template: '<section role="dialog"><slot /></section>' } } }
  })
}

describe('model catalog', () => {
  it('filters by concrete platform, type, and group name, including restricted entries', async () => {
    const wrapper = page()
    expect(wrapper.text()).toContain('文本(coding)')
    expect(wrapper.text()).toContain('(1:5)')
    expect(wrapper.findAll('article')).toHaveLength(3)
    expect(wrapper.find('select').exists()).toBe(false)
    const platforms = wrapper.get('[role="group"][aria-label="平台"]')
    const groupButtons = wrapper.get('[role="group"][aria-label="分组"]').findAll('button')
    expect(groupButtons.map(b => b.text())).toEqual(['全部', 'Alpha', 'Beta'])
    expect(wrapper.get('[role="group"][aria-label="倍率"]').findAll('button')).toHaveLength(2)
    await platforms.get('[data-platform="gemini"]').trigger('click')
    expect(groupButtons[2].attributes('disabled')).toBeDefined()
    await groupButtons[1].trigger('click')
    expect(groupButtons[1].attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('article')).toHaveLength(1)
    await wrapper.get('[data-kind="image"]').trigger('click')
    expect(wrapper.get('article').text()).toContain('暂无官方报价')
    await wrapper.get('[data-reset]').trigger('click')
    await wrapper.get('input[type="search"]').setValue('Alpha')
    expect(wrapper.findAll('article')).toHaveLength(2)
    wrapper.unmount()
  })
  it('changes currency once, opens a quote and clears stale estimates on group switch', async () => {
    const wrapper = page()
    expect(wrapper.get('article').text()).toContain('¥0.14')
    await wrapper.get('[data-currency="USD"]').trigger('click')
    await wrapper.get('[data-quote]').trigger('click')
    expect(wrapper.get('[role="dialog"]').text()).toContain('$0.10')
    const choices = wrapper.get('[role="dialog"] [role="group"][aria-label="分组"]').findAll('button')
    expect(choices.map(b => b.text())).toEqual(['Alpha', 'Beta'])
    await choices[1].trigger('click')
    expect(choices[1].attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('[role="dialog"]').text()).not.toContain('$0.10')
    expect(wrapper.get('[role="dialog"]').text()).toContain('暂无官方报价')
    wrapper.unmount()
  })
  it('switches between per-request and per-second options without losing the duration', async () => {
    const intervals = ['480p', '720p'].map(tier_label => ({
      min_tokens: 0, max_tokens: null, input_price: null, output_price: null, cache_read_price: null,
      cache_write_price: null, per_request_price: 0.01, tier_label
    }))
    const mixed = { ...video, request_tiers: ['480p'], pricing: { ...video.pricing!, per_request_price: null, intervals } }
    const wrapper = page(7, [{ ...group, models: [mixed] }])
    await wrapper.get('[data-quote]').trigger('click')
    const dialog = wrapper.get('[role="dialog"]')
    await dialog.get('input').setValue(10)
    expect(dialog.get('[aria-live]').text()).toContain('¥0.70')
    expect(dialog.get('[aria-live]').text()).toContain('10 秒')
    await dialog.get('select').setValue('480p')
    expect(dialog.findAll('input')).toHaveLength(1)
    expect(dialog.get('[aria-live]').text()).toContain('¥0.07')
    await dialog.get('select').setValue('720p')
    expect(dialog.get('[aria-live]').text()).toContain('¥0.70')
    wrapper.unmount()
  })
  it('omits the exchange controls when there is no exchange rate', () => {
    const wrapper = page(0)
    expect(wrapper.find('[data-currency]').exists()).toBe(false)
    wrapper.unmount()
  })
})
