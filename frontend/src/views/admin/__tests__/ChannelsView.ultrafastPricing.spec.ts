import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel, CreateChannelRequest, UpdateChannelRequest } from '@/api/admin/channels'
import ChannelsView from '@/views/admin/ChannelsView.vue'
import PricingEntryCard from '@/components/admin/channel/PricingEntryCard.vue'

const { list, create, update, getGroups, showError } = vi.hoisted(() => ({
  list: vi.fn(), create: vi.fn(), update: vi.fn(), getGroups: vi.fn(), showError: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    channels: { list, create, update },
    groups: { getAll: getGroups },
    settings: { getWebSearchEmulationConfig: vi.fn().mockResolvedValue({ enabled: false }) }
  }
}))
vi.mock('@/api/admin/channels', () => ({
  default: { getModelDefaultPricing: vi.fn().mockResolvedValue({ found: false }) }
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key })
}))

function mountView() {
  return mount(ChannelsView, {
    global: {
      stubs: {
        AppLayout: defineComponent({ template: '<main><slot /></main>' }),
        TablePageLayout: defineComponent({
          template: '<section><slot name="filters" /><slot name="table" /><slot name="pagination" /></section>'
        }),
        BaseDialog: defineComponent({
          props: ['show'], template: '<section v-if="show"><slot /><slot name="footer" /></section>'
        }),
        DataTable: defineComponent({
          props: ['data'],
          template: '<div v-for="row in data" :key="row.id"><slot name="cell-actions" :row="row" /></div>'
        }),
        Pagination: true, ConfirmDialog: true, EmptyState: true,
        Select: true, Icon: true, PlatformIcon: true
      }
    }
  })
}

type View = ReturnType<typeof mountView>

async function clickButton(wrapper: View, text: string) {
  const button = wrapper.findAll('button').find(button => button.text() === text)
  expect(button).toBeDefined()
  await button!.trigger('click')
  await flushPromises()
}

function multiplierInput(wrapper: View) {
  return wrapper.findAll('label')
    .find(label => label.text() === 'admin.channels.form.ultrafastMultiplier')!
    .element.parentElement!.querySelector('input')!
}

function makeChannel(): Channel {
  return {
    id: 1, name: 'Ultra Fast channel', description: '', status: 'active',
    billing_model_source: 'channel_mapped', restrict_models: false,
    features_config: {}, group_ids: [22], model_pricing: [], model_mapping: {},
    apply_pricing_to_account_stats: false, account_stats_pricing_rules: [],
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z'
  }
}

describe('ChannelsView Ultra Fast pricing', () => {
  let stored: Channel[]

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    stored = []
    list.mockImplementation(async () => ({ items: stored, total: stored.length }))
    getGroups.mockResolvedValue([{ id: 22, name: 'OpenAI group', platform: 'openai', rate_multiplier: 1 }])
    create.mockImplementation(async (request: CreateChannelRequest) => {
      stored = [{ ...makeChannel(), ...request } as Channel]
      return stored[0]
    })
    update.mockImplementation(async (_id: number, request: UpdateChannelRequest) => {
      stored = [{ ...stored[0], ...request } as Channel]
      return stored[0]
    })
  })

  async function createPricingForm() {
    const wrapper = mountView()
    await flushPromises()
    await clickButton(wrapper, 'admin.channels.createChannel')
    await wrapper.get('input[required]').setValue('Ultra Fast channel')
    await wrapper.findAll('label').find(label => label.text() === 'admin.groups.platforms.openai')!
      .get('input[type="checkbox"]').setValue(true)
    await clickButton(wrapper, 'admin.groups.platforms.openai')
    await wrapper.findAll('label').find(label => label.text().includes('OpenAI group'))!
      .get('input[type="checkbox"]').setValue(true)
    await wrapper.findAll('button').filter(button => button.text() === '+ common.add').at(-1)!.trigger('click')
    await flushPromises()
    const modelInput = wrapper.get('input[placeholder="admin.channels.form.modelsPlaceholder"]')
    await modelInput.setValue('gpt-6-astra')
    await modelInput.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    return wrapper
  }

  it('preserves plaza restrictions on mapping-only models when editing the channel', async () => {
    const modes = { openai: { alias: 'hidden', target: 'official' } }
    stored = [{ ...makeChannel(), model_mapping: { openai: { Alias: 'Target' } }, features_config: { model_plaza_modes: modes } }]
    const wrapper = mountView()
    await flushPromises()
    await clickButton(wrapper, 'common.edit')
    await wrapper.get('#channel-form').trigger('submit')
    await flushPromises()
    expect(update.mock.lastCall![1].features_config.model_plaza_modes).toEqual(modes)
    wrapper.unmount()
  })

  it('keeps separate plaza overrides on a shared card across saves', async () => {
    const wrapper = await createPricingForm()
    const input = wrapper.getComponent(PricingEntryCard).get('input[placeholder=""]')
    await input.setValue('Second')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    await wrapper.get('[data-plaza-model="gpt-6-astra"]').setValue('official')
    await wrapper.get('[data-plaza-model="Second"]').setValue('hidden')
    await wrapper.get('#channel-form').trigger('submit')
    await flushPromises()
    expect(create.mock.calls[0][0].features_config.model_plaza_modes).toEqual({ openai: { 'gpt-6-astra': 'official', second: 'hidden' } })
    await clickButton(wrapper, 'common.edit')
    await clickButton(wrapper, 'admin.groups.platforms.openai')
    const select = wrapper.get('[data-plaza-model="Second"]')
    expect((select.element as HTMLSelectElement).value).toBe('hidden')
    await select.setValue('')
    await wrapper.get('#channel-form').trigger('submit')
    await flushPromises()
    expect(update.mock.lastCall![1].features_config.model_plaza_modes).toEqual({ openai: { 'gpt-6-astra': 'official' } })
    wrapper.unmount()
  })

  it('applies plaza modes to selected models only and persists the result through the channel form', async () => {
    const wrapper = await createPricingForm()
    const input = wrapper.getComponent(PricingEntryCard).get('input[placeholder=""]')
    for (const name of ['Second', 'Third']) {
      await input.setValue(name)
      await input.trigger('keydown', { key: 'Enter' })
    }
    await flushPromises()
    const all = wrapper.get<HTMLInputElement>('[aria-label="admin.channels.form.plazaSelectAll"]')
    const batch = wrapper.get<HTMLSelectElement>('[aria-label="admin.channels.form.plazaBatch"]')
    const mode = (name: string) => wrapper.get<HTMLSelectElement>(`[data-plaza-model="${name}"]`)
    expect(batch.element.disabled).toBe(true)
    await mode('Third').setValue('actual')
    await wrapper.get('[data-plaza-select="Second"]').setValue(true)
    await wrapper.get('[data-plaza-select="gpt-6-astra"]').setValue(true)
    expect(all.element.indeterminate).toBe(true)
    await batch.setValue('hidden')
    expect(mode('Second').element.value).toBe('hidden')
    expect(mode('gpt-6-astra').element.value).toBe('hidden')
    expect(mode('Third').element.value).toBe('actual')
    expect(create).not.toHaveBeenCalled()
    await wrapper.get('#channel-form').trigger('submit')
    await flushPromises()
    expect(create.mock.lastCall![0].features_config.model_plaza_modes).toEqual({
      openai: { 'gpt-6-astra': 'hidden', second: 'hidden', third: 'actual' }
    })
    await clickButton(wrapper, 'common.edit')
    await clickButton(wrapper, 'admin.groups.platforms.openai')
    expect(mode('Second').element.value).toBe('hidden')
    expect(wrapper.get<HTMLSelectElement>('[aria-label="admin.channels.form.plazaBatch"]').element.disabled).toBe(true)
    wrapper.unmount()
  })

  it('selects only the current card, drops removed selections and can restore global display', async () => {
    const wrapper = await createPricingForm()
    const first = wrapper.getComponent(PricingEntryCard)
    const input = first.get('input[placeholder=""]')
    await input.setValue('Second')
    await input.trigger('keydown', { key: 'Enter' })
    await wrapper.findAll('button').filter(button => button.text() === '+ common.add').at(-1)!.trigger('click')
    const other = wrapper.findAllComponents(PricingEntryCard)[1]
    const otherInput = other.get('input[placeholder="admin.channels.form.modelsPlaceholder"]')
    await otherInput.setValue('Other')
    await otherInput.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    const all = first.get<HTMLInputElement>('[aria-label="admin.channels.form.plazaSelectAll"]')
    const batch = first.get<HTMLSelectElement>('[aria-label="admin.channels.form.plazaBatch"]')
    await all.setValue(true)
    expect(other.get<HTMLSelectElement>('[aria-label="admin.channels.form.plazaBatch"]').element.disabled).toBe(true)
    for (const mode of ['official', 'actual', '']) {
      await batch.setValue(mode)
      expect(first.get<HTMLSelectElement>('[data-plaza-model="Second"]').element.value).toBe(mode)
      expect(first.get<HTMLSelectElement>('[data-plaza-model="gpt-6-astra"]').element.value).toBe(mode)
      expect(other.get<HTMLSelectElement>('[data-plaza-model="Other"]').element.value).toBe('')
    }
    await input.trigger('keydown', { key: 'Backspace' })
    await input.setValue('Third')
    await input.trigger('keydown', { key: 'Enter' })
    expect(all.element.indeterminate).toBe(true)
    expect(first.get<HTMLInputElement>('[data-plaza-select="Third"]').element.checked).toBe(false)
    await batch.setValue('hidden')
    await clickButton(wrapper, 'admin.channels.form.plazaClear')
    expect(batch.element.disabled).toBe(true)
    expect(all.element.indeterminate).toBe(false)
    await wrapper.get('#channel-form').trigger('submit')
    await flushPromises()
    expect(create.mock.lastCall![0].features_config.model_plaza_modes).toEqual({ openai: { 'gpt-6-astra': 'hidden' } })
    wrapper.unmount()
  })

  async function setMultiplier(wrapper: View, value: string) {
    multiplierInput(wrapper).value = value
    multiplierInput(wrapper).dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
  }

  it('persists, reopens, updates and clears the multiplier through the real pricing card', async () => {
    const wrapper = await createPricingForm()
    await setMultiplier(wrapper, '3')
    await wrapper.get('#channel-form').trigger('submit')
    await flushPromises()
    expect(showError).not.toHaveBeenCalled()
    expect(create).toHaveBeenCalledOnce()
    expect(create.mock.calls[0][0].model_pricing[0].ultrafast_multiplier).toBe(3)

    for (const [previous, next] of [['3', '1.25'], ['1.25', '']]) {
      await clickButton(wrapper, 'common.edit')
      await clickButton(wrapper, 'admin.groups.platforms.openai')
      expect(multiplierInput(wrapper).value).toBe(previous)
      await setMultiplier(wrapper, next)
      await wrapper.get('#channel-form').trigger('submit')
      await flushPromises()
      expect(showError).not.toHaveBeenCalled()
      expect(update.mock.lastCall![1].model_pricing[0].ultrafast_multiplier).toBe(next ? Number(next) : null)
    }
    await clickButton(wrapper, 'common.edit')
    await clickButton(wrapper, 'admin.groups.platforms.openai')
    expect(multiplierInput(wrapper).value).toBe('')
    wrapper.unmount()
  })

  it.each(['0', '-1', '1000000', '0.0000004', '1.00000000000000001'])('rejects an unrepresentable multiplier %s before sending a request', async value => {
    const wrapper = await createPricingForm()
    await setMultiplier(wrapper, value)
    await wrapper.get('#channel-form').trigger('submit')
    await flushPromises()
    expect(showError).toHaveBeenCalledWith(expect.stringContaining('admin.channels.form.multiplierPositive'))
    expect(create).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('shows Ultra Fast only for OpenAI channel pricing', async () => {
    const wrapper = await createPricingForm()
    const entry = wrapper.findComponent(PricingEntryCard).props('entry')
    for (const [platform, enabled, visible] of [
      ['openai', true, true], ['anthropic', true, false], ['openai', false, false]
    ] as const) {
      const card = mount(PricingEntryCard, { props: { entry, platform, enableTierMultipliers: enabled } })
      expect(card.text().includes('admin.channels.form.ultrafastMultiplier')).toBe(visible)
      card.unmount()
    }
    wrapper.unmount()
  })
})
