import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { expect, it } from 'vitest';
import VideoEntry from './VideoEntry.vue';
import type { VideoRecord } from '../types';
it('shows the upstream reason literally without interpreting HTML or i18n syntax', () => {
 const record = { id: 'r', createdAt: 1, prompt: 'pan', model: { label: 'Muse' }, parameters: { resolution: '720', seconds: 4 }, references: [], status: 'failed', taskID: 'task', error: 'videoStudio.generationFailed', upstreamMessage: '<img src=x onerror=alert(1)> 请确认 {方案} @user' } as unknown as VideoRecord;
 const wrapper = mount(VideoEntry, { props: { record, running: false, unsaved: false }, global: { plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh: { videoStudio: { generationFailed: '生成失败', regenerate: '重新生成', reuse: '复用', resume: '继续查询' } } } })] } });
 expect(wrapper.text()).toContain(record.upstreamMessage);
 expect(wrapper.find('img').exists()).toBe(false);
 expect(wrapper.text()).not.toContain('继续查询');
});
