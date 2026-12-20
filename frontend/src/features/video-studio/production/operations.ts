import axios, { type AxiosRequestConfig } from 'axios'
import { apiClient } from '@/api/client'
import { matchesImageStudioUser } from '@/features/image-studio/session'
import { decodeGeneratedImages, imageToDataURL, type StudioModel } from '@/features/image-studio/api'
import { isValidCustomSize, selectablePriceTiers } from '@/features/image-studio/components/customSize'
import { estimate } from '@/components/modelPlaza/catalog'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import { followVideo } from '../tasks'
import { videoStudioAPI, type VideoRequest } from '../api'
import type { VideoModel } from '../types'
import { uid, type Call, type Job, type Project, type Shot, type Plan } from './project'

export function productionClient(user: number, signal: AbortSignal) {
  const config: AxiosRequestConfig & { _retry: true } = {
    signal,
    timeout: 180000,
    _retry: true,
    adapter: async (request) => {
      const token = String(request.headers.get('Authorization') || '').replace(/^Bearer /i, '')
      if (!matchesImageStudioUser(user, token)) throw new axios.CanceledError('account')
      const verify = () => {
        if (!matchesImageStudioUser(user)) throw new axios.CanceledError('account')
      }
      try {
        const response = await axios.getAdapter(apiClient.defaults.adapter)(request)
        verify()
        return response
      } catch (error) {
        verify()
        throw error
      }
    }
  }
  const base = '/image-studio/videos/'
  async function submit<T>(
    p: Project,
    protocol: Call['protocol'],
    group: number,
    model: string,
    body: object
  ) {
    const response = await apiClient.post<T>(
      base + protocol,
      body,
      protocol === 'speech' ? { ...config, responseType: 'blob' } : config
    )
    signal.throwIfAborted()
    const receipt = response.headers['x-studio-usage']
    p.calls.unshift({
      protocol,
      group,
      model,
      created: Date.now(),
      receipt: typeof receipt === 'string' ? receipt : undefined
    })
    return response.data
  }
  return {
    async voices(): Promise<{ id: number; name: string }[]> {
      return (await apiClient.get(base + 'voices', config)).data
    },
    async plan(p: Project, prompt: string, refs: Blob[], group: number): Promise<Plan> {
      const references = await Promise.all(refs.map(imageToDataURL))
      return submit<Plan>(p, 'plan', group, p.text, { model_id: p.text, kind: p.kind, prompt, references })
    },
    async speech(p: Project, text: string): Promise<Blob> {
      const data = await submit<Blob>(p, 'speech', p.voiceGroup, p.voice, {
        group_id: p.voiceGroup,
        text,
        voice: p.voice,
        language: p.language
      })
      if (!(data instanceof Blob) || data.type !== 'audio/mpeg' || !data.size) throw Error('speech')
      return data
    },
    async image(p: Project, model: StudioModel, prompt: string, refs: Blob[], portrait: boolean) {
      if (!prompt.trim() || refs.length > model.max_references) throw Error('limits')
      const size = imageSize(model, portrait)
      const dimensions =
        model.protocol === 'gemini'
          ? { aspect_ratio: portrait ? '9:16' : '16:9', resolution: size }
          : { size, quality: model.qualities[0] }
      const out = await submit(p, 'frame', model.group_id, model.model, {
        model_id: model.id,
        prompt,
        n: 1,
        ...dimensions,
        references: await Promise.all(refs.map(imageToDataURL))
      })
      return decodeGeneratedImages(out)[0]
    },
    async create(input: VideoRequest) {
      return videoStudioAPI.generate(input, signal, config.adapter)
    },
    async recover(job: Job, s: Shot, save: () => Promise<void>, retrieval = signal) {
      const id = job.task!
      await followVideo(
        { createdAt: job.created },
        {
          signal: retrieval,
          status: () => videoStudioAPI.status(job.group, id, retrieval, config.adapter),
          content: () => videoStudioAPI.content(job.group, id, retrieval, config.adapter),
          onChange: () => {},
          update: async (patch) => {
            signal.throwIfAborted()
            if (patch.progress != null) job.progress = patch.progress
            if (patch.status === 'failed') job.state = 'failed'
            if (patch.video && patch.videoDurationMs) {
              const unchanged = matchesJob(job, s)
              addClip(s, patch.video, patch.videoDurationMs / 1000, unchanged)
              job.state = 'done'
            }
            if (patch.status) await save()
            return true
          }
        }
      ).then((result) => {
        if (result?.unsaved) throw Error('storage')
      })
    }
  }
}
export function matchesJob(job: Job, s: Shot) {
  return (
    job.previousClip === s.clip &&
    job.previousStart === s.start &&
    job.previousEnd === s.end &&
    job.mode === s.mode &&
    job.mediaRevision === s.mediaRevision &&
    job.seconds === s.seconds &&
    job.visual === s.prompt &&
    job.versions.length === s.refs.length &&
    job.versions.every((id, i) => s.refs[i] === id)
  )
}
export function addClip(s: Shot, blob: Blob, seconds: number, select = true) {
  const id = uid()
  s.clips.push({ id, blob, seconds })
  if (!select) return
  s.clip = id
  s.start = 0
  s.end = seconds
}
export function quote(groups: ModelPlazaGroup[], m: VideoModel, shots: Shot[], resolution: string) {
  const group = groups.find((g) => g.id === m.group_id)
  const model = group?.models.find((x) => x.name === m.model)
  if (
    !model ||
    !model.pricing ||
    model.time_pricing ||
    group?.peak_rate_enabled ||
    group?.subscription_type === 'subscription'
  )
    return null
  let total = 0
  for (const s of shots) {
    const cost = estimate(model, {
      input: 0,
      output: 0,
      count: 1,
      seconds: s.seconds,
      spec: resolution + 'p'
    }).local
    if (cost == null || !Number.isFinite(cost)) return null
    total += cost
  }
  return total
}

function imageSize(model: StudioModel, portrait: boolean) {
  if (model.protocol === 'gemini') return model.sizes.includes('1K') ? '1K' : model.sizes[0]
  const target = portrait ? '720x1280' : '1280x720'
  if (model.supports_custom_size && isValidCustomSize(target, model.size_multiple || 16)) return target
  const exact = model.sizes.find((size) => {
    const [w, h] = size.split('x').map(Number)
    return portrait ? w * 16 === h * 9 : w * 9 === h * 16
  })
  const fallback = portrait ? '1024x1536' : '1536x1024'
  return exact ?? (model.sizes.includes(fallback) ? fallback : model.sizes[0])
}
export function imageQuote(model: StudioModel, portrait: boolean) {
  const size = imageSize(model, portrait)
  if (!size || !model.pricing || model.pricing.mode === 'token') return null
  const [tier] = selectablePriceTiers([size], false)
  return tier ? model.pricing[`image_price_${tier}`] : null
}
