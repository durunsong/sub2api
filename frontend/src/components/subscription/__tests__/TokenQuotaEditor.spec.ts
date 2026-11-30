import { beforeEach, describe, expect, it, vi } from 'vitest'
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
function mountEditor(config = saved) {
  return mount(defineComponent({ setup() {
    const value = ref(cloneTokenQuota(config))
    return () => h(TokenQuotaEditor, { modelValue: value.value, groupId: 42, platform: 'gemini', 'onUpdate:modelValue': (next) => { value.value = next } })
  } }))
}
describe('TokenQuotaEditor', () => {
  beforeEach(() => { discover.mockReset() })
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
