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
    revision: 5, campaign: 4, locked: true, enabled: true,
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
  it('已发布预热可修改全部规则，开始后仅固定起点，七个页面可预览和关闭', async () => {
    const data = { ...view, state: 'before', server_now: '2026-12-30T00:00:00+08:00', config: { ...view.config!, groups: [12] } }
    const admin = vi.spyOn(campaignAPI, 'admin').mockResolvedValue({ data } as Awaited<ReturnType<typeof campaignAPI.admin>>)
    const save = vi.spyOn(campaignAPI, 'save').mockResolvedValue({ data: data.config } as Awaited<ReturnType<typeof campaignAPI.save>>)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const wrapper = mount(RechargeCampaignEditor, { global })
    await flushPromises()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.get('fieldset').attributes('disabled')).toBeUndefined()
    expect(wrapper.get('input[type=datetime-local]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[aria-label="第1档门槛"]').setValue('450')
    await wrapper.get('[aria-label="第1档奖励"]').setValue('200')
    expect(wrapper.findAll('[aria-label="预览页面"] option')).toHaveLength(7)
    for (const page of ['keys', 'orders', 'redeem', 'subscriptions']) {
      await wrapper.get('[aria-label="预览页面"]').setValue(page)
      expect(wrapper.find('.festival').exists()).toBe(true)
      await wrapper.get(`[data-page="${page}"]`).setValue(false)
      expect(wrapper.find('.festival').exists()).toBe(false)
    }
    admin.mockResolvedValue({ data: { ...data, state: 'active', server_now: data.config.start } } as Awaited<ReturnType<typeof campaignAPI.admin>>)
    await wrapper.get('.btn-primary').trigger('click')
    await flushPromises()
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ hide_keys: true, hide_orders: true, revision: 5, focus: 450, tiers: [{ amount: 450, gift: 200 }, { amount: 1000, gift: 388 }] }))
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.get('input[type=datetime-local]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('fieldset').attributes('disabled')).toBeUndefined()
  })
  it('提前结束需确认，且不会提交未保存的编辑', async () => {
    vi.spyOn(campaignAPI, 'admin').mockResolvedValue({ data: view } as Awaited<ReturnType<typeof campaignAPI.admin>>)
    const save = vi.spyOn(campaignAPI, 'save').mockResolvedValue({ data: view.config! } as Awaited<ReturnType<typeof campaignAPI.save>>)
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    const wrapper = mount(RechargeCampaignEditor, { global })
    await flushPromises()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    await wrapper.get('[aria-label="第1档奖励"]').setValue('200')
    const finish = wrapper.findAll('button').find(button => button.text() === '提前结束')!
    await finish.trigger('click')
    expect(save).not.toHaveBeenCalled()
    await finish.trigger('click')
    await flushPromises()
    expect(save).toHaveBeenCalledWith({ ...view.config, enabled: false, ended_early: true })
  })
  it.each(['keys', 'subscriptions', 'orders', 'redeem'] as const)('%s 独立于仪表盘并遵守展示开关', async (page) => {
    const data = { ...view, config: { ...view.config!, dashboard: false } }
    const mine = vi.spyOn(campaignAPI, 'mine').mockResolvedValue({ data } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    const panel = mount(RechargeCampaignPanel, { props: { page }, global })
    await flushPromises()
    expect(panel.find('.festival').exists()).toBe(true)
    mine.mockResolvedValue({ data: { ...view, config: { ...view.config!, [`hide_${page}`]: true } } } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    await panel.vm.refresh()
    await flushPromises()
    expect(panel.find('.festival').exists()).toBe(false)
    if (page === 'orders') expect(panel.text()).toContain('赠金明细')
  })
  it('独立配置：无组不能发布，取消确认不保存，提交使用分组 ID 与版本', async () => {
    vi.spyOn(campaignAPI, 'admin').mockResolvedValue({ data: { ...view, config: { ...view.config!, locked: false, enabled: false }, state: 'draft' } } as Awaited<ReturnType<typeof campaignAPI.admin>>)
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
    expect(checkout.text()).toBe('')
    expect(checkout.emitted('change')?.at(-1)?.[0]).toBeUndefined()
  })

  it('使用页展示跨期汇总、全部流水和抵扣记录，支持日期查询、翻页、重置', async () => {
    vi.spyOn(campaignAPI, 'mine').mockResolvedValue({ data: { ...view, today_used: 0.00000001 } } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    const ledger = vi.spyOn(campaignAPI, 'ledger').mockResolvedValue({ data: { as_of: '2027-01-01T03:04:05.123456Z', total: 21, items: [
      { kind: 'grant', name: '迎新', order_id: 1, amount: 940, created_at: '2026-12-31T16:02:03Z' },
      { kind: 'spend', name: '迎新', order_id: 1, amount: 0.00000001, request_id: 'req-test', api_key_id: 123, group_id: 7, created_at: '2026-12-31T16:02:04Z' },
    ] } } as Awaited<ReturnType<typeof campaignAPI.ledger>>)
    const wrapper = mount(RechargeCampaignPanel, { props: { usage: true }, global })
    await flushPromises()
    expect(wrapper.text()).toContain('今日抵扣')
    expect(wrapper.text()).toContain('$0.00000001')
    expect(ledger).not.toHaveBeenCalled()
    const click = async (label: string) => {
      await wrapper.findAll('button').find(b => b.text().includes(label))!.trigger('click')
      await flushPromises()
    }
    await click('全部赠金流水')
    const dialog = wrapper.get('[role=dialog]')
    for (const text of ['+$940.00', '−$0.00000001', '2027-01-01 00:02:03', 'Key #123', 'req-test']) expect(dialog.text()).toContain(text)
    const dates = dialog.findAll('input[type=date]')
    await dates[0].setValue('2027-01-02')
    await dates[1].setValue('2027-01-01')
    await dialog.get('form').trigger('submit')
    await flushPromises()
    expect(dialog.text()).toContain('开始日期不能晚于结束日期')
    expect(ledger).toHaveBeenCalledTimes(1)
    await dates[0].setValue('2027-01-01')
    await dialog.get('form').trigger('submit')
    await flushPromises()
    await click('下一页')
    expect(ledger).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, as_of: '2027-01-01T03:04:05.123456Z', start_date: '2027-01-01', end_date: '2027-01-01' }))
    await click('重置')
    expect(ledger.mock.lastCall?.[0].as_of).toBeUndefined()
    expect(ledger).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, start_date: '', end_date: '' }))
  })
  it('抵扣记录入口只查抵扣，失败重试后过期响应不能覆盖重置结果', async () => {
    vi.spyOn(campaignAPI, 'mine').mockResolvedValue({ data: view } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    type Page = Awaited<ReturnType<typeof campaignAPI.ledger>>
    let finish!: (value: Page) => void
    const ledger = vi.spyOn(campaignAPI, 'ledger')
      .mockRejectedValueOnce(new Error('timeout'))
      .mockImplementationOnce(() => new Promise<Page>(resolve => { finish = resolve }))
      .mockResolvedValueOnce({ data: { total: 0, items: [] } } as Page)
    const wrapper = mount(RechargeCampaignPanel, { props: { usage: true }, global })
    await flushPromises()
    await wrapper.findAll('button').find(b => b.text() === '抵扣记录')!.trigger('click')
    await flushPromises()
    expect(ledger).toHaveBeenCalledWith(expect.objectContaining({ kind: 'spend' }))
    const dialog = wrapper.get('[role=dialog]')
    await dialog.get('[role=alert] button').trigger('click')
    await dialog.findAll('button').find(b => b.text() === '重置')!.trigger('click')
    await flushPromises()
    expect(ledger).toHaveBeenLastCalledWith(expect.objectContaining({ kind: '' }))
    finish({ data: { total: 50, items: [] } } as Page)
    await flushPromises()
    expect(dialog.text()).toContain('共 0 条')
    expect(dialog.text()).toContain('没有符合条件的赠金流水')
  })
  it('隐藏使用页活动栏时不残留活动入口', async () => {
    vi.spyOn(campaignAPI, 'mine').mockResolvedValue({ data: { ...view, config: { ...view.config!, hide_usage: true } } } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    const wrapper = mount(RechargeCampaignPanel, { props: { usage: true }, global })
    await flushPromises()
    expect(wrapper.find('.festival').exists()).toBe(false)
    expect(wrapper.text()).toBe('')
  })
  it('展示位关闭仍可打开本人账本，详情按需读取', async () => {
    const mine = vi.spyOn(campaignAPI, 'mine').mockResolvedValue({ data: { ...view, config: undefined } } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    const wrapper = mount(RechargeCampaignPanel, { props: { historyOnly: true }, global })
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
    expect(wrapper.emitted('change')?.at(-1)?.[0]).toBeUndefined()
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
  it.each(['paused', 'ended', 'draft', 'exhausted', 'incompatible'])('有历史也在 %s 时完整退场', async state => {
    vi.spyOn(campaignAPI, 'mine').mockResolvedValue({ data: { ...view, state } } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    for (const props of [{}, { usage: true }, { checkout: true }]) {
      const wrapper = mount(RechargeCampaignPanel, { props, global })
      await flushPromises()
      expect(wrapper.text()).toBe('')
      expect(wrapper.emitted('select')).toBeUndefined()
      expect(wrapper.emitted('change')?.at(-1)?.[0]).toBeUndefined()
    }
  })
  it('隐藏充值展示位时不跳转、不自动填金额、不向结算区提供报价', async () => {
    vi.spyOn(campaignAPI, 'mine').mockResolvedValue({ data: { ...view, config: { ...view.config!, checkout: false } } } as Awaited<ReturnType<typeof campaignAPI.mine>>)
    const dashboard = mount(RechargeCampaignPanel, { global })
    const checkout = mount(RechargeCampaignPanel, { props: { checkout: true }, global })
    await flushPromises()
    expect(dashboard.find('.festival').exists()).toBe(true)
    expect(dashboard.find('.go').exists()).toBe(false)
    expect(checkout.text()).toBe('')
    expect(checkout.emitted('select')).toBeUndefined()
    expect(checkout.emitted('change')?.at(-1)?.[0]).toBeUndefined()
  })
  it('跨截止时间的在途刷新不能重新展示已结束活动', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    type Response = Awaited<ReturnType<typeof campaignAPI.mine>>
    const data = { ...view, server_now: '2027-01-03T23:59:59+08:00' }
    let resolveLate!: (v: Response) => void
    vi.spyOn(campaignAPI, 'mine').mockResolvedValueOnce({ data } as Response)
      .mockImplementationOnce(() => new Promise(resolve => { resolveLate = resolve }))
      .mockResolvedValue({ data: { ...data, state: 'ended' } } as Response)
    const panel = mount(RechargeCampaignPanel, { props: { usage: true }, global })
    await flushPromises()
    expect(panel.find('.festival').exists()).toBe(true)
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(1000)
    resolveLate({ data: view } as Response)
    await flushPromises()
    expect(panel.text()).toBe('')
    expect(panel.emitted('change')?.at(-1)?.[0]).toBeUndefined()
  })
  it('不预热时到点出现，刷新发现总开关关闭时清除报价，恢复后自动出现', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    type Response = Awaited<ReturnType<typeof campaignAPI.mine>>
    const mine = vi.spyOn(campaignAPI, 'mine').mockResolvedValueOnce({ data: { ...view, state: 'before', config: undefined,
      next_transition: view.config!.start, server_now: '2026-12-30T23:59:58+08:00' } } as Response)
      .mockResolvedValueOnce({ data: view } as Response)
      .mockResolvedValueOnce({ data: { ...view, config: { ...view.config!, enabled: false } } } as Response)
      .mockResolvedValue({ data: view } as Response)
    const wrapper = mount(RechargeCampaignPanel, { props: { checkout: true }, global })
    await flushPromises()
    expect(wrapper.text()).toBe('')
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.find('.festival').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(60000)
    expect(wrapper.text()).toBe('')
    expect(wrapper.emitted('change')?.at(-1)?.[0]).toBeUndefined()
    await vi.advanceTimersByTimeAsync(60000)
    expect(mine).toHaveBeenCalledTimes(4)
    expect(wrapper.find('.festival').exists()).toBe(true)
  })
  it('临近未预热活动开始时刷新失败，保留服务端已告知的边界', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    type Response = Awaited<ReturnType<typeof campaignAPI.mine>>
    const mine = vi.spyOn(campaignAPI, 'mine').mockResolvedValueOnce({ data: { ...view, state: 'before', config: undefined,
      next_transition: view.config!.start, server_now: '2026-12-30T23:58:59+08:00' } } as Response)
      .mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ data: view } as Response)
    const panel = mount(RechargeCampaignPanel, { global })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(60000)
    expect(panel.text()).toBe('')
    await vi.advanceTimersByTimeAsync(1000)
    expect(mine).toHaveBeenCalledTimes(3)
    expect(panel.find('.festival').exists()).toBe(true)
  })
  it('后台卸载后返回的请求不应重建定时器', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const admin = vi.spyOn(campaignAPI, 'admin').mockResolvedValue({ data: { ...view, server_now: '2027-01-03T23:59:59+08:00' } } as Awaited<ReturnType<typeof campaignAPI.admin>>)
    const editor = mount(RechargeCampaignEditor, { global })
    editor.unmount()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(1000)
    expect(admin).toHaveBeenCalledTimes(1)
  })
  it('往期模板仅复制规则和展示，使用当前版本，不带入时间、预算、分组或模拟进度', async () => {
    const template = { ...view.config!, name: '往期福利', revision: 2, campaign: 1, percent: 18, groups: [12], theme: 'jade' }
    vi.spyOn(campaignAPI, 'admin').mockResolvedValue({ data: { ...view, state: 'ended', templates: [view.config, template] } } as Awaited<ReturnType<typeof campaignAPI.admin>>)
    const save = vi.spyOn(campaignAPI, 'save').mockResolvedValue({ data: view.config! } as Awaited<ReturnType<typeof campaignAPI.save>>)
    const wrapper = mount(RechargeCampaignEditor, { global })
    await flushPromises()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('.festival').exists()).toBe(false)
    await wrapper.get('[aria-label="往期模板"]').setValue('1')
    await wrapper.get('[aria-label="新活动名称"]').setValue('春节充值礼')
    await wrapper.get('[data-reuse]').trigger('click')
    expect(wrapper.get('[role=status]').text()).toContain('春节充值礼')
    expect(wrapper.get('.festival').text()).toContain('春节充值礼')
    expect(wrapper.get('.festival').text()).toContain('已充 ¥0')
    const dates = wrapper.findAll('input[type=datetime-local]')
    expect((dates[0].element as HTMLInputElement).value).toBe('')
    await dates[0].setValue('2027-02-01T00:00')
    await dates[1].setValue('2027-02-08T00:00')
    await wrapper.get('[aria-label="预览状态"]').setValue('paused')
    expect(wrapper.find('.festival').exists()).toBe(false)
    await wrapper.get('.btn-primary').trigger('click')
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ revision: 5, campaign: 4, name: '春节充值礼', enabled: false,
      locked: false, start: '2027-02-01T00:00:00+08:00', budget: 0, groups: [], theme: 'jade', percent: 18 }))
  })
})
