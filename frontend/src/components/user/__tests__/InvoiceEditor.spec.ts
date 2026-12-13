import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import InvoiceEditor from '../InvoiceEditor.vue'
import zh from '@/i18n/locales/zh'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
const copy = vi.hoisted(() => vi.fn())
vi.mock('@/api/client', () => ({ apiClient: api }))
vi.mock('@/stores', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError: vi.fn(), contactInfo: '微信客服测试', contactQrCode: '' }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: copy }) }))
const fields = { account_name: '公司', bank_name: '银行', bank_account: '001234', credit_code: 'C', company_address: '乙', phone: '012' }
const profile = { ...fields, user_id: 8, account: 'me@example.test', version: 2 }
const lines = '开户名称：公司\n开户银行：银行\n银行账号：001234\n统一社会信用代码：C\n单位地址：乙\n联系电话：012'
enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.clearAllMocks()
  api.get.mockResolvedValue({ data: profile })
  api.put.mockResolvedValue({ data: { version: 3 } })
})
function open(admin = false) {
  return mount(InvoiceEditor, {
    props: { userId: 8, admin },
    global: { plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh } })],
      stubs: { Icon: true, BaseDialog: { props: ['show'], template: '<section v-if="show"><slot/><slot name="footer"/></section>' } } }
  })
}

describe('invoice profiles', () => {
  it('shows a read-only login and copies seven lines on the page and in WeChat', async () => {
    const w = open()
    await flushPromises()
    expect(api.get.mock.calls[0][0]).toBe('/user/invoice')
    expect(w.findAll('input')).toHaveLength(7)
    expect(w.get('input[readonly]').element).toHaveProperty('value', profile.account)
    await w.get('[data-copy-all]').trigger('click')
    expect(copy).toHaveBeenCalledWith(`账号：me@example.test\n${lines}`)
    await w.get('[data-issue]').trigger('click')
    expect(w.text()).toContain('微信客服测试')
    await w.get('pre + button').trigger('click')
    expect(copy).toHaveBeenCalledTimes(2)
    expect(copy).toHaveBeenLastCalledWith(`账号：me@example.test\n${lines}`)
  })
})

it('admin sees the email but copies only six lines and saves only the selected user', async () => {
  const w = open(true)
  await flushPromises()
  expect(api.get.mock.calls[0][0]).toBe('/admin/users/8/invoice')
  expect(w.get('input[readonly]').element).toHaveProperty('value', profile.account)
  expect(w.find('[data-issue]').exists()).toBe(false)
  await w.get('[data-copy-all]').trigger('click')
  expect(copy).toHaveBeenCalledWith(lines)
  await w.get('[name="phone"]').setValue(' 099 ')
  await w.get('form').trigger('submit')
  await flushPromises()
  expect(api.put.mock.calls[0].slice(0, 2)).toEqual(['/admin/users/8/invoice', { ...fields, phone: '099', user_id: 8, version: 2 }])
  await w.get('[data-copy-all]').trigger('click')
  expect(copy).toHaveBeenLastCalledWith(lines.replace('电话：012', '电话：099'))
})

it('keeps drafts on conflict and prevents blind overwrites', async () => {
  const w = open()
  await flushPromises()
  api.put.mockRejectedValueOnce({ status: 409 })
  await w.get('[name="bank_account"]').setValue('000000000000000000123')
  await w.get('form').trigger('submit')
  await flushPromises()
  expect(w.get('[role="alert"]').text()).toContain('重新加载')
  expect(w.get('[name="bank_account"]').element).toHaveProperty('value', '000000000000000000123')
  expect(w.get('[type="submit"]').attributes('disabled')).toBeDefined()
  expect(api.put.mock.calls[0][0]).toBe('/user/invoice')
})
