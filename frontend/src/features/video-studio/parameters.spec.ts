import { describe, expect, it } from 'vitest';
import { computeVideoSize, inferVideoRatio, normalizeParameters, videoOptions, groupSessions } from './parameters';
describe('video parameters and sessions', () => {
    const input = { mode: 'reference' as const, resolution: '1080', seconds: 15, size: '1920x1080' };
    it.each([
        ['grok-imagine-video', 'reference', 0, '720', 15, 7],
        ['grok-imagine-video', 'reference', 1, '720', 10, 7],
        ['grok-imagine-video', 'frames', 1, '720', 15, 1],
        ['grok-imagine-video-1.5', 'frames', 1, '1080', 15, 2],
        ['grok-imagine-video-1.5', 'frames', 2, '720', 15, 2],
        ['grok-imagine-video-1.5', 'reference', 1, '720', 15, 9],
        ['grok-imagine-video-1.5-lite', 'reference', 0, '1080', 15, 1],
        ['muse', 'frames', 1, '1080', 15, 9],
    ] as const)('resolves legacy %s %s with %i inputs', (model, mode, count, resolution, seconds, limit) => {
        const result = videoOptions({ model, protocol: model === 'muse' ? 'muse' : 'grok' }, { ...input, mode }, count);
        expect(result.parameters).toMatchObject({ resolution, seconds, mode: model === 'muse' ? 'reference' : model.endsWith('lite') ? 'frames' : mode });
        expect(result.limit).toBe(limit);
        expect(result.ratioLocked).toBe(mode === 'frames' && count === 1 && model !== 'muse');
        expect(result.parameters.size).toBe(result.ratioLocked ? 'auto' : computeVideoSize(resolution, '16:9'));
    });
    it('matches upstream short-edge sizing and automatic ratio', () => {
        expect(computeVideoSize('720', '16:9')).toBe('1280x720');
        expect(computeVideoSize('1080', '9:16')).toBe('1080x1920');
        expect(computeVideoSize('480', 'auto')).toBe('auto');
        expect(inferVideoRatio('1080x1920')).toBe('9:16');
    });
    it('bounds input and preserves independent runtime options', () => {
        expect(normalizeParameters({ seconds: 100, resolution: '1080p', size: 'auto', mode: 'reference' })).toEqual({ seconds: 30, resolution: '1080', size: 'auto', mode: 'reference' });
        expect(normalizeParameters({ seconds: 0, resolution: 'bad', size: 'bad', mode: 'bad' })).toEqual({ seconds: 6, resolution: '720', size: 'auto', mode: 'frames' });
    });
    it('keeps separate conversations and sorts by latest generation', () => {
        expect(groupSessions([{ id: 'a', sessionId: 's1', prompt: 'First', createdAt: 1 }, { id: 'b', sessionId: 's2', prompt: 'Second', createdAt: 2 }, { id: 'c', sessionId: 's1', prompt: 'Follow-up', createdAt: 3 }])).toEqual([{ id: 's1', title: 'First', count: 2, updatedAt: 3 }, { id: 's2', title: 'Second', count: 1, updatedAt: 2 }]);
    });
});
