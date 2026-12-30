import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { nextTick, reactive } from 'vue'
import type { AnnualReport } from '@/api/annualReport'
import zh from '@/i18n/locales/zh/annualReport'
import AnnualReportView from '@/views/user/AnnualReportView.vue'
import AnnualStory from '../AnnualStory.vue'
import AnnualInvite from '../AnnualInvite.vue'

const app = reactive({ siteName: '星河云' })
const announcements = reactive({ readyForInvite: false, presentedPopup: false })
const annual = reactive({ status: { invite: true, banner: false }, act: vi.fn() })
vi.mock('@/stores/annualReport', () => ({ useAnnualReportStore: () => annual }))
vi.mock('@/stores', () => ({
  useAnnouncementStore: () => announcements,
  useAuthStore: () => ({ user: { id: 1 } }),
  useAppStore: () => app,
  useOnboardingStore: () => ({ getDriverInstance: () => null }),
  useAdminComplianceStore: () => ({ shouldShow: false })
}))
const report: AnnualReport = {
  year: 2026, preview: true, from: '2026-12-01T00:00:00+08:00', until: '2026-12-30T19:12:41+08:00',
  requests: 2, days: 1, member_days: 127, streak: 1, model_count: 1, models: [{ name: '<em>model</em>', requests: 2 }],
  months: Array.from({ length: 12 }, (_, i) => ({ days: i === 11 ? 1 : 0, requests: i === 11 ? 2 : 0, retained: i === 11 })),
  tokens: [0, 0, 0, 0]
}
const global = {
  plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh: { annualReport: zh } } })],
  stubs: { RouterLink: RouterLinkStub }
}
enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.useFakeTimers()
  app.siteName = '星河云'
  announcements.readyForInvite = false
  announcements.presentedPopup = false
  annual.status = { invite: true, banner: false }
  annual.act.mockReset().mockImplementation(async (action: string) => {
    annual.status = { invite: false, banner: action === 'later' }
    return action === 'claim' ? report : undefined
  })
})
afterEach(() => { vi.useRealTimers() })
function invite() {
  const wrapper = mount(AnnualInvite, { global })
  const dialog = document.querySelector('dialog')!
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false }
  return { wrapper, dialog }
}

it('waits for announcements and does not follow a popup after dismissal', async () => {
  invite()
  await vi.advanceTimersByTimeAsync(5000)
  expect(annual.act).not.toHaveBeenCalled()
  announcements.presentedPopup = true
  await nextTick()
  announcements.readyForInvite = true
  await vi.advanceTimersByTimeAsync(5000)
  expect(annual.act).not.toHaveBeenCalled()
})

it('keeps a dismissible banner only on later', async () => {
  announcements.readyForInvite = true
  const { wrapper, dialog } = invite()
  await vi.advanceTimersByTimeAsync(1600)
  expect(dialog.open).toBe(true)
  expect(dialog.querySelector('#annual-description')?.textContent).toContain('你和 星河云 已相伴 127 天')
  dialog.querySelector('button.secondary')!.dispatchEvent(new MouseEvent('click'))
  await nextTick()
  await nextTick()
  expect(dialog.open).toBe(false)
  await wrapper.get('.notice button').trigger('click')
  await nextTick()
  expect(wrapper.find('.notice').exists()).toBe(false)
  expect(annual.act.mock.calls).toEqual([['claim'], ['later'], ['dismiss']])
})

it.each(['cancel', 'click'])('closes via %s without requesting another reminder', async event => {
  announcements.readyForInvite = true
  const { dialog } = invite()
  await vi.advanceTimersByTimeAsync(1600)
  expect(dialog.open).toBe(true)
  dialog.dispatchEvent(new Event(event))
  expect(dialog.open).toBe(false)
  expect(annual.act.mock.calls).toEqual([['claim']])
})

it('uses four inline sections, distinguishes missing months, escapes names and handles no tokens', async () => {
  const story = mount(AnnualStory, { props: { report }, global })
  expect(story.findAll('section')).toHaveLength(4)
  expect(story.find('dialog').exists()).toBe(false)
  expect(story.text()).toContain('2026-12-30 19:12')
  await story.get('#year [data-n="11"] rect').trigger('click')
  expect(story.get('#year output').text()).toContain('12 月活跃 1 天')
  await story.get('.month button').trigger('click')
  expect(story.get('#requests output').text()).toContain('无留存记录')
  await story.get('.parts button').trigger('click')
  expect(story.get('#tokens output').text()).toContain('0 Tokens，占 0%')
  expect(story.findAll('.models button')).toHaveLength(1)
  expect(story.get('.models span').text()).toBe('<em>model</em>')
  expect(story.find('.models em').exists()).toBe(false)
  expect(story.html()).not.toMatch(/NaN|Infinity/)
})

it('keeps membership separate from active days and follows the configured brand', async () => {
  const story = mount(AnnualStory, { props: { report: { ...report, tokens: [18, 2, 0, 0] } }, global })
  expect(story.get('#year p').text()).toBe('你和 星河云 已相伴')
  expect(story.get('#year h2').attributes('aria-label')).toBe('127 天')
  expect(story.get('#year output').text()).toContain('活跃 1 天')
  expect(story.get('#tokens output').text()).toContain('20 Tokens')
  app.siteName = '<b>新品牌</b>'
  await nextTick()
  expect(story.get('#year').attributes('aria-label')).toContain(app.siteName)
  expect(story.get('#year p').text()).toContain(app.siteName)
  expect(story.find('#year p b').exists()).toBe(false)
})

it('does not mislabel activity as membership when talking to an older server', () => {
  const story = mount(AnnualStory, { props: { report: { ...report, member_days: undefined } }, global })
  expect(story.get('#year p').text()).toContain('星河云 活跃了')
  expect(story.get('#year h2').attributes('aria-label')).toBe('1 天')
})

it('renders a full citrus wedge and selects token categories in place', async () => {
  const story = mount(AnnualStory, { props: { report: { ...report, tokens: [0, 0, 12, 0] } }, global })
  expect(story.findAll('#tokens [data-n]')).toHaveLength(1)
  const wedge = story.get('#tokens [data-n="2"] path')
  expect(wedge.attributes('d')).toContain('0 1 1')
  await wedge.trigger('click')
  expect(story.get('#tokens output').text()).toContain('缓存读取 12 Tokens，占 100.0%')
})

it('provides a retry on failure and a separate empty state with a way back', async () => {
  vi.useRealTimers()
  annual.act.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
  const view = mount(AnnualReportView, { global })
  await flushPromises()
  expect(view.text()).toContain(zh.error)
  await view.get('.message button').trigger('click')
  await flushPromises()
  expect(view.text()).toContain(zh.empty)
  expect(view.getComponent(RouterLinkStub).props('to')).toBe('/dashboard')
})
