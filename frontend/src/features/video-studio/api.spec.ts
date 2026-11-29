import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/api/client';
import { videoStudioAPI } from './api';
vi.mock('@/api/client', () => ({ apiClient: { post: vi.fn(), get: vi.fn(), put: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());
describe('video request boundary', () => {
    it('never replays a billed create via the auth interceptor', async () => {
        vi.mocked(apiClient.post).mockResolvedValue({ data: { id: 'task-1', status: 'pending' } });
        const signal = new AbortController().signal;
        const result = await videoStudioAPI.generate({ model_id: '1:m', prompt: 'pan', seconds: 6, resolution: '720', size: 'auto', mode: 'frames', references: [] }, signal);
        expect(result.id).toBe('task-1');
        expect(apiClient.post).toHaveBeenCalledWith('/image-studio/videos/generate', expect.anything(), expect.objectContaining({ _retry: true, signal }));
    });
    it('rejects malformed status and non-video downloads', async () => {
        vi.mocked(apiClient.get).mockResolvedValue({ data: { id: '../task', status: 'completed' } });
        await expect(videoStudioAPI.status(1, 'safe', new AbortController().signal)).rejects.toThrow();
        vi.mocked(apiClient.get).mockResolvedValue({ data: new Blob(['error'], { type: 'text/html' }) });
        await expect(videoStudioAPI.content(1, 'safe', new AbortController().signal)).rejects.toThrow();
    });
});

it('preserves a failed task message for the browser record', async () => {
 vi.mocked(apiClient.get).mockResolvedValue({ data: { id: 'task-1', status: 'failed', message: '模型未生成媒体，仅返回文本: 请确认方案' } });
 expect(await videoStudioAPI.status(1, 'task-1', new AbortController().signal)).toMatchObject({ message: '模型未生成媒体，仅返回文本: 请确认方案' });
});

it('reads a JSON download failure instead of treating it as a video', async () => {
 const json = JSON.stringify({ code: 502, message: '视频结果暂不可用' });
 const blob = Object.assign(new Blob([json], { type: 'application/json' }), { text: async () => json });
 vi.mocked(apiClient.get).mockResolvedValue({ status: 502, data: blob });
 await expect(videoStudioAPI.content(1, 'task-1', new AbortController().signal)).rejects.toMatchObject({ status: 502, message: '视频结果暂不可用' });
});

it('leaves unauthorized downloads on the shared JWT refresh path', async () => {
 vi.mocked(apiClient.get).mockResolvedValue({ status: 200, data: new Blob(['video'], { type: 'video/mp4' }) });
 await videoStudioAPI.content(1, 'task-1', new AbortController().signal);
 const options = vi.mocked(apiClient.get).mock.calls[0][1];
 expect(options?.validateStatus?.(401)).toBe(false);
 expect(options?.validateStatus?.(502)).toBe(true);
});
