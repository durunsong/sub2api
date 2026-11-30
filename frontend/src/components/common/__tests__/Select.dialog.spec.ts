import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import BaseDialog from '../BaseDialog.vue'
import Select from '../Select.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)

async function openDialog() {
  const wrapper = mount(BaseDialog, {
    attachTo: document.body,
    props: { show: true, title: 'Model configuration' },
    slots: { default: () => h('div', [
      h(Select, { modelValue: null, searchable: true, options: [{ value: 'glm-5.4', label: 'GLM baseline' }] }),
      h(Select, { modelValue: null, searchable: true, options: [{ value: 'glm-5', label: 'GLM alternate' }] }),
      h('p', { 'data-test': 'dialog-blank' }, 'Models share one quota'),
    ]) },
  })
  await flushPromises()
  const selects = wrapper.findAllComponents(Select)
  await selects[0].get('button').trigger('click')
  await flushPromises()
  return { wrapper, selects }
}

describe('Select inside BaseDialog', () => {
  it('closes on dialog content clicks even when the dialog stops propagation', async () => {
    const { wrapper, selects } = await openDialog()
    expect(selects[0].get('button').attributes('aria-expanded')).toBe('true')
    document.querySelector<HTMLElement>('[data-test=dialog-blank]')!.click()
    await nextTick()
    expect(selects[0].get('button').attributes('aria-expanded')).toBe('false')
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('closes the previous dropdown when opening another in the same dialog', async () => {
    const { selects } = await openDialog()
    await selects[1].get('button').trigger('click')
    expect(selects[0].get('button').attributes('aria-expanded')).toBe('false')
    expect(selects[1].get('button').attributes('aria-expanded')).toBe('true')
    await selects[1].get('button').trigger('click')
    expect(selects[1].get('button').attributes('aria-expanded')).toBe('false')
  })

  it('keeps the teleported search interactive and closes after choosing an option', async () => {
    const { wrapper, selects } = await openDialog()
    const search = document.activeElement as HTMLInputElement
    expect(search.classList.contains('select-search-input')).toBe(true)
    search.click()
    await nextTick()
    expect(selects[0].get('button').attributes('aria-expanded')).toBe('true')
    search.value = 'baseline'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    search.closest('[role=listbox]')!.querySelector<HTMLElement>('[role=option]')!.click()
    await nextTick()
    expect(selects[0].emitted('update:modelValue')).toEqual([['glm-5.4']])
    expect(selects[0].get('button').attributes('aria-expanded')).toBe('false')
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('closes only the dropdown on the first Escape, then allows the dialog to close', async () => {
    const { wrapper, selects } = await openDialog()
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(selects[0].get('button').attributes('aria-expanded')).toBe('false')
    expect(wrapper.emitted('close')).toBeUndefined()
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
