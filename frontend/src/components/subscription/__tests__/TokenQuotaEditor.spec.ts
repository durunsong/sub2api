import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import TokenQuotaEditor from '../TokenQuotaEditor.vue'
import Select from '@/components/common/Select.vue'
import { cloneTokenQuota } from '@/utils/tokenQuota'
import type { TokenQuotaConfig } from '@/types'

const discover = vi.hoisted(() => vi.fn())
vi.mock('@/api/admin', () => ({ adminAPI: { groups: { getModelAllowlistCandidates: discover } } }))
vi.mock('vue-i18n', async () => ({ ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'), useI18n: () => ({ t: (key: string) => key }) }))
const saved: TokenQuotaConfig = { enabled: true, total_tokens: 100_000_000, base_model: 'base', model_multipliers: { base: 1, flash: 4 } }
const mounted: ReturnType<typeof mount>[] = []
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()) })
function mountEditor(config = saved, groupId = 42) {
  const wrapper = mount(defineComponent({ setup() {
    const value = ref(cloneTokenQuota(config))
    return () => h(TokenQuotaEditor, { modelValue: value.value, groupId, platform: 'gemini', 'onUpdate:modelValue': (next) => { value.value = next } })
  } }))
  mounted.push(wrapper)
  return wrapper
}
describe('TokenQuotaEditor', () => {
  beforeEach(() => { discover.mockReset() })

  it.each(['defaults', 'empty', 'failed'])('creates a GLM quota through the actual dropdown when discovery is %s', async (discovery) => {
    if (discovery === 'failed') discover.mockRejectedValue(new Error('offline'))
    else discover.mockResolvedValue(discovery === 'empty' ? [] : ['gpt-5', 'gpt-5.4'])
    const wrapper = mountEditor({ enabled: true, total_tokens: 100_000_000, base_model: '', model_multipliers: {} }, 0)
    await flushPromises()
    const chooseTypedModel = async (index: number, model: string) => {
      await wrapper.findAllComponents(Select)[index].get('button').trigger('click')
      const dropdown = document.body.querySelector<HTMLElement>('[role=listbox]:not(.select-dropdown-leave-active)')!
      const search = dropdown.querySelector<HTMLInputElement>('.select-search-input')
      expect(search).not.toBeNull()
      search!.value = model
      search!.dispatchEvent(new Event('input', { bubbles: true }))
      await flushPromises()
      const choice = Array.from(dropdown.querySelectorAll<HTMLElement>('[role=option]')).find(option => option.textContent?.includes(model))
      expect(choice).toBeDefined()
      choice!.click()
      await flushPromises()
    }
    await chooseTypedModel(0, 'glm-5.4')
    for (const [model, ratio] of [['glm-5.3-flash', 5], ['glm-5.2', 2], ['glm-5', 6]] as const) {
      await chooseTypedModel(1, model)
      const input = wrapper.findAll('input[type=number]').find(input => input.attributes('aria-label') && input.element.parentElement?.childNodes[0]?.textContent?.trim() === model)!
      await input.setValue(ratio)
    }
    expect(wrapper.getComponent(TokenQuotaEditor).props('modelValue')).toEqual({
      enabled: true, total_tokens: 100_000_000, base_model: 'glm-5.4',
      model_multipliers: { 'glm-5.4': 1, 'glm-5.3-flash': 5, 'glm-5.2': 2, 'glm-5': 6 },
    })
  })
  it('rejects invalid custom IDs and preserves the multiplier when adding an existing model', async () => {
    discover.mockResolvedValue([])
    const wrapper = mountEditor()
    await flushPromises()
    for (const model of ['*', 'glm 5', 'glm\\5', '模'.repeat(86)]) {
      for (const select of wrapper.findAllComponents(Select)) {
        select.vm.$emit('update:modelValue', model)
        await flushPromises()
      }
      expect(wrapper.text()).toContain('tokenQuota.modelsInvalid')
      expect(wrapper.getComponent(TokenQuotaEditor).props('modelValue')).toEqual(saved)
    }
    wrapper.findAllComponents(Select)[1].vm.$emit('update:modelValue', 'flash')
    await flushPromises()
    expect(wrapper.getComponent(TokenQuotaEditor).props('modelValue').model_multipliers.flash).toBe(4)
  })

  it('loads real candidates and retains saved missing models and ratios after refresh', async () => {
    discover.mockResolvedValue(['base', 'new-model', '*', 'with space', 'with\\slash', '模'.repeat(86)])
    const wrapper = mountEditor()
    await flushPromises()
    expect(discover).toHaveBeenCalledWith(42, 'gemini')
    expect(wrapper.text()).toContain('flash')
    expect(wrapper.text()).toContain('tokenQuota.unavailable')
    const selects = wrapper.findAllComponents(Select)
    expect(selects[1].props('options')).toEqual([{ value: 'new-model', label: 'new-model' }])
    selects[1].vm.$emit('update:modelValue', 'new-model')
    await flushPromises()
    expect(wrapper.getComponent(TokenQuotaEditor).props('modelValue').model_multipliers).toEqual({ base: 1, flash: 4, 'new-model': 1 })
    await wrapper.findAll('button').find(button => button.text() === 'common.refresh')!.trigger('click')
    await flushPromises()
    expect(wrapper.getComponent(TokenQuotaEditor).props('modelValue').model_multipliers.flash).toBe(4)
    wrapper.unmount()
  })
  it('shows discovery failure with retry and preserves configuration', async () => {
    discover.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([])
    const wrapper = mountEditor()
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toBe('tokenQuota.loadFailed')
    await wrapper.findAll('button').find(button => button.text() === 'common.refresh')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('tokenQuota.emptyModels')
    expect(wrapper.getComponent(TokenQuotaEditor).props('modelValue')).toEqual(saved)
    wrapper.unmount()
  })
  it('sets input bounds to the backend contract and cannot add a 501st model', async () => {
    discover.mockResolvedValue(['extra'])
    const model_multipliers = Object.fromEntries(Array.from({ length: 500 }, (_, index) => [`model-${index}`, 1]))
    const wrapper = mountEditor({ ...saved, base_model: 'model-0', model_multipliers })
    await flushPromises()
    const inputs = wrapper.findAll('input[type=number]')
    expect(inputs[0].attributes()).toMatchObject({ min: '1', max: '1000000000000', step: '1' })
    expect(inputs[1].attributes()).toMatchObject({ min: '0.000001', max: '1000000', step: 'any' })
    const selects = wrapper.findAllComponents(Select)
    expect(selects[1].props('options')).toEqual([])
    selects[1].vm.$emit('update:modelValue', 'extra')
    selects[0].vm.$emit('update:modelValue', 'extra')
    await flushPromises()
    expect(wrapper.getComponent(TokenQuotaEditor).props('modelValue').model_multipliers).toEqual(model_multipliers)
    wrapper.unmount()
  })
  it('ignores a stale response after changing group and keeps the baseline at one', async () => {
    let resolveOld!: (models: string[]) => void
    discover.mockReturnValueOnce(new Promise<string[]>(resolve => { resolveOld = resolve })).mockResolvedValueOnce(['current'])
    const wrapper = mount(TokenQuotaEditor, { props: { modelValue: saved, groupId: 42, platform: 'gemini' } })
    expect(wrapper.text()).toContain('common.loading')
    await wrapper.setProps({ groupId: 43 })
    await flushPromises()
    resolveOld(['stale'])
    await flushPromises()
    expect(wrapper.findAllComponents(Select)[1].props('options')).toEqual([{ value: 'current', label: 'current' }])
    wrapper.findAllComponents(Select)[0].vm.$emit('update:modelValue', 'current')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([{ ...saved, base_model: 'current', model_multipliers: { base: 1, flash: 4, current: 1 } }])
    wrapper.unmount()
  })
})
