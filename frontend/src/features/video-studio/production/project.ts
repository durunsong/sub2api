import { imageToDataURL } from '@/features/image-studio/api'
import { videoOptions } from '../parameters'
import type { VideoModel } from '../types'
import type { VideoRequest } from '../api'

export const uid = (): string => crypto.randomUUID()
export const kinds = ['drama', 'narration', 'ad'] as const
export const roles = ['character', 'scene', 'prop'] as const
export type AssetKind = (typeof roles)[number]
export interface Version {
  id: string
  description: string
  image?: Blob
}
export interface Asset {
  id: string
  kind: AssetKind
  name: string
  versions: Version[]
}
export interface Clip {
  id: string
  blob: Blob
  seconds: number
}
export interface Job {
  id: string
  created: number
  shot: string
  group: number
  protocol: string
  model: string
  task?: string
  visual?: string
  previousClip?: string
  previousStart?: number
  previousEnd?: number
  mode?: Shot['mode']
  mediaRevision?: string
  state: 'unknown' | 'pending' | 'done' | 'failed'
  progress?: number
  prompt: string
  versions: string[]
  seconds: number
  resolution: string
}
export interface Shot {
  id: string
  prompt: string
  speech: string
  subtitle: string
  seconds: number
  refs: string[]
  mode: 'frames' | 'reference'
  mediaRevision?: string
  frameBasis?: string
  frame?: Blob
  tail?: Blob
  audio?: Blob
  clips: Clip[]
  clip: string
  start: number
  end: number
  volume: number
  dub: number
}
export interface Episode {
  proposal?: Plan
  id: string
  title: string
  source: string
  revisions: string[]
  shots: Shot[]
}
export interface Call {
  protocol: 'frame' | 'speech' | 'plan'
  group: number
  receipt?: string
  model: string
  created: number
}
export interface Project {
  calls: Call[]
  id: string
  title: string
  kind: (typeof kinds)[number]
  mode?: Shot['mode'] // Older projects retain per-shot choices.
  episodes: Episode[]
  assets: Asset[]
  jobs: Job[]
  text: string
  image: string
  video: string
  voiceGroup: number
  voice: string
  language: string
  resolution: string
  portrait: boolean
  revision: number
}
export interface Plan {
  assets: { kind: AssetKind; name: string; description: string }[]
  episodes: {
    title: string
    shots: { prompt: string; speech: string; seconds: number; assets: string[] }[]
  }[]
}
export function shot(prompt = '', mode: Shot['mode'] = 'frames'): Shot {
  return {
    id: uid(),
    prompt,
    speech: '',
    subtitle: '',
    seconds: 6,
    refs: [],
    mode,
    clips: [],
    clip: '',
    start: 0,
    end: 0,
    volume: 1,
    dub: 1
  }
}
export function episode(title: string): Episode {
  return { id: uid(), title, source: '', revisions: [], shots: [] }
}
export function project(title: string): Project {
  return {
    id: uid(),
    title,
    kind: 'drama',
    mode: 'frames',
    episodes: [episode('01')],
    assets: [],
    jobs: [],
    calls: [],
    text: '',
    image: '',
    video: '',
    voiceGroup: 0,
    voice: 'eve',
    language: 'zh',
    resolution: '720',
    portrait: false,
    revision: 0
  }
}
export function applyPlan(p: Project, plan: Plan, index = 0) {
  const active = p.episodes[index]
  if (!active || !plan.episodes.length || (p.kind === 'ad' && plan.episodes.length !== 1))
    throw Error('limits')
  // Stage all changes first. Invalid edited plans must not leave partial assets behind.
  const next: Asset[] = []
  const extra: { asset: Asset; version: Version }[] = []
  const versions = new Map<string, string>()
  for (const a of plan.assets) {
    const matches = p.assets.filter((x) => x.kind === a.kind && x.name.trim() === a.name.trim())
    const existing = matches.length === 1 ? matches[0] : undefined
    const exact = existing?.versions.filter((v) => v.description.trim() === a.description.trim())
    let version = exact?.length === 1 ? exact[0] : undefined
    if (!version) {
      version = { id: uid(), description: a.description }
      if (existing) extra.push({ asset: existing, version })
      else next.push({ id: uid(), name: a.name, kind: a.kind, versions: [version] })
    }
    versions.set(a.name, version.id)
  }
  const episodes = plan.episodes.map((e) => {
    if (!e.title.trim() || !e.shots.length) throw Error('empty')
    return {
      ...episode(e.title),
      shots: e.shots.map((s) => {
        if (!s.prompt.trim()) throw Error('prompt')
        if (s.speech.length > 2000 || !Number.isInteger(s.seconds) || s.seconds < 4 || s.seconds > 15)
          throw Error('limits')
        return {
          ...shot(s.prompt, p.mode),
          speech: s.speech,
          subtitle: s.speech,
          seconds: s.seconds,
          refs: s.assets.map((name) => {
            const id = versions.get(name)
            if (!id) throw Error('reference')
            return id
          })
        }
      })
    }
  })
  const same = (a: Shot, b: Shot) =>
    a.prompt === b.prompt &&
    a.speech === b.speech &&
    a.seconds === b.seconds &&
    a.mode === b.mode &&
    a.refs.length === b.refs.length &&
    a.refs.every((id, i) => id === b.refs[i])
  const fresh = episodes.filter(
    (ep) =>
      !p.episodes.some((old) => {
        if (p.kind === 'ad') {
          const tail = old.shots.slice(-ep.shots.length)
          return tail.length === ep.shots.length && ep.shots.every((s, i) => same(s, tail[i]))
        }
        return (
          old.title === ep.title &&
          old.shots.length === ep.shots.length &&
          ep.shots.every((s, i) => same(s, old.shots[i]))
        )
      })
  )
  if (!fresh.length) return -1
  const fillsCurrent = !active.shots.length || p.kind === 'ad'
  if (
    p.assets.length + next.length > 1000 ||
    p.episodes.length + fresh.length - (fillsCurrent ? 1 : 0) > 1000
  )
    throw Error('limits')
  p.assets.push(...next)
  for (const { asset, version } of extra) asset.versions.push(version)
  if (!active.shots.length) {
    const first = fresh.shift()!
    active.title = first.title
    active.shots = first.shots
    p.episodes.splice(index + 1, 0, ...fresh)
    return index
  }
  if (p.kind === 'ad') {
    active.shots.push(...fresh[0].shots)
    return index
  }
  const start = p.episodes.length
  fresh[0].source = active.source
  p.episodes.push(...fresh)
  return start
}
export function references(p: Project, s: Shot) {
  return s.refs.map((id) => {
    const a = p.assets.find((a) => a.versions.some((v) => v.id === id))
    if (!a) throw Error('reference')
    const version = a.versions.find((v) => v.id === id)!
    return { ...version, name: a.name }
  })
}
export function describeShot(p: Project, s: Shot) {
  return [s.prompt.trim(), ...references(p, s).map((v) => `${v.name}: ${v.description}`)].join('\n')
}
export function frameBasis(s: Shot) {
  return JSON.stringify([s.prompt.trim(), s.refs])
}
export function outdated(s: Shot) {
  return !!s.frame && !!s.frameBasis && s.frameBasis !== frameBasis(s)
}
function checkImages(images: (Blob | undefined)[], max: number): Blob[] {
  if (images.some((b) => !b)) throw Error('reference')
  const blobs = images as Blob[]
  if (
    blobs.length > max ||
    blobs.some((b) => !b.size || b.size > 10 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/.test(b.type)) ||
    blobs.reduce((n, b) => n + b.size, 0) > 30 * 1024 * 1024
  )
    throw Error('limits')
  return blobs
}
export function storyboardInput(p: Project, s: Shot, max: number) {
  const text = describeShot(p, s)
  if (!s.prompt.trim() || Array.from(text).length > 16000) throw Error('prompt')
  return {
    text,
    refs: checkImages(
      references(p, s).map((v) => v.image),
      max
    )
  }
}
export function videoInput(p: Project, s: Shot, model: VideoModel) {
  const prompt = describeShot(p, s)
  if (!s.prompt.trim() || prompt.length > 32000) throw Error('prompt')
  const imgs =
    s.mode === 'frames'
      ? [s.frame, s.tail].filter((b): b is Blob => !!b)
      : references(p, s).map((v) => v.image)
  const input = {
    mode: s.mode,
    seconds: s.seconds,
    resolution: p.resolution,
    size: p.portrait ? '9:16' : '16:9'
  }
  const opts = videoOptions(model, input, imgs.length)
  if (
    !opts.modes.includes(s.mode) ||
    opts.parameters.resolution !== input.resolution ||
    opts.parameters.seconds !== s.seconds
  )
    throw Error('limits')
  if (s.mode === 'frames' && !s.frame) throw Error('missingFrame')
  if (s.mode === 'reference' && !imgs.length) throw Error('missingRefs')
  if (s.mode === 'frames' && outdated(s)) throw Error('outdated')
  return { prompt, parameters: opts.parameters, images: checkImages(imgs, opts.limit) }
}
export async function videoRequest(p: Project, s: Shot, model: VideoModel): Promise<VideoRequest> {
  const { prompt, parameters, images } = videoInput(p, s, model)
  return {
    production: true,
    model_id: model.id,
    prompt,
    ...parameters,
    references: await Promise.all(images.map(imageToDataURL))
  }
}
export function timeline(e: Episode) {
  let offset = 0
  if (!e.shots.length) throw Error('empty')
  return e.shots.map((s, i) => {
    const clip = s.clips.find((c) => c.id === s.clip)
    if (
      !clip ||
      !Number.isFinite(s.start) ||
      !Number.isFinite(s.end) ||
      s.start < 0 ||
      s.end > clip.seconds ||
      s.end - s.start < 0.1
    )
      throw Error(`clip:${i + 1}`)
    const item = { ...s, blob: clip.blob, duration: s.end - s.start, offset }
    offset += item.duration
    return item
  })
}
export function reconcile<T extends { id: number; request_id: string; group_id: number | null }>(
  jobs: { task?: string; group: number; protocol: string; receipt?: string }[],
  rows: T[]
): T[] {
  const keys = new Set<string>()
  for (const j of jobs) {
    if (j.task && (j.protocol === 'grok' || j.protocol === 'muse'))
      keys.add(`${j.group}:grok-video:${j.task}`)
    else if (j.receipt) keys.add(`${j.group}:${j.receipt}`)
  }
  return [
    ...new Map(rows.filter((r) => keys.has(`${r.group_id}:${r.request_id}`)).map((r) => [r.id, r])).values()
  ]
}

// A length-prefixed UTF-8 manifest followed by binary slices, not base64 copies of entire videos.
export function backup(p: Project) {
  const parts: Blob[] = []
  const manifest = new TextEncoder().encode(
    JSON.stringify({ version: 1, project: { ...p, jobs: [], calls: [] } }, (key, value) => {
      if (key === 'proposal') return undefined
      if (!(value instanceof Blob)) return value
      parts.push(value)
      return { media: parts.length, size: value.size, type: value.type }
    })
  )
  if (manifest.length > 8 * 1024 * 1024) throw Error('backup')
  const header = new Uint8Array(4)
  new DataView(header.buffer).setUint32(0, manifest.length)
  return new Blob([header, manifest, ...parts], { type: 'application/octet-stream' })
}
function read(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as ArrayBuffer)
    r.onerror = () => reject(Error('backup'))
    r.readAsArrayBuffer(blob)
  })
}
export async function restore(file: Blob): Promise<Project> {
  const fail = (): never => {
    throw Error('backup')
  }
  const length = new DataView(await read(file.slice(0, 4))).getUint32(0)
  let offset = 4 + length,
    media = 0
  if (length > 8 * 1024 * 1024 || offset > file.size) fail()
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(await read(file.slice(4, offset)))
  const data = JSON.parse(raw, (key, v) => {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) fail()
    if (!v || typeof v !== 'object' || !('media' in v)) return v
    if (
      v.media !== ++media ||
      !Number.isSafeInteger(v.size) ||
      v.size <= 0 ||
      v.size > 256 * 1024 * 1024 ||
      typeof v.type !== 'string' ||
      offset + v.size > file.size
    )
      fail()
    offset += v.size
    return file.slice(offset - v.size, offset, v.type)
  })
  const p: Project = data.project
  const text = (x: unknown) => typeof x === 'string' && x.length <= 1000000
  const image = (x?: Blob) => !x || (x instanceof Blob && /^image\/(png|jpeg|webp)$/.test(x.type))
  const ids = new Set<string>()
  const check = (id: string) => {
    if (!text(id) || !id || id.length > 100 || ids.has(id)) fail()
    ids.add(id)
  }
  if (
    data.version !== 1 ||
    offset !== file.size ||
    !kinds.includes(p.kind) ||
    (p.mode !== undefined && !['frames', 'reference'].includes(p.mode)) ||
    !Array.isArray(p.episodes) ||
    !p.episodes.length ||
    p.episodes.length > 1000 ||
    !Array.isArray(p.assets) ||
    p.assets.length > 1000 ||
    ![p.title, p.text, p.video, p.image, p.voice, p.language].every(text) ||
    !['480', '720', '1080'].includes(p.resolution) ||
    typeof p.portrait !== 'boolean' ||
    !Number.isSafeInteger(p.voiceGroup)
  )
    fail()
  for (const a of p.assets) {
    check(a.id)
    if (!roles.includes(a.kind) || !text(a.name) || !Array.isArray(a.versions) || !a.versions.length) fail()
    for (const v of a.versions) {
      check(v.id)
      if (!text(v.description) || !image(v.image)) fail()
    }
  }
  for (const e of p.episodes) {
    delete e.proposal
    check(e.id)
    if (
      !text(e.title) ||
      !text(e.source) ||
      !Array.isArray(e.revisions) ||
      !e.revisions.every(text) ||
      !Array.isArray(e.shots)
    )
      fail()
    for (const s of e.shots) {
      check(s.id)
      if (
        ![s.prompt, s.speech, s.subtitle, s.clip].every(text) ||
        !['frames', 'reference'].includes(s.mode) ||
        (p.mode && p.mode !== s.mode) ||
        (s.mediaRevision !== undefined && !text(s.mediaRevision)) ||
        (s.frameBasis !== undefined && !text(s.frameBasis)) ||
        !image(s.frame) ||
        !image(s.tail) ||
        !Array.isArray(s.refs) ||
        s.refs.length > 100 ||
        !Array.isArray(s.clips) ||
        ![s.volume, s.dub].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) ||
        ![s.start, s.end, s.seconds].every(Number.isFinite)
      )
        fail()
      if (
        s.audio &&
        (!(s.audio instanceof Blob) || !/^audio\/(mpeg|wav|x-wav|mp4|ogg|webm)$/.test(s.audio.type))
      )
        fail()
      references(p, s)
      for (const c of s.clips) {
        check(c.id)
        if (
          !(c.blob instanceof Blob) ||
          !['video/mp4', 'video/webm'].includes(c.blob.type) ||
          !Number.isFinite(c.seconds) ||
          c.seconds <= 0
        )
          fail()
      }
      if (s.clip && !s.clips.some((c) => c.id === s.clip)) fail()
    }
  }
  return { ...p, id: uid(), revision: 0, jobs: [], calls: [] }
}
