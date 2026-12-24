import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import StudioTabs from './StudioTabs.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

describe('StudioTabs', () => {
  it('keeps admin tabs at two by default and lets user workspaces opt into ecommerce', async () => {
    const admin = mount(StudioTabs, { props: { modelValue: 'image' } })
    expect(admin.findAll('[role="tab"]')).toHaveLength(2)
    expect(admin.find('[data-studio-tab="ecommerce"]').exists()).toBe(false)
    const user = mount(StudioTabs, { props: { modelValue: 'image', ecommerce: true } })
    expect(user.findAll('[role="tab"]').map(tab => tab.attributes('data-studio-tab'))).toEqual(['image', 'ecommerce', 'video'])
    await user.get('[data-studio-tab="image"]').trigger('keydown', { key: 'ArrowRight' })
    expect(user.emitted('update:modelValue')?.at(-1)).toEqual(['ecommerce'])
    await user.setProps({ modelValue: 'ecommerce' })
    await user.get('[data-studio-tab="ecommerce"]').trigger('keydown', { key: 'ArrowRight' })
    expect(user.emitted('update:modelValue')?.at(-1)).toEqual(['video'])
  })
})
