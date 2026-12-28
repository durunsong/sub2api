import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, reactive, watch } from 'vue';
import { beforeEach, expect, it, vi } from 'vitest';
import { useVideoStudio } from './useVideoStudio';
import type { VideoRecord } from './types';
const mocks = vi.hoisted(() => ({
    auth: { user: { id: 7 } },
    prepare: vi.fn(), catalog: vi.fn(), generate: vi.fn(), put: vi.fn(), updateRecord: vi.fn(),
    list: vi.fn(), remove: vi.fn(), close: vi.fn(), follow: vi.fn()
}));
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mocks.auth }));
vi.mock('./api', () => ({ videoStudioAPI: { catalog: mocks.catalog, generate: mocks.generate } }));
vi.mock('./tasks', () => ({ followVideo: mocks.follow }));
vi.mock('./storage', () => ({ createVideoStudioDB: () => mocks }));
vi.mock('@/features/image-studio/imageImport', () => ({ prepareImageImport: mocks.prepare }));
vi.mock('@/features/image-studio/api', () => ({ imageToDataURL: vi.fn() }));
beforeEach(() => {
    vi.resetAllMocks();
    mocks.auth = reactive({ user: { id: 7 } });
    vi.stubGlobal('BroadcastChannel', undefined);
    mocks.catalog.mockResolvedValue({ enabled: true, models: [{ id: '7:video', group_id: 7, model: 'video' }] });
    mocks.list.mockResolvedValue([]);
    mocks.put.mockResolvedValue(undefined);
});
function start() {
    let studio!: ReturnType<typeof useVideoStudio>;
    const wrapper = mount(defineComponent({ setup() { studio = useVideoStudio(); return () => null; } }));
    return { studio, wrapper };
}
it('keeps local history and drafts available when the model catalog is offline', async () => {
    mocks.catalog.mockRejectedValue(new Error('offline'));
    mocks.list.mockImplementation(async (name: string) => name === 'drafts'
        ? [{ id: 'current', sessionId: 'local', prompt: 'my local prompt', parameters: {}, references: [] }]
        : name === 'records' ? [{ id: 'record', sessionId: 'local', status: 'success', createdAt: 1 }] : []);
    const { studio, wrapper } = start();
    await flushPromises();
    expect(studio.prompt.value).toBe('my local prompt');
    expect(studio.records.value).toHaveLength(1);
    expect(studio.error.value).toBe('videoStudio.loadFailed');
    expect(studio.storageError.value).toBe('');
    wrapper.unmount();
});
it('never submits paid work if the initial local request cannot be saved', async () => {
    const { studio, wrapper } = start();
    await flushPromises();
    studio.prompt.value = 'a landscape';
    mocks.put.mockRejectedValue(new Error('QuotaExceededError'));
    await studio.submit();
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(studio.storageError.value).toBe('videoStudio.storageFailed');
    expect(studio.error.value).not.toBe('videoStudio.submitUncertain');
    wrapper.unmount();
});

it.each(['task', 'blob'])('keeps unsaved %s recovery data through a same-user refresh', async kind => {
    const stored = { id: 'r', generationId: 'g', sessionId: 's', status: 'pending', prompt: 'local', createdAt: 1, references: [], parameters: {}, model: {} } as VideoRecord;
    mocks.list.mockImplementation(async (name: string) => name === 'records' ? [stored] : []);
    const { studio, wrapper } = start();
    await flushPromises();
    const pending = { ...stored, taskID: 'paid-task', ...(kind === 'blob' ? { status: 'success' as const, video: new Blob(['output']) } : {}) };
    studio.unsaved.value = { r: pending };
    await studio.load();
    await flushPromises();
    expect(studio.unsaved.value.r?.taskID).toBe('paid-task');
    expect(studio.records.value[0].taskID).toBe('paid-task');
    if (kind === 'blob') expect(studio.records.value[0].video).toBe(pending.video);
    expect(mocks.generate).not.toHaveBeenCalled();
    wrapper.unmount();
});

it('clears unsaved private results when the signed-in account changes', async () => {
    const { studio, wrapper } = start();
    await flushPromises();
    studio.unsaved.value = { r: { id: 'r', taskID: 'private-task', video: new Blob(['private']) } as VideoRecord };
    mocks.auth.user.id = 8;
    await flushPromises();
    expect(studio.unsaved.value).toEqual({});
    expect(studio.records.value).toEqual([]);
    wrapper.unmount();
});

it('does not mutate the new account when an old unsaved result finishes saving', async () => {
    const { studio, wrapper } = start();
    await flushPromises();
    let resolveSave!: (value: boolean) => void;
    mocks.updateRecord.mockImplementationOnce(() => new Promise<boolean>(resolve => { resolveSave = resolve; }));
    const row = { id: 'old', generationId: 'g', taskID: 'old-task', video: new Blob(['old']) } as VideoRecord;
    studio.unsaved.value = { old: row };
    const saving = studio.saveUnsaved(row);
    mocks.auth.user.id = 8;
    await flushPromises();
    studio.storageError.value = 'new-account-error';
    resolveSave(true);
    await saving;
    expect(studio.storageError.value).toBe('new-account-error');
    expect(studio.unsaved.value).toEqual({});
    wrapper.unmount();
});

it('keeps a running task active continuously while submission hands off to polling', async () => {
    const { studio, wrapper } = start();
    await flushPromises();
    const states: number[] = [];
    watch(studio.active, value => states.push(value.length), { flush: 'sync' });
    mocks.updateRecord.mockResolvedValue(true);
    mocks.generate.mockResolvedValue({ id: 'paid-task' });
    mocks.follow.mockImplementation(() => new Promise(() => {}));
    studio.prompt.value = 'A steady shot';
    await studio.submit();
    expect(mocks.follow).toHaveBeenCalledOnce();
    expect(states).not.toContain(0);
    expect(mocks.generate).toHaveBeenCalledOnce();
    wrapper.unmount();
});

it('ignores an older IndexedDB read that finishes after the newest snapshot', async () => {
    const { studio, wrapper } = start();
    await flushPromises();
    let finishOld!: (rows: VideoRecord[]) => void;
    mocks.list.mockImplementationOnce(() => new Promise<VideoRecord[]>(resolve => { finishOld = resolve; }));
    const old = studio.refresh();
    const newest = { id: 'latest', sessionId: 's', createdAt: 2 } as VideoRecord;
    mocks.list.mockImplementation(async (name: string) => name === 'records' ? [newest] : []);
    await studio.refresh();
    finishOld([{ id: 'outdated' } as VideoRecord]);
    await old;
    expect(studio.records.value).toEqual([newest]);
    wrapper.unmount();
});

it('does not restart polling when paused while the submitted task ID is being saved', async () => {
    const { studio, wrapper } = start();
    await flushPromises();
    let finishSave!: (saved: boolean) => void;
    mocks.generate.mockResolvedValue({ id: 'paid-task' });
    mocks.updateRecord.mockImplementation(() => new Promise<boolean>(resolve => { finishSave = resolve; }));
    studio.prompt.value = 'One request only';
    const submission = studio.submit();
    await flushPromises();
    studio.stop(studio.active.value[0]);
    finishSave(true);
    await submission;
    expect(mocks.follow).not.toHaveBeenCalled();
    expect(mocks.generate).toHaveBeenCalledOnce();
    expect(studio.active.value).toEqual([]);
    wrapper.unmount();
});

it('keeps the safe create error on the local record without resubmitting', async () => {
 const { studio, wrapper } = start(); await flushPromises();
 studio.prompt.value = 'a landscape';
 mocks.generate.mockRejectedValue({ status: 502, message: '模型未生成媒体，请修改描述' });
 await studio.submit();
 expect(mocks.generate).toHaveBeenCalledTimes(1);
 expect(mocks.updateRecord).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.objectContaining({ upstreamMessage: '模型未生成媒体，请修改描述' }));
 wrapper.unmount();
});
it('keeps the final lookup error for original-task recovery', async () => {
 const { studio, wrapper } = start(); await flushPromises();
 const record = { id: 'r', generationId: 'g', taskID: 'task', model: { group_id: 7 } } as VideoRecord;
 mocks.follow.mockRejectedValue({ status: 502, message: '暂时不可用，请稍后查询' });
 await studio.resume(record);
 expect(mocks.updateRecord).toHaveBeenCalledWith('r', 'g', expect.objectContaining({ error: 'videoStudio.statusFailed', upstreamMessage: '暂时不可用，请稍后查询' }));
 expect(mocks.generate).not.toHaveBeenCalled();
 wrapper.unmount();
});

it.each([
 ['status', { status: 502, message: '查询暂不可用' }, 'videoStudio.statusFailed', '查询暂不可用'],
 ['download', { status: 502, message: '下载暂不可用' }, 'videoStudio.downloadFailed', '下载暂不可用'],
 ['download', new Error('videoStudio.invalidVideo'), 'videoStudio.invalidVideo', undefined],
 ['metadata', new Error('videoStudio.metadataFailed'), 'videoStudio.metadataFailed', undefined],
 ['metadata', new Error('videoStudio.metadataTimeout'), 'videoStudio.metadataTimeout', undefined],
 ['metadata', new Error('native diagnostic with private data'), 'videoStudio.metadataFailed', undefined],
 ['status', new Error('videoStudio.invalidResponse'), 'videoStudio.invalidResponse', undefined],
])('preserves the %s failure stage and only displayable details', async (stage, error, key, detail) => {
 const { studio, wrapper } = start(); await flushPromises();
 const record = { id: 'r', generationId: 'g', taskID: 'task', model: { group_id: 7 } } as VideoRecord;
 mocks.follow.mockImplementation(async (_record, deps) => { deps.onStage?.(stage); throw error; });
 await studio.resume(record);
 expect(mocks.updateRecord).toHaveBeenCalledWith('r', 'g', { error: key, upstreamMessage: detail });
 expect(mocks.generate).not.toHaveBeenCalled();
 wrapper.unmount();
});

it('deletes only the confirmed video record, preserves the draft, and stays deleted after reopening', async () => {
    const { default: VideoStudio } = await import('./components/VideoStudio.vue');
    const { createI18n } = await import('vue-i18n');
    const { default: zh } = await import('@/i18n/locales/zh/videoStudio');
    const rows = ['lost', 'keep'].map(id => ({ id, sessionId: 's', prompt: id, createdAt: 1, status: 'interrupted', taskID: id, error: 'videoStudio.statusFailed', upstreamMessage: 'Video request not found', references: [], model: {}, parameters: {} }));
    mocks.list.mockImplementation(async name => name === 'records' ? [...rows] : name === 'drafts' ? [{ sessionId: 's', id: 'current', modelID: '7:video', prompt: 'unfinished draft', references: [] }] : []);
    mocks.remove.mockImplementation(async (store, id) => { expect(store).toBe('records'); rows.splice(rows.findIndex(r => r.id === id), 1); });
    const wrapper = mount(VideoStudio, { global: { plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh: { ...zh, common: { loading: '加载中', confirm: '确认', delete: '删除' } } } })], stubs: { Icon: true, BaseDialog: true, PromptLibraryDialog: true, VideoComposer: true, ConfirmDialog: true } } });
    await flushPromises();
    const remove = wrapper.get('[data-video-record="lost"]').findAll('button').find(b => b.text().includes('删除记录'));
    expect(remove).toBeDefined();
    await remove!.trigger('click');
    const confirm = wrapper.getComponent({ name: 'ConfirmDialog' });
    expect(confirm.props('show')).toBe(true);
    confirm.vm.$emit('cancel'); await flushPromises();
    expect(mocks.remove).not.toHaveBeenCalled();
    await remove!.trigger('click'); confirm.vm.$emit('confirm'); await flushPromises();
    expect(wrapper.find('[data-video-record="lost"]').exists()).toBe(false);
    expect(wrapper.find('[data-video-record="keep"]').exists()).toBe(true);
    wrapper.unmount();
    const next = start(); await flushPromises();
    expect(next.studio.entries.value.map(r => r.id)).toEqual(['keep']);
    await next.studio.deleteRecord('keep');
    expect(next.studio.sessions.value).toEqual([]);
    expect(next.studio.prompt.value).toBe('unfinished draft');
    expect(mocks.generate).not.toHaveBeenCalled();
    next.wrapper.unmount();
});

it('keeps an unsaved result if deletion fails and clears its warning only after successful deletion', async () => {
    const row = { id: 'r', sessionId: 's', prompt: 'clip', status: 'success' } as VideoRecord;
    mocks.list.mockImplementation(async name => name === 'records' ? [row] : []);
    const { studio, wrapper } = start(); await flushPromises();
    studio.unsaved.value = { r: row };
    mocks.remove.mockRejectedValueOnce(new Error('storage'));
    await studio.deleteRecord('r');
    expect(studio.unsaved.value.r).toBe(row);
    expect(studio.storageError.value).toBe('videoStudio.deleteFailed');
    mocks.list.mockResolvedValue([]);
    await studio.deleteRecord('r');
    expect(studio.unsaved.value).toEqual({});
    expect(studio.storageError.value).toBe('');
    wrapper.unmount();
});

it('stops retrieval after deleting a running record and ignores a late unsaved result', async () => {
    const { studio, wrapper } = start(); await flushPromises();
    const row = { id: 'r', generationId: 'g', taskID: 'task', model: { group_id: 7 } } as VideoRecord;
    let finish!: (result: unknown) => void;
    mocks.follow.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const polling = studio.resume(row);
    const signal = mocks.follow.mock.calls[0][1].signal as AbortSignal;
    await studio.deleteRecord(row.id);
    expect(signal.aborted).toBe(true);
    finish({ unsaved: true, video: new Blob(['clip']) }); await polling;
    expect(studio.active.value).toEqual([]);
    expect(studio.unsaved.value).toEqual({});
    expect(mocks.generate).not.toHaveBeenCalled();
    wrapper.unmount();
});

it('preserves a legacy draft until its catalog arrives, then reuses and submits the displayed parameters', async () => {
    let deliver!: (catalog: unknown) => void;
    mocks.catalog.mockImplementation(() => new Promise(resolve => { deliver = resolve; }));
    const model = { id: 'alias', model: 'custom', protocol: 'grok', capabilities: {
        standard: { max_resolution: 1080, max_seconds: 15 }, reference: { max_resolution: 480, max_seconds: 8 }, max_frames: 2, max_references: 3
    } };
    const references = ['one', 'two'].map(id => ({ id, name: id, blob: new Blob([id]) }));
    const parameters = { mode: 'frames', size: '1921x1080', seconds: 19, resolution: '1080p' };
    mocks.list.mockImplementation(async store => store === 'drafts' ? [{ id: 'current', modelID: 'alias', prompt: 'draft', parameters, references }] : []);
    const { studio, wrapper } = start();
    await flushPromises();
    expect(studio.parameters.value).toEqual(parameters);
    deliver({ enabled: true, models: [model] });
    await flushPromises();
    const expected = { mode: 'frames', size: '853x480', seconds: 8, resolution: '480' };
    expect(studio.parameters.value).toEqual(expected);
    studio.reuse({ model, prompt: 'reused', parameters, references } as unknown as VideoRecord);
    await studio.submit();
    expect(mocks.generate.mock.calls[0][0]).toMatchObject(expected);
    expect(studio.parameters.value).toEqual(expected);
    expect(studio.references.value).toHaveLength(2);
    wrapper.unmount();
});

it('retains overlong imported prompts and blocks submission until within the UTF-16 limit', async () => {
    const { studio, wrapper } = start();
    await flushPromises();
    const boundary = '🎥'.repeat(16000);
    studio.prompt.value = boundary + 'a';
    await studio.submit();
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(studio.prompt.value).toBe(boundary + 'a');
    studio.prompt.value = boundary;
    expect(studio.canGenerate.value).toBe(true);
    wrapper.unmount();
});

it('updates generation eligibility across loading, model changes and reference removal without discarding images', async () => {
    const models = ['grok-imagine-video-1.5', 'grok-imagine-video-1.5-lite'].map(model => ({ id: model, model, protocol: 'grok' }));
    mocks.catalog.mockResolvedValue({ enabled: true, models });
    const { studio, wrapper } = start();
    expect(studio.canGenerate.value).toBe(false);
    await flushPromises();
    studio.prompt.value = 'pan';
    studio.references.value = ['one', 'two'].map(id => ({ id, name: id, blob: new Blob([id]) }));
    studio.parameters.value = { mode: 'reference', resolution: '1080', size: '1920x1080', seconds: 15 };
    await flushPromises();
    expect(studio.canGenerate.value).toBe(true);
    expect(studio.parameters.value.resolution).toBe('720');
    studio.modelID.value = models[1].id;
    await flushPromises();
    expect(studio.parameters.value.mode).toBe('frames');
    expect(studio.references.value.map(r => r.id)).toEqual(['one', 'two']);
    await studio.submit();
    expect(mocks.generate).not.toHaveBeenCalled();
    studio.removeReference('two');
    await flushPromises();
    expect(studio.parameters.value.size).toBe('auto');
    expect(studio.canGenerate.value).toBe(true);
    wrapper.unmount();
});

const phone = new File(['heic'], 'phone.heic');
const png = new Blob(['png'], { type: 'image/png' });
it('normalizes phone photos, keeps valid references and rechecks frame capacity', async () => {
    const { studio, wrapper } = start();
    await flushPromises();
    mocks.prepare.mockRejectedValueOnce(new Error('imageStudio.errors.importDecode')).mockResolvedValue(png);
    await studio.addReferences([new File(['bad'], 'bad.jpg'), phone]);
    expect(studio.references.value).toEqual([expect.objectContaining({ blob: png, name: 'phone.png' })]);
    expect(studio.error.value).toBe('imageStudio.errors.importDecode');
    studio.removeReference(studio.references.value[0].id);
    await Promise.all([studio.addReferences([phone]), studio.addReferences([phone])]);
    expect(studio.references.value).toHaveLength(1);
    expect(studio.error.value).toBe('videoStudio.referenceLimit');
    wrapper.unmount();
});
it.each(['new', 'open', 'reuse', 'account'])('blocks submission and discards pending references on %s', async change => {
    const { studio, wrapper } = start();
    await flushPromises();
    studio.prompt.value = 'test';
    let finish!: (blob: Blob) => void;
    mocks.prepare.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = studio.addReferences([phone]);
    expect(studio.canGenerate.value).toBe(false);
    await studio.submit();
    expect(mocks.generate).not.toHaveBeenCalled();
    if (change === 'new') studio.newSession();
    if (change === 'open') studio.openSession('other');
    if (change === 'reuse') studio.reuse({ prompt: 'other', model: {}, parameters: {}, references: [] } as unknown as VideoRecord);
    if (change === 'account') mocks.auth.user.id++;
    await flushPromises();
    finish(png);
    await pending;
    expect(studio.references.value).toEqual([]);
    expect(studio.importing.value).toBe(false);
    wrapper.unmount();
});
it('distinguishes bad images from storage failures in mixed image/video uploads', async () => {
    const { studio, wrapper } = start();
    await flushPromises();
    const movie = new File(['video'], 'film.mp4', { type: 'video/mp4' });
    mocks.prepare.mockRejectedValueOnce(new Error('imageStudio.errors.importDecode')).mockResolvedValue(png);
    await studio.uploadAssets([new File(['bad'], 'broken.jpg'), phone, movie]);
    expect(studio.importReport.value).toEqual({ success: 2, failed: 1, reason: 'imageStudio.errors.importDecode' });
    expect(studio.storageError.value).toBe('');
    expect(mocks.put).toHaveBeenCalledWith('assets', expect.objectContaining({ kind: 'image', blob: png, name: 'phone.png' }));
    expect(mocks.put).toHaveBeenCalledWith('assets', expect.objectContaining({ kind: 'video', blob: movie }));
    mocks.put.mockRejectedValueOnce(new Error('native error'));
    await studio.uploadAssets([phone]);
    expect(studio.error.value).toBe('videoStudio.storageFailed');
    wrapper.unmount();
});

it('enforces the 30 MiB total after conversion, independently of source sizes', async () => {
    mocks.catalog.mockResolvedValue({ enabled: true, models: [{ id: '7:video', model: 'grok-imagine-video-1.5' }] });
    const { studio, wrapper } = start();
    await flushPromises();
    studio.parameters.value.mode = 'reference';
    const large = new Blob(['png'], { type: 'image/png' });
    Object.defineProperty(large, 'size', { value: 10 * 1024 * 1024 });
    mocks.prepare.mockResolvedValue(large);
    await studio.addReferences([phone, phone, phone, phone]);
    expect(studio.references.value).toHaveLength(3);
    expect(studio.error.value).toBe('videoStudio.referenceLimit');
    wrapper.unmount();
});
it('does not write delayed video assets into a different account', async () => {
    const { studio, wrapper } = start();
    await flushPromises();
    let finish!: (blob: Blob) => void;
    mocks.prepare.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = studio.uploadAssets([phone, phone]);
    mocks.auth.user.id++;
    await flushPromises();
    finish(png);
    await pending;
    expect(mocks.put).not.toHaveBeenCalledWith('assets', expect.anything());
    expect(mocks.prepare).toHaveBeenCalledTimes(1);
    expect(studio.importing.value).toBe(false);
    wrapper.unmount();
});
