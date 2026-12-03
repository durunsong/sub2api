// Adapted from infinite-canvas media-size.ts (MIT); see docs/VIDEO_STUDIO_UPSTREAM.md.
import type { VideoCapabilities, VideoModel, VideoParameters } from './types';
export const videoRatios = ['1:1', '3:4', '4:3', '16:9', '9:16', '21:9', 'auto'];
export function computeVideoSize(resolution: string, ratio: string): string {
    if (ratio === 'auto')
        return 'auto';
    const [w, h] = ratio.split(':').map(Number);
    if (!w || !h)
        return 'auto';
    const p = Number(resolution.replace(/p$/, '')) || 720;
    return w >= h ? `${Math.round(p * w / h)}x${p}` : `${p}x${Math.round(p * h / w)}`;
}
export function inferVideoRatio(size: string): string {
    if (size === 'auto')
        return 'auto';
    if (videoRatios.includes(size))
        return size;
    const [w, h] = size.split('x').map(Number);
    if (!w || !h)
        return '16:9';
    return videoRatios.slice(0, -1).reduce((best, ratio) => {
        const [a, b] = ratio.split(':').map(Number), [c, d] = best.split(':').map(Number);
        return Math.abs(a / b - w / h) < Math.abs(c / d - w / h) ? ratio : best;
    }, '16:9');
}
export function normalizeParameters(input: {
    seconds?: number;
    resolution?: string;
    size?: string;
    mode?: string;
} = {}): VideoParameters {
    const p = String(input.resolution || '720').replace(/p$/, '');
    const resolution = /^\d+$/.test(p) && Number(p) > 0 && Number(p) <= 4320 ? p : '720';
    const dimensions = /^(\d+)x(\d+)$/.exec(input.size || '');
    const size = dimensions && dimensions.slice(1).every(v => Number(v) > 0 && Number(v) <= 8192) ? input.size! : 'auto';
    return { seconds: Math.max(4, Math.min(30, Math.floor(Number(input.seconds) || 6))), resolution, size, mode: input.mode === 'reference' ? 'reference' : 'frames' };
}
type CatalogModel = Pick<VideoModel, 'model' | 'protocol' | 'capabilities'>;
export const videoPromptLimit = 32000;

function legacyCapabilities(model: CatalogModel): VideoCapabilities {
    const muse = model.protocol === 'muse';
    const lite = /^(?:grok-imagine-video|grok-video)-1\.5-lite$/.test(model.model);
    const full = model.model === 'grok-imagine-video-1.5';
    const base = model.model === 'grok-imagine-video';
    return {
        standard: { max_resolution: muse || full || lite ? 1080 : 720, max_seconds: 15 },
        reference: { max_resolution: muse ? 1080 : 720, max_seconds: muse || full ? 15 : 10 },
        max_frames: muse ? 0 : full ? 2 : 1,
        max_references: muse || full ? 9 : base ? 7 : 0,
    };
}

export function videoOptions(model: CatalogModel, input: VideoParameters, count: number) {
    const caps = model.capabilities ?? legacyCapabilities(model);
    const modes: VideoParameters['mode'][] = [];
    if (model.protocol !== 'muse' && caps.max_frames > 0) modes.push('frames');
    if (caps.max_references > 0) modes.push('reference');
    const mode = modes.includes(input.mode) ? input.mode : modes[0] ?? 'frames';
    const limits = (mode === 'reference' ? count > 0 : count > 1) ? caps.reference : caps.standard;
    const resolutions = ['480', '720', '1080'].filter(p => Number(p) <= limits.max_resolution);
    const normalized = normalizeParameters(input);
    const preferred = ['480', '720', '1080'].includes(normalized.resolution) ? normalized.resolution : '720';
    const resolution = resolutions.includes(preferred) ? preferred : resolutions[resolutions.length - 1] ?? '480';
    const ratios = model.protocol === 'muse' ? ['16:9', '9:16', 'auto'] : videoRatios;
    const ratioLocked = model.protocol !== 'muse' && mode === 'frames' && count === 1;
    const ratio = inferVideoRatio(videoRatios.includes(input.size) ? input.size : normalized.size);
    const size = computeVideoSize(resolution, ratioLocked ? 'auto' : ratios.includes(ratio) ? ratio : '16:9');
    const parameters = { mode, resolution, size, seconds: Math.min(normalized.seconds, limits.max_seconds) };
    return { parameters, modes, resolutions, ratios, ratioLocked, maxSeconds: limits.max_seconds,
        limit: mode === 'frames' ? caps.max_frames : caps.max_references };
}
export type VideoOptions = ReturnType<typeof videoOptions>;
export function groupSessions(records: {
    id: string;
    sessionId: string;
    prompt: string;
    createdAt: number;
}[]) {
    const sessions = new Map<string, {
        id: string;
        title: string;
        count: number;
        updatedAt: number;
    }>();
    for (const row of [...records].sort((a, b) => a.createdAt - b.createdAt)) {
        const session = sessions.get(row.sessionId) || { id: row.sessionId, title: row.prompt.slice(0, 60), count: 0, updatedAt: 0 };
        session.count++;
        session.updatedAt = Math.max(session.updatedAt, row.createdAt);
        sessions.set(session.id, session);
    }
    return [...sessions.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}
