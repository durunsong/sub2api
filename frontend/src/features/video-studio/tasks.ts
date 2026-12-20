import type { VideoRecord, VideoTaskStatus } from './types';
import { readVideoMetadata, type VideoMetadata } from './media';
export type VideoRetrievalStage = 'status' | 'download' | 'metadata';
interface TaskDependencies {
    signal: AbortSignal;
    status: () => Promise<VideoTaskStatus>;
    content: () => Promise<Blob>;
    update: (patch: Partial<VideoRecord>) => Promise<boolean>;
    onChange: () => void;
    onStage?: (stage: VideoRetrievalStage) => void;
}
function transientFailure(err: unknown): boolean {
    return !!err && typeof err === 'object' && 'status' in err
        && typeof err.status === 'number' && [0, 408, 429, 500, 502, 503, 504].includes(err.status);
}
function delay(signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const abort = () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); };
        const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 5000);
        signal.addEventListener('abort', abort, { once: true });
        if (signal.aborted)
            abort();
    });
}
async function downloadVideo(deps: TaskDependencies): Promise<Blob> {
    for (let attempt = 0; ; attempt++) {
        deps.signal.throwIfAborted();
        try {
            return await deps.content();
        } catch (err) {
            deps.signal.throwIfAborted();
            // Retry only retrieval of the completed task, never a paid generation.
            if (!transientFailure(err) || attempt >= 2) throw err;
            await delay(deps.signal);
        }
    }
}
export async function followVideo(record: Pick<VideoRecord, 'createdAt'>, deps: TaskDependencies): Promise<VideoMetadata & {
    video: Blob;
    durationMs: number;
    unsaved: boolean;
} | undefined> {
    let statusFailures = 0;
    for (let i = 0; i < 120; i++) {
        deps.signal.throwIfAborted();
        let task: VideoTaskStatus;
        try {
            deps.onStage?.('status');
            task = await deps.status();
            statusFailures = 0;
        } catch (err) {
            deps.signal.throwIfAborted();
            if (!transientFailure(err) || ++statusFailures > 3)
                throw err;
            await delay(deps.signal);
            continue;
        }
        deps.signal.throwIfAborted();
        if (!await deps.update({ progress: task.progress, error: undefined, upstreamMessage: task.message }))
            return;
        deps.onChange();
        if (task.status === 'failed') {
            await deps.update({ status: 'failed', error: 'videoStudio.generationFailed', upstreamMessage: task.message });
            deps.onChange();
            return;
        }
        if (task.status === 'completed') {
            deps.onStage?.('download');
            const video = await downloadVideo(deps);
            deps.signal.throwIfAborted();
            deps.onStage?.('metadata');
            const metadata = await readVideoMetadata(video, deps.signal);
            deps.signal.throwIfAborted();
            const durationMs = Date.now() - record.createdAt;
            try {
                if (!await deps.update({ status: 'success', video, durationMs, ...metadata, error: undefined, upstreamMessage: undefined }))
                    return;
            }
            catch {
                return { video, durationMs, ...metadata, unsaved: true };
            }
            deps.onChange();
            return { video, durationMs, ...metadata, unsaved: false };
        }
        await delay(deps.signal);
    }
    await deps.update({ error: 'videoStudio.pollTimeout' });
    deps.onChange();
}
