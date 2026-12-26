import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import IpBansView from '../IpBansView.vue'

const { api, showError } = vi.hoisted(() => ({
  api: { list: vi.fn(), getRegistrationLimit: vi.fn(), updateRegistrationLimit: vi.fn() },
  showError: vi.fn()
}))
vi.mock('@/api/admin', () => ({ adminAPI: { ipBans: api } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError }) }))
vi.mock('vue-i18n', async (original) => ({
  ...await original<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key })
}))

function renderView() {
  return mount(IpBansView, {
    global: {
      stubs: {
        AppLayout: { template: '<main><slot /></main>' },
        TablePageLayout: { template: '<section><slot name="filters" /></section>' },
        BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
        ConfirmDialog: true,
        Select: {
          props: ['options', 'modelValue'],
          template: `<select @change="$emit('update:modelValue', $event.target.value); $emit('change')">
            <option v-for="item of options" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>`
        }
      }
    }
  })
}

describe('IpBansView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.list.mockResolvedValue({ items: [], total: 0 })
    api.getRegistrationLimit.mockResolvedValue({ enabled: false, window_hours: 24, max_accounts: 3 })
  })

  it('requests effective rules from the first page and keeps active separate', async () => {
    const wrapper = renderView()
    const status = wrapper.findAll('select')[1]
    for (const value of ['effective', 'active']) {
      await status.setValue(value)
      expect(api.list).toHaveBeenLastCalledWith(1, expect.any(Number), expect.objectContaining({ status: value }), expect.anything())
    }
  })

  it('loads, validates and saves an independent signup policy', async () => {
    const wrapper = renderView()
    await wrapper.get('button[aria-haspopup="dialog"]').trigger('click')
    await flushPromises()
    const form = wrapper.get('#registration-limit-form')
    await form.get('[role="switch"]').trigger('click')
    const [hours, accounts] = form.findAll('input')
    expect((hours.element as HTMLInputElement).value).toBe('24')
    await hours.setValue('12')
    await accounts.setValue('0')
    await form.trigger('submit')
    expect(api.updateRegistrationLimit).not.toHaveBeenCalled()
    await accounts.setValue('2')
    api.updateRegistrationLimit.mockRejectedValueOnce(new Error('offline'))
    await form.trigger('submit')
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('admin.ipBans.limitSaveFailed')
    expect(wrapper.get('#limit-accounts').element).toHaveProperty('value', '2')
    await form.trigger('submit')
    await flushPromises()
    expect(api.updateRegistrationLimit).toHaveBeenCalledWith({ enabled: true, window_hours: 12, max_accounts: 2 })
    expect(wrapper.find('#registration-limit-form').exists()).toBe(false)
  })
})
