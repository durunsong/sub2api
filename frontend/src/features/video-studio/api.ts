import { apiClient } from '@/api/client';
import type { AxiosRequestConfig } from 'axios';
import type { VideoConfig, VideoModel, VideoTaskStatus } from './types';
export interface VideoRequest {
    production?: boolean;
    model_id: string;
    prompt: string;
    seconds: number;
    resolution: string;
    size: string;
    mode: 'frames' | 'reference';
    references: string[];
}
function task(value: unknown): VideoTaskStatus {
    const v = value as VideoTaskStatus;
    if (!v || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/.test(v.id) || !['pending', 'completed', 'failed'].includes(v.status))
        throw new Error('videoStudio.invalidResponse');
    return { id: v.id, status: v.status, message: typeof v.message === 'string' ? v.message : undefined, progress: typeof v.progress === 'number' && v.progress >= 0 && v.progress <= 100 ? v.progress : undefined };
}
export const videoStudioAPI = {
    catalog: async (signal?: AbortSignal): Promise<{
        enabled: boolean;
        models: VideoModel[];
    }> => (await apiClient.get('/image-studio/videos/catalog', { signal })).data,
    adminCatalog: async (): Promise<{
        enabled: boolean;
        models: VideoModel[];
    }> => (await apiClient.get('/admin/image-studio/videos/catalog')).data,
    config: async (): Promise<VideoConfig> => (await apiClient.get('/admin/image-studio/videos/config')).data,
    saveConfig: async (value: VideoConfig): Promise<VideoConfig> => (await apiClient.put('/admin/image-studio/videos/config', value)).data,
    generate: async (value: VideoRequest, signal: AbortSignal, adapter?: AxiosRequestConfig['adapter']): Promise<VideoTaskStatus> => {
        const options: AxiosRequestConfig & {
            _retry: boolean;
        } = { signal, ...(adapter ? { adapter } : {}), timeout: 180000, _retry: true };
        return task((await apiClient.post('/image-studio/videos/generate', value, options)).data);
    },
    status: async (group: number, id: string, signal: AbortSignal, adapter?: AxiosRequestConfig['adapter']): Promise<VideoTaskStatus> => task((await apiClient.get('/image-studio/videos/status', { signal, ...(adapter ? { adapter } : {}), timeout: 60000, params: { group_id: group, task_id: id } })).data),
    content: async (group: number, id: string, signal: AbortSignal, adapter?: AxiosRequestConfig['adapter']): Promise<Blob> => {
        // Keep JSON error Blobs available; the shared interceptor otherwise loses their body.
        const response = await apiClient.get('/image-studio/videos/content', { signal, ...(adapter ? { adapter } : {}), timeout: 180000, responseType: 'blob', validateStatus: status => status !== 401, params: { group_id: group, task_id: id } });
        const blob = response.data;
        if (response.status >= 400) {
            let message = '';
            if (blob instanceof Blob && blob.type.split(';')[0] === 'application/json' && blob.size <= 65536) {
                try {
                    const value = JSON.parse(await blob.text());
                    if (typeof value.message === 'string') message = value.message;
                } catch { /* An invalid error body uses the localized fallback. */ }
            }
            throw { status: response.status, message };
        }
        if (!(blob instanceof Blob) || !['video/mp4', 'video/webm'].includes(blob.type) || !blob.size || blob.size > 256 * 1024 * 1024)
            throw new Error('videoStudio.invalidVideo');
        return blob;
    }
};
