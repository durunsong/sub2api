import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { campaignAPI, type CampaignView } from '@/api/rechargeCampaign'
import RechargeCampaignEditor from '@/components/admin/settings/RechargeCampaignEditor.vue'
import RechargeCampaignPanel from '../RechargeCampaignPanel.vue'

const push = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: { campaign: '4', tier: '1000' } }),
  useRouter: () => ({ push }),
}))
vi.mock('@/stores', () => ({ useAppStore: () => ({ showSuccess: vi.fn() }) }))
vi.mock('@/api/client', () => ({ apiClient: { get: vi.fn(), put: vi.fn() } }))

const view: CampaignView = {
  config: {
    revision: 5, campaign: 4, locked: false, enabled: false,
    dashboard: true, checkout: true, preheat: true, expanded: false,
    start: '2026-12-31T00:00:00+08:00', end: '2027-01-04T00:00:00+08:00', days: 30, percent: 30,
    multiplier: 5, groups: [], budget: 5000, tiers: [{ amount: 500, gift: 188 }, { amount: 1000, gift: 388 }],
    focus: 500, theme: 'ruby', name: '迎新礼', title: '充 {门槛} 送 {赠额}，最高 {上限}',
    progress: '已充 {已充} 再充 {还差} 可再得 {再得}', cap: '已达标 {已赠}', action: '去充值',
    intro: '指定分组', note: '活动说明', before_text: '即将开始', closed_text: '已充 {已充}，已赠 {已赠}',
    details_text: '使用规则', wallet_text: '明细',
  },
  state: 'active', principal_fen: 50000, granted: 940, available: 880, used: 60, revoked: 0, expired: 0, withheld: 0,
  group_names: { 12: '普通文字组' }, has_history: true,
}
const global = { plugins: [createI18n({ legacy: false, locale: 'zh', missingWarn: false, fallbackWarn: false })], stubs: { teleport: true } }
enableAutoUnmount(afterEach)
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('活动正式页面', () => {
  it('独立配置：无组不能发布，取消确认不保存，提交使用分组 ID 与版本', async () => {
    vi.spyOn(campaignAPI, 'admin').mockResolvedValue({ data: { ...view, state: 'draft' } } as Awaited<ReturnType<typeof campaignAPI.admin>>)
    const save = vi.spyOn(campaignAPI, 'save').mockResolvedValue({ data: view.config! } as Awaited<ReturnType<typeof campaignAPI.save>>)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    const wrapper = mount(RechargeCampaignEditor, { global })
    await flushPromises()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('最高 $1940')
    const timerToggle = wrapper.findAll('label').find(l => l.text() === '显示倒计时')!.get('input')
    expect((timerToggle.element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.get('[role=timer]').text()).toContain('距结束')
    await timerToggle.setValue(false)
    expect(wrapper.find('[role=timer]').exists()).toBe(false)
    await wrapper.get('input[type=checkbox]').setValue(true)
    await wrapper.get('.btn-primary').trigger('click')
    expect(wrapper.get('[role=alert]').text()).toContain('分组')
    await wrapper.get('fieldset input[type=checkbox]').setValue(true)
    await wrapper.get('.btn-primary').trigger('click')
    expect(save).not.toHaveBeenCalled()
    await wrapper.get('.btn-primary').trigger('click')
    await flushPromises()
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ revision: 5, enabled: true, hide_countdown: true, budget: 5000, groups: [12] }))
    expect(wrapper.find('[role=dialog]').exists()).toBe(false)
  })

  it('仪表盘跳转携带档位，充值页按最新进度预填，不覆盖输入', async () => {
    const mine = vi.spyOn(campaignAPI, 'mine').mockResolvedValue({ data: view } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    const dashboard = mount(RechargeCampaignPanel, { global })
    await flushPromises()
    await dashboard.get('.go').trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/purchase', query: { tab: 'recharge', campaign: 4, tier: 1000 } })
    mine.mockResolvedValue({ data: { ...view, principal_fen: 66000 } } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    const checkout = mount(RechargeCampaignPanel, { props: { checkout: true }, global })
    await flushPromises()
    expect(checkout.emitted('select')).toEqual([[340]])
    await checkout.setProps({ amount: 200, eligible: false })
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(checkout.emitted('select')).toEqual([[340]])
    expect(checkout.get('[data-tier="1000"]').attributes('disabled')).toBeDefined()
  })

  it('展示位关闭仍可打开本人账本，详情按需读取', async () => {
    const mine = vi.spyOn(campaignAPI, 'mine').mockResolvedValue({ data: { ...view, config: undefined } } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    const wrapper = mount(RechargeCampaignPanel, { global })
    await flushPromises()
    expect(wrapper.find('.festival').exists()).toBe(false)
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(mine).toHaveBeenLastCalledWith(true)
    expect(wrapper.get('[role=dialog]').text()).toContain('已用 $60')
  })
  it('以服务端时间从预热跨到开始和截止，截止等待响应时撤掉试算和引导', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance', 'Date'] })
    vi.setSystemTime(new Date('2032-01-01'))
    const config = { ...view.config!, start: '2026-12-31T00:00:00+08:00', end: '2026-12-31T00:00:03+08:00' }
    const before = { ...view, config, state: 'before', server_now: '2026-12-30T23:59:58+08:00' }
    const active = { ...view, config, server_now: config.start }
    const mine = vi.spyOn(campaignAPI, 'mine').mockResolvedValueOnce({ data: before } as Awaited<ReturnType<typeof campaignAPI.mine>>)
      .mockResolvedValueOnce({ data: active } as Awaited<ReturnType<typeof campaignAPI.mine>>)
      .mockImplementationOnce(() => new Promise(() => {}))
    const wrapper = mount(RechargeCampaignPanel, { global })
    await flushPromises()
    expect(wrapper.get('[role=timer]').text()).toContain('距开始')
    expect(wrapper.get('[role=timer]').text()).toContain('00:00:02')
    expect(wrapper.find('.go').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(wrapper.get('[role=timer]').text()).toContain('00:00:01')
    expect(mine).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(wrapper.get('[role=timer]').text()).toContain('距结束')
    expect(wrapper.find('.go').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(3000)
    expect(mine).toHaveBeenCalledTimes(3)
    expect(wrapper.find('[role=timer]').exists()).toBe(false)
    expect(wrapper.find('.go').exists()).toBe(false)
    expect(wrapper.emitted('change')?.at(-1)?.[0]).not.toMatchObject({ state: 'active' })
    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('关闭倒计时仍同步活动边界，切回前台重新获取状态', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const data = { ...view, config: { ...view.config!, hide_countdown: true }, server_now: '2027-01-03T23:59:59+08:00' }
    const mine = vi.spyOn(campaignAPI, 'mine').mockResolvedValue({ data } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    const wrapper = mount(RechargeCampaignPanel, { global })
    await flushPromises()
    expect(wrapper.find('[role=timer]').exists()).toBe(false)
    mine.mockResolvedValue({ data: { ...data, state: 'ended' } } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    await vi.advanceTimersByTimeAsync(1000)
    expect(wrapper.find('.go').exists()).toBe(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(mine).toHaveBeenCalledTimes(3)
  })
  it('响应到达前已经跨过截止时间时，不展示旧报价', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const data = { ...view, server_now: '2027-01-03T23:59:59+08:00' }
    vi.spyOn(campaignAPI, 'mine').mockImplementation(async () => {
      await new Promise(resolve => setTimeout(resolve, 1500))
      return { data } as Awaited<ReturnType<typeof campaignAPI.mine>>
    })
    const wrapper = mount(RechargeCampaignPanel, { global })
    await vi.advanceTimersByTimeAsync(1500)
    expect(wrapper.find('.go').exists()).toBe(false)
    expect(wrapper.find('[role=timer]').exists()).toBe(false)
    expect(wrapper.emitted('change')?.flat().some(v => (v as CampaignView)?.state === 'active')).not.toBe(true)
  })
})
