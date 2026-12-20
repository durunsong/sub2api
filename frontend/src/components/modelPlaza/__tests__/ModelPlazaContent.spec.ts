import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'
import ModelPlazaContent from '../ModelPlazaContent.vue'
import dashboard from '@/i18n/locales/zh/dashboard'

vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: null }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: true }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))

const textModel: PlazaModel = { name: 'gpt-coding', platform: 'openai', model_type: 'text', billing_unit: 'token', pricing: null, official_pricing: null }
const imageModel: PlazaModel = { name: 'art-model', platform: 'gemini', model_type: 'image', billing_unit: 'image', pricing: null, official_pricing: null }
const group: ModelPlazaGroup = {
  id: 1, name: 'Alpha', platform: 'composite', display_multiplier: 0.2,
  peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1,
  long_context_pricing_enabled: false, is_exclusive: false, description: '',
  subscription_type: 'standard', models: [textModel, imageModel]
}
const groups = [group, { ...group, id: 2, name: 'Beta', models: [{ ...textModel, name: 'beta-model' }] }]

function page(data: ModelPlazaGroup[] = groups) {
  return mount(ModelPlazaContent, {
    props: { loading: false, response: { groups: data, description: '' } },
    global: { plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh: dashboard }, missingWarn: false })] }
  })
}

describe('model catalog', () => {
  it('filters by concrete platform, type, group name, and keeps all groups expanded as chips', async () => {
    const wrapper = page()
    expect(wrapper.text()).toContain('文本(coding)')
    expect(wrapper.findAll('article')).toHaveLength(3)
    expect(wrapper.find('select').exists()).toBe(false)
    expect(wrapper.get('[role="group"][aria-label="分组"]').findAll('button').map(b => b.text())).toEqual(['全部', 'Alpha', 'Beta'])
    expect(wrapper.get('[role="group"][aria-label="倍率"]').findAll('button')).toHaveLength(2)

    await wrapper.get('[data-kind="image"]').trigger('click')
    expect(wrapper.findAll('article')).toHaveLength(1)
    expect(wrapper.get('article').text()).toContain('art-model')
    expect(wrapper.get('article').text()).not.toContain('0.20×')

    await wrapper.get('[data-reset]').trigger('click')
    await wrapper.get('input[type="search"]').setValue('Alpha')
    expect(wrapper.findAll('article')).toHaveLength(2)
    wrapper.unmount()
  })

  it('does not use media group display multipliers in rate filtering', async () => {
    const mediaOnlyGroup: ModelPlazaGroup = { ...group, id: 20, name: 'Media only', display_multiplier: 0.4, models: [imageModel] }
    const wrapper = page([mediaOnlyGroup])
    expect(wrapper.find('[role="group"][aria-label="倍率"]').exists()).toBe(false)
    expect(wrapper.get('article').text()).not.toContain('0.40×')
    wrapper.unmount()
  })

  it('does not expose fee-rate fallbacks as display-rate filters', () => {
    const configured: ModelPlazaGroup = { ...group, display_multiplier: 0.15 }
    const unset: ModelPlazaGroup = { ...group, id: 30, name: 'Unset', display_multiplier: 0, rate_multiplier: 3 }
    const wrapper = page([configured, unset])
    expect(wrapper.get('[role="group"][aria-label="倍率"]').findAll('button').map(b => b.text())).toEqual(['全部', '0.15×'])
    wrapper.unmount()
  })

  it.each(['image', 'video'] as const)('hides text multipliers on the %s tab and in token-priced media details', async kind => {
    const media: PlazaModel = {
      ...imageModel, model_type: kind, billing_unit: 'token',
      official_pricing: { input_price: 0.000003, output_price: 0.000004, cache_write_price: null, cache_read_price: null }
    }
    const wrapper = page([{ ...group, models: [textModel, media] }])
    try {
      await wrapper.get('[role="group"][aria-label="倍率"]').findAll('button')[1].trigger('click')
      await wrapper.get(`[data-kind="${kind}"]`).trigger('click')
      expect(wrapper.find('[role="group"][aria-label="倍率"]').exists()).toBe(false)
      await wrapper.get('[data-quote]').trigger('click')
      const dialog = document.body.querySelector('[role="dialog"]')!
      expect(dialog.textContent).toContain('art-model')
      expect(dialog.textContent).not.toMatch(/0\.20[×x]|展示倍率/)
    } finally {
      wrapper.unmount()
    }
  })

  it('deduplicates model IDs across platforms and every filter state', async () => {
    const duplicateGroups: ModelPlazaGroup[] = [
      { ...group, id: 10, name: 'Low A', display_multiplier: 0.2, models: [textModel] },
      { ...group, id: 11, name: 'Low B', display_multiplier: 0.2, models: [{ ...textModel, name: 'GPT-CODING' }] },
      { ...group, id: 12, name: 'Other platform', platform: 'anthropic', display_multiplier: 0.2, models: [{ ...textModel, platform: 'anthropic' }] },
      { ...group, id: 13, name: 'Standard', display_multiplier: 0.3, models: [textModel, { ...textModel, name: 'unique-model' }] }
    ]
    const wrapper = page(duplicateGroups)
    expect(wrapper.findAll('article')).toHaveLength(2)

    const rateButtons = wrapper.get('[role="group"][aria-label="倍率"]').findAll('button')
    await rateButtons.find(button => button.text().includes('0.2'))!.trigger('click')
    expect(wrapper.findAll('article')).toHaveLength(1)
    expect(wrapper.get('article').text()).toContain('gpt-coding')
    wrapper.unmount()
  })

  const pricedText: PlazaModel = {
    ...textModel,
    pricing: { billing_mode: 'token', input_price: 0.000001, output_price: 0.000002, cache_write_price: null, cache_read_price: null,
      image_input_price: null, image_output_price: null, per_request_price: null, intervals: [] },
    official_pricing: { input_price: 0.000003, output_price: 0.000004, cache_write_price: null, cache_read_price: null, intervals: [] }
  }

  it('shows official image-token reference rates without presenting them as a per-image quote', () => {
    const image: PlazaModel = { ...imageModel, name: 'gpt-image-2', platform: 'openai',
      official_pricing: { input_price: null, output_price: null, cache_write_price: null, cache_read_price: null,
        image_input_price: 0.000008, image_output_price: 0.00003 } }
    const wrapper = page([{ ...group, models: [image] }])
    expect(wrapper.text()).toContain('官方图像 Token 参考价')
    expect(wrapper.text()).toContain('$8.00')
    expect(wrapper.text()).toContain('$30.00')
    expect(wrapper.text()).not.toContain('官方参考总价')
    wrapper.unmount()
  })

  it('updates the quote when changing currencies and groups without applying the display rate', async () => {
    const second = { ...pricedText, pricing: { ...pricedText.pricing!, input_price: 0.000002 } }
    const wrapper = page()
    try {
      await wrapper.setProps({ response: {
        description: '', exchange_rate: 6.8, recharge_multiplier: 5, precision: 'significant',
        groups: [{ ...group, models: [pricedText] }, { ...group, id: 2, name: 'Beta', models: [second] }]
      } })
      expect(wrapper.text()).toContain('(1:5)')
      expect(wrapper.get('article dd').text()).toBe('¥6.8')
      await wrapper.get('[data-currency="USD"]').trigger('click')
      expect(wrapper.get('article dd').text()).toBe('$1.0')
      await wrapper.get('article button').trigger('click')
      const dialog = document.body.querySelector('[role="dialog"]')!
      const estimate = () => dialog.querySelector('[aria-live="polite"] strong')?.textContent
      expect(estimate()).toBe('$0.014')
      dialog.querySelectorAll<HTMLButtonElement>('[aria-label="分组"] button')[1].click()
      await nextTick()
      expect(estimate()).toBe('$0.024')
      const input = dialog.querySelector<HTMLInputElement>('input[type="number"]')!
      input.value = '20000'
      input.dispatchEvent(new Event('input'))
      await nextTick()
      expect(estimate()).toBe('$0.044')
    } finally {
      wrapper.unmount()
    }
  })

  it('shows reference prices and opens the detail quote dialog', async () => {
    const wrapper = page([{ ...group, rate_multiplier: 3, models: [pricedText] }])
    expect(wrapper.text()).toContain('本站参考价')
    expect(wrapper.text()).toContain('官方参考价')
    expect(wrapper.find('[data-quote]').exists()).toBe(true)
    await wrapper.get('[data-quote]').trigger('click')
    const dialog = document.body.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('费用试算')
    expect(dialog.textContent).toContain('官方参考价')
    expect(wrapper.get('article').text()).toContain('$1.00')
    expect(wrapper.get('article').text()).toContain('$3.00')
    expect(wrapper.get('article').text()).toContain('$4.00')
    expect(dialog.querySelector('details')?.hasAttribute('open')).toBe(true)
    expect(dialog.querySelector('details table')?.textContent).toContain('$1.00')
    expect(dialog.querySelector('details table')?.textContent).not.toContain('$6.00')
    wrapper.unmount()
  })
})
