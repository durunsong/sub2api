import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import { videoOptions } from '../parameters'
import VideoComposer from './VideoComposer.vue'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
it('closes settings on composer clicks, Escape and tab deactivation, but not inside settings', async () => {
  const wrapper = mount(VideoComposer, { attachTo: document.body, props: { prompt:'', modelID:'base', models:[], options:videoOptions({model:'grok-imagine-video',protocol:'grok'},{resolution:'720',size:'auto',seconds:6,mode:'frames'},0), parameters:{resolution:'720',size:'auto',seconds:6,mode:'frames'}, references:[], canGenerate:false, running:false, inline:true, active:true }, global:{stubs:{Select:true,Icon:true,VideoSettings:{template:'<button data-setting>control</button>'}}} })
  const trigger = wrapper.get('.video-parameter-trigger')
  await trigger.trigger('click')
  const control = document.querySelector('[data-setting]')!
  control.dispatchEvent(new Event('pointerdown',{bubbles:true}))
  await nextTick()
  expect(document.querySelector('.video-settings-popover')).not.toBeNull()
  await wrapper.get('textarea').trigger('pointerdown')
  expect(document.querySelector('.video-settings-popover')).toBeNull()
  await trigger.trigger('click')
  await wrapper.setProps({active:false})
  expect(document.querySelector('.video-settings-popover')).toBeNull()
  await wrapper.setProps({active:true})
  await trigger.trigger('click')
  document.querySelector('[data-setting]')!.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
  await nextTick()
  expect(document.querySelector('.video-settings-popover')).toBeNull()
  expect(document.activeElement).toBe(trigger.element)
  wrapper.unmount()
})

it('shows the active limits and locks the source aspect ratio for one Grok frame', async () => {
  const model = {id:'base', model:'grok-imagine-video', label:'Base', group_id:1, group_name:'Video', protocol:'grok' as const}
  const parameters = { resolution:'720', size:'auto', seconds:6, mode:'frames' as const }
  const wrapper = mount(VideoComposer, { props: {prompt:'', modelID:model.id, models:[model], options:videoOptions(model,parameters,1), parameters, references:[{id:'a',name:'A',blob:new Blob()}], canGenerate:false, running:false, inline:true}, global:{stubs:{Select:true,Icon:true,VideoMedia:true,Teleport:true}} })
  await wrapper.get('.video-parameter-trigger').trigger('click')
  expect(wrapper.get('textarea').attributes('maxlength')).toBe('32000')
  expect(wrapper.findAll('input[type=number]')).toHaveLength(1)
  expect(wrapper.get('input[type=range]').attributes('max')).toBe('15')
  expect(wrapper.findAll('.video-ratio').every(button => button.attributes('disabled') !== undefined)).toBe(true)
  expect(wrapper.get('.video-ratio[aria-pressed=true]').text()).toContain('videoStudio.auto')
  expect(wrapper.find('.video-settings').text()).not.toContain('1080p')
  wrapper.unmount()
})
