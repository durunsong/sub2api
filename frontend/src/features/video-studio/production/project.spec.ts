import { describe, expect, it } from 'vitest'
import {
  project,
  episode,
  shot,
  applyPlan,
  storyboardInput,
  frameBasis,
  timeline,
  backup,
  restore,
  videoRequest,
  reconcile
} from './project'

describe('local production', () => {
  it('pins asset versions to individual shots across episodes and does not replace existing work', () => {
    const p = project('A')
    p.episodes[0].source = 'original'
    const unit = { prompt: 'wide', speech: 'hi', seconds: 5, assets: ['lead'] }
    applyPlan(p, {
      assets: [{ kind: 'character', name: 'lead', description: 'blue' }],
      episodes: [
        { title: 'A', shots: [unit] },
        { title: 'B', shots: [unit] }
      ]
    })
    expect(p.episodes[0].source).toBe('original')
    expect(p.episodes).toHaveLength(2)
    const a = p.episodes[0].shots[0],
      b = p.episodes[1].shots[0]
    expect(a.refs).toEqual([p.assets[0].versions[0].id])
    a.refs = []
    expect(b.refs).toHaveLength(1)
    expect(b.subtitle).toBe('hi')
  })
  it('rejects missing media and invalid trim instead of skipping a shot', () => {
    const e = episode('A')
    e.shots = [shot('one'), shot('two')]
    expect(() => timeline(e)).toThrow()
    for (const s of e.shots) {
      s.clips.push({ id: s.id, blob: new Blob(['clip'], { type: 'video/mp4' }), seconds: 5 })
      s.clip = s.id
      s.start = 1
      s.end = 4
    }
    expect(timeline(e).map((x) => x.offset)).toEqual([0, 3])
    e.shots[1].end = 6
    expect(() => timeline(e)).toThrow()
  })
  it('restores a separate project without active tasks and rejects malformed backups', async () => {
    const p = project('Demo')
    const s = shot('one')
    p.episodes[0].shots.push(s)
    s.frame = new Blob(['img'], { type: 'image/png' })
    const copy = await restore(await backup(p))
    expect(copy.id).not.toBe(p.id)
    expect(copy.episodes[0].shots[0].frame?.size).toBe(3)
    await expect(restore(new Blob(['{}']))).rejects.toThrow()
  })
  it('does not silently drop unsupported reference images or change the mode', async () => {
    const p = project('A'),
      s = shot('one')
    s.mode = 'reference'
    s.refs = ['missing']
    const model = {
      id: 'g',
      group_id: 1,
      group_name: 'G',
      label: 'G',
      model: 'grok-imagine-video',
      protocol: 'grok' as const
    }
    await expect(videoRequest(p, s, model)).rejects.toThrow()
    s.refs = []
    s.seconds = 99
    await expect(videoRequest(p, s, model)).rejects.toThrow()
  })
  it('matches exact task and group only and never double counts a settlement', () => {
    const job = { task: 'one', group: 1, protocol: 'grok' }
    const log = { id: 1, request_id: 'grok-video:one', group_id: 1, actual_cost: 0.23, billing_type: 0 }
    expect(reconcile([job, job], [log, log, { ...log, id: 2, group_id: 2 }])).toEqual([log])
    expect(reconcile([job], [{ ...log, request_id: 'one' }])).toEqual([])
  })
})

it('matches only supported stable IDs or a server supplied receipt, not a time or model guess', () => {
  const rows = ['grok-video:muse_01', 'client:plan', 'grok_audio:voice', 'client:other'].map(
    (request_id, id) => ({ request_id, id, group_id: 2 })
  )
  const calls = [
    { task: 'muse_01', protocol: 'muse', group: 2 },
    { receipt: 'client:plan', group: 2, protocol: 'plan' },
    { receipt: 'grok_audio:voice', group: 2, protocol: 'speech' }
  ]
  expect(reconcile(calls, rows)).toEqual(rows.slice(0, 3))
})

it('keeps the active source, avoids duplicate plans and pins changed designs as separate versions', () => {
  const p = project('A')
  p.mode = 'reference'
  const original = episode('02')
  original.source = 'original'
  original.revisions = ['draft']
  p.episodes.push(original)
  const plan = {
    assets: [{ kind: 'character' as const, name: 'Lee', description: 'blue' }],
    episodes: [{ title: 'Beach', shots: [{ prompt: 'sea', speech: '', seconds: 6, assets: ['Lee'] }] }]
  }
  applyPlan(p, plan, 1)
  expect(p.episodes[1]).toMatchObject({
    id: original.id,
    source: 'original',
    revisions: ['draft'],
    title: 'Beach'
  })
  const s = original.shots[0]
  expect(s.mode).toBe('reference')
  applyPlan(p, plan, 1)
  expect(p.episodes).toHaveLength(2)
  plan.assets[0].description = 'green'
  plan.episodes[0].title = 'Hills'
  applyPlan(p, plan, 1)
  expect(p.assets).toHaveLength(1)
  expect(p.assets[0].versions).toHaveLength(2)
  expect(s.refs).toEqual([p.assets[0].versions[0].id])
  expect(p.episodes[2].shots[0].refs).toEqual([p.assets[0].versions[1].id])
})

it('does not silently allow text-only generation in either production path', async () => {
  const p = project('film'),
    s = shot('sea')
  const model = {
    id: '1:v',
    model: 'grok-imagine-video',
    group_id: 1,
    label: 'V',
    group_name: 'g',
    protocol: 'grok' as const
  }
  await expect(videoRequest(p, s, model)).rejects.toThrow('missingFrame')
  s.mode = 'reference'
  await expect(videoRequest(p, s, model)).rejects.toThrow('missingRefs')
})

it('preflights all referenced images and requires review after the shot changes', async () => {
  const p = project('film'),
    s = shot('sea')
  const model = {
    id: '1:v',
    model: 'grok-imagine-video',
    group_id: 1,
    label: 'V',
    group_name: 'g',
    protocol: 'grok' as const
  }
  p.assets.push({ id: 'lead', kind: 'character', name: 'A', versions: [{ id: 'one', description: 'blue' }] })
  s.refs = ['one']
  expect(() => storyboardInput(p, s, 1)).toThrow('reference')
  const image = new Blob(['frame'], { type: 'image/png' })
  p.assets[0].versions[0].image = image
  expect(storyboardInput(p, s, 1).refs).toEqual([image])
  s.frame = image
  s.frameBasis = frameBasis(s)
  const input = await videoRequest(p, s, model)
  expect(input).toMatchObject({ production: true, size: 'auto', mode: 'frames' })
  s.prompt = 'cliff'
  await expect(videoRequest(p, s, model)).rejects.toThrow('outdated')
  s.frameBasis = frameBasis(s)
  s.seconds = 6.5
  await expect(videoRequest(p, s, model)).rejects.toThrow('limits')
})

it('keeps proposals out of portable imports and accepts old mixed-mode projects', async () => {
  const p = project('legacy')
  delete p.mode
  p.episodes[0].proposal = { assets: [], episodes: [] }
  p.episodes[0].shots = [shot('a'), shot('b', 'reference')]
  const copy = await restore(backup(p))
  expect(copy.episodes[0].proposal).toBeUndefined()
  expect(copy.episodes[0].shots.map((s) => s.mode)).toEqual(['frames', 'reference'])
})

it('rejects invalid proposals atomically and keeps ads to one episode', () => {
  const p = project('ad')
  p.kind = 'ad'
  const item = {
    title: 'Sale',
    shots: [{ prompt: 'product', speech: 'hello', seconds: 5, assets: ['item'] }]
  }
  const assets = [{ kind: 'prop' as const, name: 'item', description: 'blue' }]
  expect(() => applyPlan(p, { assets, episodes: [item, item] })).toThrow('limits')
  expect(() =>
    applyPlan(p, { assets, episodes: [{ ...item, shots: [{ ...item.shots[0], prompt: ' ' }] }] })
  ).toThrow('prompt')
  expect(p.assets).toHaveLength(0)
  applyPlan(p, { assets, episodes: [item] })
  item.shots[0].prompt = 'detail'
  applyPlan(p, { assets, episodes: [item] })
  expect(p.episodes).toHaveLength(1)
  expect(p.episodes[0].shots.map((s) => s.prompt)).toEqual(['product', 'detail'])
  expect(p.assets[0].versions).toHaveLength(1)
})
