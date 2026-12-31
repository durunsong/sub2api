import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CampaignBanner from '../CampaignBanner.vue'
import { campaignQuote, type CampaignView } from '@/api/rechargeCampaign'

const view = {
  state: 'active', principal_fen: 50000, granted: 940, available: 1,
  config: { enabled: true, locked: true, checkout: true, name: '元旦', title: '最高送 {上限}', progress: '再充 {还差} 可再得 {再得}', cap: '已达标 {已赠}', focus: 500,
    groups: [3], multiplier: 5, tiers: [{ amount: 500, gift: 188 }, { amount: 1000, gift: 388 }], end: '2027-01-04T00:00:00+08:00' }
} as CampaignView

describe('累计充值活动', () => {
  it('只补权益差额，不按可用赠金或单笔金额重复发', () => {
    expect(campaignQuote({ ...view, config: { ...view.config!, checkout: false } }, 500)).toBe(0)
    expect(campaignQuote(view, 499.99)).toBe(0)
    expect(campaignQuote(view, 1000)).toBe(1000)
    expect(campaignQuote({ ...view, state: 'paused' }, 1000)).toBe(0)
  })
  it('采用服务端美分报价，预算不足时不展示预计赠金、不引导该档', () => {
    expect(campaignQuote({ ...view, credit_cents: { 1000: 194001 } }, 500)).toBe(1000.01)
    const limited = { ...view, unfunded: [1000] }
    expect(campaignQuote(limited, 500)).toBe(0)
    const wrapper = mount(CampaignBanner, { props: { view: limited, checkout: true } })
    expect(wrapper.get('[data-tier="1000"]').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('预算不足')
  })
  it('下一档仅预填差额，达标不再引导充值', async () => {
    const wrapper = mount(CampaignBanner, { props: { view, checkout: true } })
    expect(wrapper.text()).toContain('再充 ¥500 可再得 $1000')
    await wrapper.get('[data-tier="1000"]').trigger('click')
    expect(wrapper.emitted('select')).toEqual([[500]])
    await wrapper.setProps({ view: { ...view, principal_fen: 150000, granted: 1940 } })
    expect(wrapper.text()).toContain('已达标 $1940')
    expect(wrapper.findAll('[data-tier]:enabled')).toHaveLength(0)
  })
  it('改档后只提示有增量的档位，不误报达标或自动补发', async () => {
    const wrapper = mount(CampaignBanner, { props: { view: { ...view, principal_fen: 100000 }, checkout: true } })
    expect(wrapper.text()).toContain('下一笔符合条件的充值可补差 $1000')
    await wrapper.setProps({ view: { ...view, granted: 2000 } })
    expect(wrapper.text()).not.toContain('可再得 $0')
    expect(wrapper.get('[data-tier="1000"]').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('已获赠 $2000')
  })
  it('倒计时支持自定义标签、多天和展示开关，暂停不倒数', async () => {
    const config = { ...view.config!, end_label: '福利截止还剩' }
    const data = { ...view, config, server_now: '2027-01-01T22:57:56+08:00' }
    const wrapper = mount(CampaignBanner, { props: { view: data } })
    expect(wrapper.get('[role=timer]').text()).toContain('福利截止还剩')
    expect(wrapper.get('[role=timer]').text()).toContain('2 天 01:02:04')
    await wrapper.setProps({ view: { ...data, state: 'paused' } })
    expect(wrapper.find('[role=timer]').exists()).toBe(false)
    await wrapper.setProps({ view: { ...data, config: { ...config, hide_countdown: true } } })
    expect(wrapper.find('[role=timer]').exists()).toBe(false)
    wrapper.unmount()
  })
})
