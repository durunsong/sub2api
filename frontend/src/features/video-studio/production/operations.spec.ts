import { describe, expect, it } from 'vitest'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import type { StudioModel } from '@/features/image-studio/api'
import { imageQuote, quote, matchesJob } from './operations'
import { shot, project, videoRequest, backup, restore, type Job } from './project'

const video = {
  model: 'muse-video',
  label: 'Muse',
  group_name: 'g',
  id: '1:v',
  group_id: 1,
  protocol: 'muse' as const
}
const group = {
  id: 1,
  subscription_type: 'standard',
  rate_multiplier: 50,
  models: [
    {
      name: 'muse-video',
      billing_unit: 'second',
      request_tiers: ['480p'],
      pricing: {
        intervals: [
          { tier_label: '480p', per_request_price: 2 },
          { tier_label: '720p', per_request_price: 0.5 }
        ]
      }
    }
  ]
} as unknown as ModelPlazaGroup
describe('reviewed production requests', () => {
  it('uses the site quote once, distinguishes per request from per second and avoids false free estimates', () => {
    const shots = [shot('one'), shot('two')]
    expect(quote([group], video, shots, '480')).toBe(4)
    expect(quote([group], video, shots, '720')).toBe(6)
    expect(quote([group], video, shots, '1080')).toBeNull()
    expect(quote([{ ...group, subscription_type: 'subscription' }], video, shots, '480')).toBeNull()
    expect(quote([], video, shots, '720')).toBeNull()
    expect(
      imageQuote(
        {
          protocol: 'images',
          sizes: ['1536x1024'],
          pricing: { mode: 'image', image_price_2k: 0.04 }
        } as StudioModel,
        false
      )
    ).toBe(0.04)
  })
  it('submits the selected version only and rejects unsupported frame mode', async () => {
    const p = project('Film'),
      s = shot('dawn')
    s.refs = ['old']
    s.mode = 'reference'
    p.assets.push({
      id: 'lead',
      kind: 'character',
      name: 'A',
      versions: ['old', 'new'].map((id) => ({
        id,
        description: id,
        image: new Blob([id], { type: 'image/png' })
      }))
    })
    const request = await videoRequest(p, s, video)
    expect(request.prompt).toContain('A: old')
    expect(request.references).toEqual(['data:image/png;base64,b2xk'])
    s.mode = 'frames'
    await expect(videoRequest(p, s, video)).rejects.toThrow('limits')
  })
  it('rejects truncated backups and discards billing identifiers on restore', async () => {
    const p = project('Film')
    p.calls.push({ protocol: 'plan', group: 1, receipt: 'client:original', model: 'writer', created: 1 })
    const file = backup(p)
    await expect(restore(file.slice(0, file.size - 1))).rejects.toThrow()
    expect((await restore(file)).calls).toEqual([])
  })
})

it('quotes the actual storyboard aspect ratio tier instead of falling back to auto', () => {
  const model = {
    protocol: 'images',
    sizes: ['auto', '1024x1024', '1280x720', '720x1280'],
    pricing: { mode: 'image', image_price_1k: 0.01, image_price_2k: 0.03 }
  } as StudioModel
  expect(imageQuote(model, true)).toBe(0.03)
  expect(imageQuote(model, false)).toBe(0.03)
})

it('does not replace a freshly trimmed take when an older job is recovered', () => {
  const s = shot('sea')
  s.clip = 'selected'
  s.end = 4
  const job = {
    previousClip: s.clip,
    previousStart: 0,
    previousEnd: 4,
    mode: s.mode,
    seconds: s.seconds,
    visual: s.prompt,
    versions: [],
    id: 'job',
    shot: s.id,
    group: 1,
    protocol: 'grok',
    model: 'v',
    state: 'pending',
    prompt: s.prompt,
    resolution: '720',
    created: 1
  } satisfies Job
  expect(matchesJob(job, s)).toBe(true)
  s.start = 0.5
  expect(matchesJob(job, s)).toBe(false)
})
