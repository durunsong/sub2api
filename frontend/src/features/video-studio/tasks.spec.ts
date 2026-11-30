import { describe, expect, it, vi } from 'vitest';
import { followVideo } from './tasks';
import type { VideoRecord } from './types';
vi.mock('./media', () => ({ readVideoMetadata: async () => ({ width: 320, height: 180, videoDurationMs: 1000 }) }));
const record: VideoRecord = { id: 'r', generationId: 'g', sessionId: 's', createdAt: 1, prompt: 'pan', model: { id: '1:m', group_id: 1, group_name: 'A', model: 'm', label: 'M', protocol: 'grok' }, parameters: { seconds: 6, resolution: '720', size: 'auto', mode: 'frames' }, references: [], status: 'pending', taskID: 'task' };
describe('video task recovery', () => {
    it('resumes status and saves output without another create', async () => {
        const blob = new Blob(['video'], { type: 'video/mp4' }), updates: Partial<VideoRecord>[] = [];
        const stages: string[] = [];
        const result = await followVideo(record, { signal: new AbortController().signal, onStage: stage => stages.push(stage), status: async () => ({ id: 'task', status: 'completed' }), content: async () => blob, update: async (patch) => { updates.push(patch); return true; }, onChange: () => { } });
        expect(result?.video).toBe(blob);
        expect(updates.at(-1)).toMatchObject({ status: 'success', video: blob, width: 320, height: 180, videoDurationMs: 1000 });
        expect(stages).toEqual(['status', 'download', 'metadata']);
    });
    it('does not fetch output or resurrect a deleted record', async () => {
        const content = vi.fn();
        const result = await followVideo(record, { signal: new AbortController().signal, status: async () => ({ id: 'task', status: 'completed' }), content, update: async () => false, onChange: () => { } });
        expect(result).toBeUndefined();
        expect(content).not.toHaveBeenCalled();
    });
    it('returns unsaved output when local quota fails after download', async () => {
        const blob = new Blob(['video'], { type: 'video/mp4' });
        const result = await followVideo(record, { signal: new AbortController().signal, status: async () => ({ id: 'task', status: 'completed' }), content: async () => blob, update: async (patch) => { if (patch.video)
                throw new Error('quota'); return true; }, onChange: () => { } });
        expect(result).toMatchObject({ video: blob, unsaved: true });
    });
    it('does not save a successful record when the video download is interrupted', async () => {
        const updates: Partial<VideoRecord>[] = [];
        await expect(followVideo(record, { signal: new AbortController().signal, status: async () => ({ id: 'task', status: 'completed' }), content: async () => { throw new Error('network interrupted'); }, update: async (patch) => { updates.push(patch); return true; }, onChange: () => { } })).rejects.toThrow('network interrupted');
        expect(updates.every(patch => patch.status !== 'success' && patch.video === undefined)).toBe(true);
        expect(record.taskID).toBe('task');
    });
});

it('persists the terminal reason and stops without fetching content', async () => {
 const updates: Partial<VideoRecord>[] = [], content = vi.fn();
 const status = vi.fn().mockResolvedValue({ id: 'task', status: 'failed', message: '请确认这个方案' });
 await followVideo(record, { signal: new AbortController().signal, status, content, update: async patch => { updates.push(patch); return true; }, onChange() {} });
 expect(updates.at(-1)).toMatchObject({ status: 'failed', upstreamMessage: '请确认这个方案' });
 expect(status).toHaveBeenCalledTimes(1);
 expect(content).not.toHaveBeenCalled();
});
it('recovers a transient status outage by querying the same task', async () => {
 vi.useFakeTimers();
 try {
  const status = vi.fn().mockRejectedValueOnce({ status: 502, message: 'temporarily unavailable' }).mockResolvedValue({ id: 'task', status: 'failed', message: 'actual reason' });
  const updates: Partial<VideoRecord>[] = [];
  const done = followVideo(record, { signal: new AbortController().signal, status, content: vi.fn(), update: async patch => { updates.push(patch); return true; }, onChange() {} });
  const outcome = done.then(value => ({ value }), error => ({ error }));
  await vi.runAllTimersAsync(); expect(await outcome).toEqual({ value: undefined });
  expect(status).toHaveBeenCalledTimes(2);
  expect(updates.at(-1)).toMatchObject({ upstreamMessage: 'actual reason' });
 } finally { vi.useRealTimers(); }
});

it.each([0, 502, 429])('stops after three consecutive retries of status %s', async code => {
 vi.useFakeTimers();
 try {
  const error = { status: code, message: '最后一次上游错误' }, status = vi.fn().mockRejectedValue(error), content = vi.fn();
  const outcome = followVideo(record, { signal: new AbortController().signal, status, content, update: async () => true, onChange() {} }).catch(err => err);
  await vi.runAllTimersAsync();
  expect(await outcome).toBe(error);
  expect(status).toHaveBeenCalledTimes(4);
  expect(content).not.toHaveBeenCalled();
 } finally { vi.useRealTimers(); }
});
it('does not retry an authorization failure', async () => {
 const error = { status: 403, message: '权限不足' }, status = vi.fn().mockRejectedValue(error);
 await expect(followVideo(record, { signal: new AbortController().signal, status, content: vi.fn(), update: async () => true, onChange() {} })).rejects.toBe(error);
 expect(status).toHaveBeenCalledTimes(1);
});
it('cancels while waiting to recover a transient status failure', async () => {
 vi.useFakeTimers();
 try {
  const abort = new AbortController(), status = vi.fn().mockRejectedValue({ status: 502 });
  const outcome = followVideo(record, { signal: abort.signal, status, content: vi.fn(), update: async () => true, onChange() {} }).catch(err => err);
  await vi.advanceTimersByTimeAsync(0); abort.abort(); await vi.runAllTimersAsync();
  expect(await outcome).toMatchObject({ name: 'AbortError' });
  expect(status).toHaveBeenCalledTimes(1);
 } finally { vi.useRealTimers(); }
});

it.each([0, 408, 429, 500, 502, 503, 504])('recovers download status %s without querying or creating another task', async code => {
 vi.useFakeTimers();
 try {
  const video = new Blob(['video'], { type: 'video/mp4' });
  const status = vi.fn().mockResolvedValue({ id: 'task', status: 'completed' });
  const content = vi.fn().mockRejectedValueOnce({ status: code }).mockResolvedValue(video);
  const updates: Partial<VideoRecord>[] = [];
  const outcome = followVideo(record, { signal: new AbortController().signal, status, content, update: async patch => { updates.push(patch); return true; }, onChange() {} }).catch(error => ({ error }));
  await vi.runAllTimersAsync();
  expect(await outcome).toMatchObject({ video, unsaved: false });
  expect(content).toHaveBeenCalledTimes(2);
  expect(status).toHaveBeenCalledTimes(1);
  expect(updates.at(-1)).toMatchObject({ status: 'success', video });
 } finally { vi.useRealTimers(); }
});

it('bounds download retries and leaves the original task recoverable', async () => {
 vi.useFakeTimers();
 try {
  const error = { status: 502, message: '结果暂不可用' }, content = vi.fn().mockRejectedValue(error);
  const updates: Partial<VideoRecord>[] = [];
  const outcome = followVideo(record, { signal: new AbortController().signal, status: async () => ({ id: 'task', status: 'completed' }), content, update: async patch => { updates.push(patch); return true; }, onChange() {} }).catch(err => err);
  await vi.runAllTimersAsync();
  expect(await outcome).toBe(error);
  expect(content).toHaveBeenCalledTimes(3);
  expect(updates.every(patch => patch.status !== 'success' && patch.taskID === undefined)).toBe(true);
 } finally { vi.useRealTimers(); }
});

it.each([401, 403, 404, 422])('does not retry permanent download status %s', async code => {
 const error = { status: code }, content = vi.fn().mockRejectedValue(error);
 await expect(followVideo(record, { signal: new AbortController().signal, status: async () => ({ id: 'task', status: 'completed' }), content, update: async () => true, onChange() {} })).rejects.toBe(error);
 expect(content).toHaveBeenCalledTimes(1);
});

it('cancels a pending download retry without starting another request', async () => {
 vi.useFakeTimers();
 try {
  const abort = new AbortController(), content = vi.fn().mockRejectedValue({ status: 0 });
  const outcome = followVideo(record, { signal: abort.signal, status: async () => ({ id: 'task', status: 'completed' }), content, update: async () => true, onChange() {} }).catch(err => err);
  await vi.advanceTimersByTimeAsync(0);
  abort.abort();
  await vi.runAllTimersAsync();
  expect(await outcome).toMatchObject({ name: 'AbortError' });
  expect(content).toHaveBeenCalledTimes(1);
 } finally { vi.useRealTimers(); }
});
