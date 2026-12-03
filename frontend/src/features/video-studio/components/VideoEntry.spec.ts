import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { expect, it } from 'vitest';
import VideoEntry from './VideoEntry.vue';
import type { VideoRecord } from '../types';
import zh from '@/i18n/locales/zh/videoStudio';
it('shows the upstream reason literally without interpreting HTML or i18n syntax', () => {
 const record = { id: 'r', createdAt: 1, prompt: 'pan', model: { label: 'Muse' }, parameters: { resolution: '720', seconds: 4 }, references: [], status: 'failed', taskID: 'task', error: 'videoStudio.generationFailed', upstreamMessage: '<img src=x onerror=alert(1)> 请确认 {方案} @user' } as unknown as VideoRecord;
 const wrapper = mount(VideoEntry, { props: { record, running: false, unsaved: false }, global: { plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh: { videoStudio: { generationFailed: '生成失败', regenerate: '重新生成', reuse: '复用', resume: '继续查询', deleteRecord: '删除记录' } } } })] } });
 expect(wrapper.text()).toContain(record.upstreamMessage);
 expect(wrapper.find('img').exists()).toBe(false);
 expect(wrapper.text()).not.toContain('继续查询');
});

it.each([
 ['videoStudio.downloadFailed', '视频已生成，但下载失败'],
 ['videoStudio.metadataFailed', '浏览器无法解析'],
 ['videoStudio.metadataTimeout', '解析超时'],
])('shows %s with recovery of the original task', async (error, text) => {
 const record = { id: 'r', createdAt: 1, prompt: 'pan', model: { label: 'Muse' }, parameters: { resolution: '480', seconds: 8 }, references: [], status: 'pending', taskID: 'task', error } as unknown as VideoRecord;
 const wrapper = mount(VideoEntry, { props: { record, running: false, unsaved: false }, global: { plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh } })] } });
 expect(wrapper.text()).toContain(text);
 const resume = wrapper.findAll('button').find(button => button.text() === '继续获取结果');
 expect(resume).toBeDefined();
 await resume!.trigger('click');
 expect(wrapper.emitted('resume')).toHaveLength(1);
 expect(wrapper.emitted('retry')).toBeUndefined();
});
