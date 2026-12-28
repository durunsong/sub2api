import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { extractApiErrorMessage } from '@/utils/apiError';
import { useAuthStore } from '@/stores/auth';
import { prepareImageImport } from '@/features/image-studio/imageImport';
import { importedFilename, useImportBatch } from '@/features/image-studio/importBatch';
import { imageToDataURL } from '@/features/image-studio/api';
import { videoStudioAPI } from './api';
import { createVideoStudioDB, type VideoStudioDB } from './storage';
import { groupSessions, normalizeParameters, videoOptions, videoPromptLimit } from './parameters';
import { followVideo, type VideoRetrievalStage } from './tasks';
import type { VideoAsset, VideoDraft, VideoModel, VideoParameters, VideoPrompt, VideoRecord, VideoReference } from './types';
function requestMessage(err: unknown): string | undefined {
    // Only server/client API errors are displayable; native errors may be i18n keys.
    if (!err || typeof err !== 'object' || !('status' in err) || typeof err.status !== 'number') return undefined;
    const message = extractApiErrorMessage(err, '');
    return typeof message === 'string' && message ? message : undefined;
}
function retrievalError(err: unknown, stage: VideoRetrievalStage): string {
    // Translate only our own error keys; arbitrary native diagnostics stay private.
    if (err instanceof Error && ['videoStudio.invalidResponse', 'videoStudio.invalidVideo', 'videoStudio.metadataFailed', 'videoStudio.metadataTimeout'].includes(err.message)) return err.message;
    return { status: 'videoStudio.statusFailed', download: 'videoStudio.downloadFailed', metadata: 'videoStudio.metadataFailed' }[stage];
}
export function useVideoStudio() {
    const auth = useAuthStore(), models = shallowRef<VideoModel[]>([]), enabled = ref(true), loading = ref(true), error = ref(''), storageError = ref(''), notice = ref('');
    const records = shallowRef<VideoRecord[]>([]), assets = shallowRef<VideoAsset[]>([]), prompts = shallowRef<VideoPrompt[]>([]);
    const sessionID = ref<string>(crypto.randomUUID()), modelID = ref(''), prompt = ref(''), parameters = ref<VideoParameters>(normalizeParameters()), references = shallowRef<VideoReference[]>([]);
    const active = ref<string[]>([]), unsaved = shallowRef<Record<string, VideoRecord>>({});
    const ready = ref(false);
    const { importing, importReport, runImport, resetImports } = useImportBatch(error);
    let draftRevision = 0;
    let db: VideoStudioDB | undefined, epoch = 0, closed = false, saveTimer: ReturnType<typeof setTimeout> | undefined, noticeTimer: ReturnType<typeof setTimeout> | undefined;
    let loadedUserID: number | undefined;
    let refreshVersion = 0;
    let channel: BroadcastChannel | undefined, loadAbort = new AbortController();
    let saveQueue: Promise<unknown> = Promise.resolve();
    const controllers = new Map<string, AbortController>();
    const selectedModel = computed(() => models.value.find(m => m.id === modelID.value));
    const options = computed(() => selectedModel.value && videoOptions(selectedModel.value, parameters.value, references.value.length));
    watch(options, value => {
        if (!value) return;
        const next = value.parameters;
        const current = parameters.value;
        if (next.mode !== current.mode || next.resolution !== current.resolution || next.seconds !== current.seconds || next.size !== current.size)
            parameters.value = next;
    });
    const entries = computed(() => records.value.filter(row => row.sessionId === sessionID.value).sort((a, b) => a.createdAt - b.createdAt));
    const sessions = computed(() => groupSessions(records.value));
    const currentRunning = computed(() => records.value.some(r => r.sessionId === sessionID.value && active.value.includes(r.id)));
    const referenceLimit = computed(() => options.value?.limit ?? 0);
    const canGenerate = computed(() => ready.value && !importing.value && !loading.value && enabled.value && !!options.value?.modes.length && !!options.value.resolutions.length && options.value.maxSeconds >= 4 && !!prompt.value.trim() && prompt.value.length <= videoPromptLimit && !currentRunning.value && references.value.length <= referenceLimit.value);
    function notify(message: string) { notice.value = message; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { notice.value = ''; }, 5000); }
    function announce() { channel?.postMessage('refresh'); }
    async function refresh() {
        const local = db, version = epoch, request = ++refreshVersion;
        if (!local)
            return;
        try {
            const [rows, a, p] = await Promise.all([local.list('records'), local.list('assets'), local.list('prompts')]);
            if (version !== epoch || request !== refreshVersion)
                return;
            records.value = rows.map(row => unsaved.value[row.id] || row);
            assets.value = a;
            prompts.value = p;
        }
        catch {
            if (version === epoch)
                storageError.value = 'videoStudio.storageFailed';
        }
    }
    function rawReferences() { return references.value.map(r => ({ ...r, blob: r.blob })); }
    function saveDraft() {
        if (!ready.value || !db)
            return;
        const local = db, version = epoch;
        const draft: VideoDraft = { id: 'current', sessionId: sessionID.value, modelID: modelID.value, prompt: prompt.value, parameters: { ...parameters.value }, references: rawReferences() };
        saveQueue = saveQueue.catch(() => { }).then(() => local.put('drafts', draft)).catch(() => { if (version === epoch)
            storageError.value = 'videoStudio.storageFailed'; });
    }
    watch([sessionID, modelID, prompt, parameters, references], () => { clearTimeout(saveTimer); if (ready.value)
        saveTimer = setTimeout(saveDraft, 250); }, { deep: true });
    function stop(id: string) { controllers.get(id)?.abort(); }
    async function resume(row: VideoRecord) {
        if (!db || !row.taskID || controllers.has(row.id))
            return;
        const local = db, version = epoch, abort = new AbortController();
        let stage: VideoRetrievalStage = 'status';
        controllers.set(row.id, abort);
        active.value = [...controllers.keys()];
        try {
            const result = await followVideo(row, { signal: abort.signal, onStage: next => { stage = next; }, status: () => videoStudioAPI.status(row.model.group_id, row.taskID!, abort.signal), content: () => videoStudioAPI.content(row.model.group_id, row.taskID!, abort.signal), update: patch => local.updateRecord(row.id, row.generationId, patch), onChange: () => { if (version === epoch) {
                    void refresh();
                    announce();
                } } });
            if (version !== epoch || abort.signal.aborted)
                return;
            if (result?.unsaved) {
                unsaved.value = { ...unsaved.value, [row.id]: { ...row, status: 'success', video: result.video, durationMs: result.durationMs, width: result.width, height: result.height, videoDurationMs: result.videoDurationMs } };
                storageError.value = 'videoStudio.unsaved';
                await refresh();
            }
            else if (result)
                notify('videoStudio.completed');
        }
        catch (err) {
            if (version !== epoch || controllers.get(row.id) !== abort)
                return;
            const message = abort.signal.aborted ? 'videoStudio.paused' : retrievalError(err, stage);
            try {
                await local.updateRecord(row.id, row.generationId, { error: message, upstreamMessage: abort.signal.aborted ? undefined : requestMessage(err) });
            }
            catch {
                storageError.value = 'videoStudio.storageFailed';
            }
        }
        finally {
            if (version === epoch) {
                await refresh();
                if (version === epoch) {
                    controllers.delete(row.id);
                    active.value = [...controllers.keys()];
                    announce();
                }
            }
        }
    }
    async function submit() {
        if (!canGenerate.value || !db || !selectedModel.value || !options.value)
            return;
        const local = db, version = epoch, abort = new AbortController();
        const row: VideoRecord = { id: crypto.randomUUID(), generationId: crypto.randomUUID(), sessionId: sessionID.value, createdAt: Date.now(), prompt: prompt.value, model: { ...selectedModel.value }, parameters: { ...options.value.parameters }, references: rawReferences(), status: 'pending' };
        controllers.set(row.id, abort);
        active.value = [...controllers.keys()];
        refreshVersion++;
        records.value = [...records.value, row];
        error.value = '';
        let created = false, submitted = false, saved = false;
        try {
            // Saving the immutable request first is required for safe refresh/recovery.
            await local.put('records', row);
            saved = true;
            announce();
            const refs = await Promise.all(row.references.map(r => imageToDataURL(r.blob)));
            abort.signal.throwIfAborted();
            submitted = true;
            const task = await videoStudioAPI.generate({ model_id: row.model.id, prompt: row.prompt, ...row.parameters, references: refs }, abort.signal);
            created = true;
            row.taskID = task.id;
            if (version !== epoch)
                return;
            if (!await local.updateRecord(row.id, row.generationId, { taskID: task.id })) {
                return;
            }
            await refresh();
            if (version !== epoch || abort.signal.aborted)
                return;
            announce();
            // Hand off synchronously: never render a paused state between submit and polling.
            controllers.delete(row.id);
            void resume(row);
        }
        catch (err) {
            if (version !== epoch || controllers.get(row.id) !== abort)
                return;
            if (created) {
                unsaved.value = { ...unsaved.value, [row.id]: row };
                storageError.value = 'videoStudio.unsavedTask';
                records.value = records.value.map(r => r.id === row.id ? row : r);
            }
            else if (!saved) {
                storageError.value = 'videoStudio.storageFailed';
            }
            else {
                const message = submitted ? 'videoStudio.submitUncertain' : 'videoStudio.invalidReference';
                try {
                    await local.updateRecord(row.id, row.generationId, { status: 'interrupted', error: message, upstreamMessage: submitted && !abort.signal.aborted ? requestMessage(err) : undefined });
                }
                catch {
                    storageError.value = 'videoStudio.storageFailed';
                }
                error.value = message;
            }
        }
        finally {
            if (version === epoch && controllers.get(row.id) === abort) {
                await refresh();
                if (version === epoch) {
                    controllers.delete(row.id);
                    active.value = [...controllers.keys()];
                    announce();
                }
            }
        }
    }
    async function saveUnsaved(row: VideoRecord) {
        if (!db)
            return;
        const local = db, version = epoch;
        try {
            const saved = await local.updateRecord(row.id, row.generationId, { video: row.video, status: row.status, taskID: row.taskID, durationMs: row.durationMs, width: row.width, height: row.height, videoDurationMs: row.videoDurationMs, error: undefined });
            if (version !== epoch)
                return;
            if (saved) {
                const next = { ...unsaved.value };
                delete next[row.id];
                unsaved.value = next;
                storageError.value = '';
                await refresh();
                announce();
                if (version === epoch && records.value.some(r => r.id === row.id) && row.taskID && !row.video)
                    void resume(row);
            }
            else {
                const next = { ...unsaved.value };
                delete next[row.id];
                unsaved.value = next;
                await refresh();
            }
        }
        catch {
            if (version !== epoch)
                return;
            storageError.value = 'videoStudio.storageFailed';
        }
    }
    async function addReferences(files: File[]) {
        const version = epoch, revision = draftRevision, userID = auth.user?.id;
        const stale = () => version !== epoch || revision !== draftRevision || userID !== auth.user?.id;
        await runImport(files, stale, async file => {
            if (references.value.length >= referenceLimit.value) return 'videoStudio.referenceLimit';
            const blob = await prepareImageImport(file);
            if (stale()) return;
            const total = references.value.reduce((sum, r) => sum + r.blob.size, blob.size);
            if (references.value.length >= referenceLimit.value || total > 30 * 1024 * 1024) return 'videoStudio.referenceLimit';
            references.value = [...references.value, { id: crypto.randomUUID(), name: importedFilename(file.name, blob), blob }];
        }, 'videoStudio.invalidReference');
    }
    function removeReference(id: string) { references.value = references.value.filter(r => r.id !== id); }
    function newSession() { draftRevision++; sessionID.value = crypto.randomUUID(); prompt.value = ''; references.value = []; error.value = ''; }
    function openSession(id: string) { draftRevision++; sessionID.value = id; error.value = ''; }
    function reuse(row: VideoRecord) { draftRevision++; prompt.value = row.prompt; modelID.value = row.model.id; parameters.value = { ...row.parameters }; references.value = row.references.map(r => ({ ...r })); }
    function forgetRecord(id: string) {
        stop(id);
        controllers.delete(id);
        active.value = [...controllers.keys()];
        const next = { ...unsaved.value };
        delete next[id];
        unsaved.value = next;
        if (['videoStudio.unsaved', 'videoStudio.unsavedTask', 'videoStudio.deleteFailed'].includes(storageError.value)) {
            storageError.value = Object.values(next).some(row => row.video) ? 'videoStudio.unsaved' : Object.keys(next).length ? 'videoStudio.unsavedTask' : '';
        }
        refreshVersion++;
        records.value = records.value.filter(row => row.id !== id);
    }
    async function deleteRecord(id: string) {
        const local = db, version = epoch;
        if (!local) return;
        try {
            await local.remove('records', id);
        } catch {
            if (version === epoch) storageError.value = 'videoStudio.deleteFailed';
            return;
        }
        if (version !== epoch) return;
        forgetRecord(id);
        channel?.postMessage({ deletedRecordID: id });
    }
    async function deleteSession(id: string) {
        const local = db, version = epoch;
        if (!local)
            return;
        try {
            await local.deleteSession(id);
            if (version !== epoch)
                return;
            for (const row of records.value.filter(r => r.sessionId === id)) {
                stop(row.id);
                const next = { ...unsaved.value };
                delete next[row.id];
                unsaved.value = next;
            }
            await refresh();
            announce();
            if (sessionID.value === id)
                newSession();
        }
        catch {
            if (version === epoch)
                storageError.value = 'videoStudio.storageFailed';
        }
    }
    async function savePrompt(title: string, text: string) { if (!db || !title.trim() || !text.trim())
        return; const local = db, version = epoch; try {
        await local.put('prompts', { id: crypto.randomUUID(), title: title.trim().slice(0, 120), prompt: text.slice(0, 32000) });
        if (version !== epoch)
            return;
        await refresh();
        announce();
    }
    catch {
        if (version === epoch)
            storageError.value = 'videoStudio.storageFailed';
    } }
    async function saveAsset(row: VideoRecord) { if (!db || !row.video)
        return; const local = db, version = epoch; try {
        await local.put('assets', { id: row.id, name: row.prompt.slice(0, 100), kind: 'video', blob: row.video, createdAt: row.createdAt });
        if (version !== epoch)
            return;
        await refresh();
        announce();
        notify('videoStudio.assetSaved');
    }
    catch {
        if (version === epoch)
            storageError.value = 'videoStudio.storageFailed';
    } }
    async function uploadAssets(files: File[]) {
        const local = db, version = epoch, userID = auth.user?.id;
        if (!local) return;
        const stale = () => version !== epoch || userID !== auth.user?.id;
        let saved = false;
        await runImport(files, stale, async file => {
            const video = file.type.startsWith('video/');
            if (video && (!['video/mp4', 'video/webm'].includes(file.type) || !file.size || file.size > 256 * 1024 * 1024))
                return 'videoStudio.invalidAssetVideo';
            const blob = video ? file : await prepareImageImport(file);
            if (stale()) return;
            const name = video ? file.name : importedFilename(file.name, blob);
            await local.put('assets', { id: crypto.randomUUID(), name, kind: video ? 'video' : 'image', blob, createdAt: Date.now() });
            saved = true;
        }, 'videoStudio.storageFailed');
        if (saved && !stale()) {
            await refresh();
            if (!stale()) announce();
        }
    }
    async function removeLibrary(kind: 'assets' | 'prompts', id: string) { if (!db)
        return; const local = db, version = epoch; try {
        await local.remove(kind, id);
        if (version !== epoch)
            return;
        await refresh();
        announce();
    }
    catch {
        if (version === epoch)
            storageError.value = 'videoStudio.storageFailed';
    } }
    async function load() {
        const userID = auth.user?.id;
        const preserveUnsaved = loadedUserID === userID && !!userID;
        loadedUserID = userID;
        clearTimeout(saveTimer);
        saveDraft();
        const previous = db;
        const queued = saveQueue;
        ready.value = false;
        epoch++;
        resetImports();
        const version = epoch;
        for (const c of controllers.values())
            c.abort();
        controllers.clear();
        active.value = [];
        loadAbort.abort();
        loadAbort = new AbortController();
        channel?.close();
        void queued.finally(() => previous?.close());
        db = undefined;
        records.value = [];
        assets.value = [];
        prompts.value = [];
        if (!preserveUnsaved) unsaved.value = {};
        models.value = [];
        modelID.value = '';
        prompt.value = '';
        references.value = [];
        parameters.value = normalizeParameters();
        sessionID.value = crypto.randomUUID();
        error.value = '';
        storageError.value = Object.values(unsaved.value).some(row => row.video) ? 'videoStudio.unsaved' : Object.keys(unsaved.value).length ? 'videoStudio.unsavedTask' : '';
        loading.value = true;
        if (!userID) {
            loading.value = false;
            return;
        }
        db = createVideoStudioDB(userID);
        const local = db;
        if (typeof BroadcastChannel !== 'undefined') {
            channel = new BroadcastChannel(`sub2api-video-studio-${userID}`);
            channel.onmessage = ({ data }) => {
                if (version !== epoch) return;
                if (typeof data?.deletedRecordID === 'string') forgetRecord(data.deletedRecordID);
                void refresh();
            };
        }
        const catalogRequest = videoStudioAPI.catalog(loadAbort.signal).then(catalog => {
            if (version !== epoch)
                return;
            models.value = catalog.models;
            enabled.value = catalog.enabled;
            if (!modelID.value)
                modelID.value = models.value[0]?.id || '';
        }).catch(() => { if (version === epoch)
            error.value = 'videoStudio.loadFailed'; });
        try {
            await queued;
            if (version !== epoch)
                return;
            const drafts = await local.list('drafts');
            if (version !== epoch)
                return;
            const draft = drafts.find(d => d.id === 'current');
            if (draft) {
                sessionID.value = draft.sessionId;
                modelID.value = draft.modelID;
                prompt.value = draft.prompt;
                parameters.value = draft.parameters ?? normalizeParameters();
                references.value = draft.references;
            }
            await refresh();
            if (version !== epoch)
                return;
            ready.value = true;
            for (const row of records.value) {
                if (row.status === 'pending' && row.taskID && !unsaved.value[row.id])
                    void resume(row);
            }
        }
        catch {
            if (version === epoch)
                storageError.value = 'videoStudio.storageFailed';
        }
        finally {
            if (version === epoch)
                loading.value = false;
        }
        await catalogRequest;
        if (version === epoch && !modelID.value)
            modelID.value = models.value[0]?.id || '';
    }
    const focus = () => { if (!closed)
        void refresh(); };
    window.addEventListener('focus', focus);
    watch(() => auth.user?.id, () => { void load(); }, { immediate: true });
    onBeforeUnmount(() => { saveDraft(); closed = true; epoch++; ready.value = false; clearTimeout(saveTimer); clearTimeout(noticeTimer); loadAbort.abort(); for (const c of controllers.values())
        c.abort(); channel?.close(); window.removeEventListener('focus', focus); const local = db; void saveQueue.finally(() => local?.close()); });
    return { models, enabled, loading, importing, importReport, error, storageError, notice, records, assets, prompts, sessionID, modelID, prompt, parameters, references, active, unsaved, entries, sessions, selectedModel, options, currentRunning, canGenerate, referenceLimit, load, submit, resume, stop, saveUnsaved, addReferences, removeReference, newSession, openSession, reuse, deleteRecord, deleteSession, savePrompt, saveAsset, uploadAssets, removeLibrary, refresh };
}
