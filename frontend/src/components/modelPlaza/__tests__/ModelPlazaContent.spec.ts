import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'
import ModelPlazaContent from '../ModelPlazaContent.vue'
import dashboard from '@/i18n/locales/zh/dashboard'

vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: null }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: true }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))

const textModel: PlazaModel = { name: 'gpt-coding', platform: 'openai', model_type: 'text', billing_unit: 'token' }
const imageModel: PlazaModel = { name: 'art-model', platform: 'gemini', model_type: 'image', billing_unit: 'image' }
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

  it('deduplicates model IDs only after selecting a multiplier', async () => {
    const duplicateGroups: ModelPlazaGroup[] = [
      { ...group, id: 10, name: 'Low A', display_multiplier: 0.2, models: [textModel] },
      { ...group, id: 11, name: 'Low B', display_multiplier: 0.2, models: [{ ...textModel, name: 'GPT-CODING' }] },
      { ...group, id: 12, name: 'Other platform', platform: 'anthropic', display_multiplier: 0.2, models: [{ ...textModel, platform: 'anthropic' }] },
      { ...group, id: 13, name: 'Standard', display_multiplier: 0.3, models: [textModel] }
    ]
    const wrapper = page(duplicateGroups)
    expect(wrapper.findAll('article')).toHaveLength(4)

    const rateButtons = wrapper.get('[role="group"][aria-label="倍率"]').findAll('button')
    await rateButtons.find(button => button.text().includes('0.2'))!.trigger('click')
    expect(wrapper.findAll('article')).toHaveLength(1)
    expect(wrapper.get('article').text()).toContain('gpt-coding')
    wrapper.unmount()
  })

  it('does not render any official, system, channel, currency, or quote pricing UI', () => {
    const wrapper = page()
    const text = wrapper.text()
    expect(text).toContain('模型广场仅展示可用分组和模型目录，不展示任何模型价格。')
    expect(text).not.toContain('官方参考价')
    expect(text).not.toContain('本站参考价')
    expect(text).not.toContain('费用试算')
    expect(text).not.toContain('充值')
    expect(wrapper.find('[data-currency]').exists()).toBe(false)
    expect(wrapper.find('[data-quote]').exists()).toBe(false)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
