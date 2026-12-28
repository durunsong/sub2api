<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getModelPlaza, type ModelPlazaGroup } from '@/api/modelPlaza'
import { usageAPI } from '@/api/usage'
import type { UsageLog } from '@/types'
import { imageStudioAPI, type StudioModel, type WorkflowModel } from '@/features/image-studio/api'
import { imageImportError } from '@/features/image-studio/importBatch'
import { IMAGE_IMPORT_ACCEPT, prepareImageImport } from '@/features/image-studio/imageImport'
import { createImageStudioDB } from '@/features/image-studio/storage'
import { createVideoStudioDB } from '../storage'
import { videoOptions } from '../parameters'
import { videoStudioAPI } from '../api'
import { readVideoMetadata } from '../media'
import type { VideoModel } from '../types'
import VideoMedia from '../components/VideoMedia.vue'
import FileButton from './FileButton.vue'
import AudioPlayer from './AudioPlayer.vue'
import { productionDB } from './storage'
import { addClip, productionClient, quote, imageQuote } from './operations'
import {
  applyPlan,
  backup,
  describeShot,
  storyboardInput,
  frameBasis,
  outdated,
  videoInput,
  episode,
  kinds,
  project,
  reconcile,
  references,
  restore,
  roles,
  shot,
  uid,
  videoRequest,
  type Asset,
  type AssetKind,
  type Job,
  type Project,
  type Shot,
  type Version
} from './project'
import { boards, boardArchive, download, draft, renderMP4 } from './export'

const wide = typeof window.matchMedia !== 'function' || window.matchMedia('(min-width:851px)').matches
const props = defineProps<{ user: number; active: boolean }>()
const { t } = useI18n()
const tr = (key: string, args: Record<string, string | number> = {}) => t('production.' + key, args)
const tabs = ['script', 'assets', 'shots', 'edit', 'jobs'] as const
const tab = ref<(typeof tabs)[number]>('script'),
  root = ref<HTMLElement>()
const db = productionDB(props.user),
  life = new AbortController(),
  signal = life.signal
const api = productionClient(props.user, signal)
const projects = ref<Project[]>([]),
  index = ref(0),
  part = ref(0),
  selected = ref(0)
const p = computed(() => projects.value[index.value]),
  e = computed(() => p.value.episodes[part.value]),
  current = computed(() => e.value.shots[selected.value])
const status = ref(''),
  failure = ref(''),
  busy = ref(''),
  message = ref(''),
  paused = ref(false),
  ready = ref(false)
const plan = computed(() => e.value.proposal),
  locked = computed(() => p.value.episodes.some((ep) => ep.shots.length || ep.proposal)),
  include = ref<string[]>([]),
  movie = shallowRef<Blob>(),
  matched = ref<UsageLog[]>([])
const videos = ref<VideoModel[]>([]),
  images = ref<StudioModel[]>([]),
  writers = ref<WorkflowModel[]>([]),
  voices = ref<{ id: number; name: string }[]>([]),
  prices = shallowRef<ModelPlazaGroup[]>([])
const library = shallowRef<{ name: string; blob: Blob; kind: 'image' | 'video' }[]>([])
function loadLibrary() {
  void run(async () => {
    const imageDB = createImageStudioDB(props.user),
      videoDB = createVideoStudioDB(props.user)
    try {
      const [images, assets, records] = await Promise.all([
        imageDB.listAssets(),
        videoDB.list('assets'),
        videoDB.list('records')
      ])
      signal.throwIfAborted()
      library.value = [
        ...images.map((a) => ({ name: a.name, blob: a.image, kind: 'image' as const })),
        ...assets,
        ...records.flatMap((r) =>
          r.video ? [{ name: r.prompt, blob: r.video, kind: 'video' as const }] : []
        )
      ]
      if (!library.value.length) message.value = t('videoStudio.noAssets')
    } finally {
      imageDB.close()
      videoDB.close()
    }
  })
}
function importAsset(name: string, blob: Blob) {
  p.value.assets.push({
    id: uid(),
    kind: 'prop',
    name: name.slice(0, 100),
    versions: [{ id: uid(), description: '', image: blob }]
  })
  library.value = []
}
const video = computed(() => videos.value.find((m) => m.id === p.value.video))
const image = computed(() => images.value.find((m) => m.id === p.value.image))
const writer = computed(() => writers.value.find((m) => m.id === p.value.text))
const controls = computed(() => [
  { key: 'text' as const, label: 'textModel', models: writers.value },
  { key: 'image' as const, label: 'imageModel', models: images.value },
  { key: 'video' as const, label: 'videoModel', models: videos.value }
])
const money = (n: number) => '$' + n.toLocaleString('en-US', { maximumFractionDigits: 10 })
const subtotal = (type: number) =>
  money(matched.value.filter((r) => r.billing_type === type).reduce((sum, r) => sum + r.actual_cost, 0))
const activeClip = (s: Shot) => s.clips.find((c) => c.id === s.clip)
const shotFor = (j: Job) => p.value.episodes.flatMap((ep) => ep.shots).find((s) => s.id === j.shot)
const unresolved = (s: Shot) =>
  p.value.jobs.some((j) => j.shot === s.id && ['pending', 'unknown'].includes(j.state))
const needsVideo = (s: Shot) => !s.clip && !s.clips.length && !unresolved(s)
const pending = computed(() => e.value.shots.filter(needsVideo))
const allPending = computed(() => p.value.episodes.flatMap((ep) => ep.shots.filter(needsVideo)))
let timer: ReturnType<typeof setTimeout> | undefined,
  dirty: Project | undefined,
  retrieving: AbortController | undefined,
  exporting: AbortController | undefined
function explain(err: unknown) {
  const reason = err instanceof Error ? err.message : ''
  if (imageImportError(err)) return t(reason)
  if (reason.startsWith('board:')) return tr('boardError', { n: reason.split(':')[1] })
  if (reason.startsWith('clip:')) return tr('clipError', { n: reason.split(':')[1] })
  return tr(
    [
      'conflict',
      'storage',
      'media',
      'encoder',
      'limits',
      'empty',
      'prompt',
      'reference',
      'missingFrame',
      'missingRefs',
      'outdated',
      'selectModel',
      'noRepeat'
    ].includes(reason)
      ? reason
      : 'error'
  )
}
async function save(target = p.value) {
  if (!target) return
  if (dirty === target) {
    clearTimeout(timer)
    dirty = undefined
  }
  status.value = 'saving'
  try {
    await db.save(target)
    if (!dirty) status.value = 'saved'
    failure.value = ''
  } catch (err) {
    failure.value = explain(err)
    status.value = ''
    throw err
  }
}
function flush() {
  if (dirty) void save(dirty).catch(() => {})
}
watch(
  p,
  (value, previous) => {
    if (!value || value !== previous || !ready.value || signal.aborted) return
    movie.value = undefined
    dirty = value
    status.value = 'saving'
    clearTimeout(timer)
    timer = setTimeout(flush, 250)
  },
  { deep: true, flush: 'sync' }
)
function resetView() {
  library.value = []
  part.value = 0
  selected.value = 0
  include.value = []
  movie.value = undefined
  matched.value = []
  nextPage.value = 0
  message.value = ''
  tab.value = 'script'
}
function switchProject(i: number) {
  flush()
  index.value = i
  resetView()
}
function switchEpisode(i: number) {
  message.value = ''
  include.value = []
  part.value = i
  selected.value = 0
  movie.value = undefined
}
function addProject(value = project(tr('untitled'))) {
  projects.value.push(value)
  switchProject(projects.value.length - 1)
  void save().catch(() => {})
}
function copyMode() {
  void run(async () => {
    const mode = p.value.mode === 'reference' ? 'frames' : 'reference'
    if (!confirm(tr('copyConfirm', { mode: t('videoStudio.' + mode) }))) return
    const copy = await restore(backup(p.value))
    copy.mode = mode
    copy.title += ' · ' + t('videoStudio.' + mode)
    for (const ep of copy.episodes) for (const s of ep.shots) s.mode = mode
    addProject(copy)
  })
}
function addEpisode() {
  p.value.episodes.push(episode(String(p.value.episodes.length + 1).padStart(2, '0')))
  switchEpisode(p.value.episodes.length - 1)
  tab.value = 'script'
}
function removeEpisode() {
  if (e.value.shots.some(unresolved) && !confirm(tr('removePending'))) return
  if (!confirm(tr('removeConfirm'))) return
  const i = part.value
  switchEpisode(0)
  p.value.episodes.splice(i, 1)
}
function removeProject() {
  if (
    p.value.jobs.some((j) => j.state === 'pending' || j.state === 'unknown') &&
    !confirm(tr('removePending'))
  )
    return
  if (!confirm(tr('removeConfirm'))) return
  void run(async () => {
    clearTimeout(timer)
    dirty = undefined
    await db.save(p.value, true)
    projects.value.splice(index.value, 1)
    switchProject(0)
    if (!projects.value.length) addProject()
  })
}
function onStorage(event: StorageEvent) {
  if (event.key !== 'auth_user' && event.key !== null) return
  let user: number | undefined
  try {
    user = JSON.parse(event.newValue || 'null')?.id
  } catch {
    /* handle sign out */
  }
  if (user !== props.user) {
    flush()
    life.abort()
    exporting?.abort()
    projects.value = []
    ready.value = false
  }
}
watch(
  () => props.active,
  (on) => {
    if (!on) {
      root.value?.querySelectorAll('audio,video').forEach((el) => (el as HTMLMediaElement).pause())
      exporting?.abort()
      pause()
      flush()
    }
  }
)
const refreshing = ref(false)
async function refreshModels() {
  if (refreshing.value) return
  refreshing.value = true
  if (message.value === tr('catalogError')) message.value = ''
  videos.value = []
  images.value = []
  writers.value = []
  voices.value = []
  prices.value = []
  const results = await Promise.allSettled([
    videoStudioAPI.catalog(signal).then((c) => {
      videos.value = c.enabled ? c.models : []
    }),
    imageStudioAPI.catalog(signal).then((c) => {
      images.value = c.enabled ? c.models : []
    }),
    imageStudioAPI.workflowModels(signal).then((c) => {
      writers.value = c.enabled ? c.models : []
    }),
    api.voices().then((rows) => {
      voices.value = rows
    }),
    getModelPlaza({ signal }).then((c) => {
      prices.value = c.groups || []
    })
  ])
  refreshing.value = false
  if (results.some((r) => r.status === 'rejected') && !signal.aborted) message.value = tr('catalogError')
}
const cursorKey = `video-production-cursor-${props.user}`
watch(
  () => [p.value?.id, p.value?.episodes[part.value]?.id],
  ([project, episode]) => {
    if (!project || !episode || !ready.value) return
    try {
      sessionStorage.setItem(cursorKey, JSON.stringify([project, episode]))
    } catch {
      /* optional navigation only */
    }
  }
)
onMounted(async () => {
  window.addEventListener('pagehide', flush)
  window.addEventListener('storage', onStorage)
  void refreshModels()
  try {
    const rows = await db.list()
    if (signal.aborted) return
    projects.value = rows
    if (rows.length) {
      try {
        const [projectID, episodeID] = JSON.parse(sessionStorage.getItem(cursorKey) || '[]')
        index.value = Math.max(
          0,
          rows.findIndex((row) => row.id === projectID)
        )
        part.value = Math.max(
          0,
          rows[index.value].episodes.findIndex((ep) => ep.id === episodeID)
        )
      } catch {
        /* optional navigation only */
      }
    }
    ready.value = true
    if (!rows.length) addProject()
  } catch {
    failure.value = tr('storage')
  }
})
onBeforeUnmount(() => {
  flush()
  life.abort()
  exporting?.abort()
  db.close()
  window.removeEventListener('pagehide', flush)
  window.removeEventListener('storage', onStorage)
})
function pause() {
  paused.value = true
  retrieving?.abort()
}
async function run(action: () => Promise<void>) {
  if (busy.value || signal.aborted) return
  busy.value = tr('working')
  message.value = ''
  paused.value = false
  try {
    await action()
  } catch (err) {
    if (!signal.aborted && !retrieving?.signal.aborted && !exporting?.signal.aborted)
      message.value = explain(err)
  } finally {
    if (paused.value && !message.value) message.value = tr('paused')
    busy.value = ''
    retrieving = undefined
    exporting = undefined
  }
}
async function confirmCharge(model: string, n = 1, price: number | null = null) {
  if (signal.aborted || paused.value) return false
  if (
    !confirm(
      tr('approve', {
        n,
        model,
        price: price == null ? tr('noPrice') : tr('price', { amount: money(price) })
      })
    )
  )
    return false
  await save()
  signal.throwIfAborted()
  return !paused.value
}
function exportBackup() {
  try {
    download(backup(p.value), p.value.title + '.studio')
  } catch {
    message.value = tr('storage')
  }
}
function manual() {
  const lines = e.value.source
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!lines.length || lines.length > 120) {
    message.value = tr('limits')
    return
  }
  selected.value = e.value.shots.length
  e.value.shots.push(...lines.map((text) => ({ ...shot(text, p.value.mode), speech: text, subtitle: text })))
  tab.value = 'shots'
}
function makePlan() {
  void run(async () => {
    const model = writer.value
    if (!model) throw Error('selectModel')
    const refs = p.value.assets
      .flatMap((a) => a.versions)
      .filter((v) => include.value.includes(v.id) && v.image)
      .map((v) => v.image!)
    if (!e.value.source.trim() || refs.length > 3 || (!model.supports_references && refs.length))
      throw Error('limits')
    if (refs.some((b) => b.size > 10 * 1024 * 1024)) throw Error('limits')
    for (const b of refs) await verifyImage(b)
    if (await confirmCharge(model.label)) {
      e.value.proposal = await api.plan(p.value, e.value.source, refs, model.group_id)
      await save()
    }
  })
}
function accept() {
  if (!plan.value) return
  if (e.value.shots.length && !confirm(tr(p.value.kind === 'ad' ? 'appendShots' : 'appendEpisodes'))) return
  try {
    const first = applyPlan(p.value, plan.value, part.value)
    e.value.proposal = undefined
    if (first < 0) {
      message.value = tr('duplicate')
      return
    }
    switchEpisode(first)
    tab.value = 'shots'
  } catch (err) {
    message.value = explain(err)
  }
}
function addAsset(kind: AssetKind) {
  p.value.assets.push({
    id: uid(),
    kind,
    name: tr(kind) + ' ' + (p.value.assets.length + 1),
    versions: [{ id: uid(), description: '' }]
  })
}
const used = (a: Asset) =>
  p.value.episodes.some((ep) =>
    ep.shots.some((s) => s.refs.some((id) => a.versions.some((v) => v.id === id)))
  )
function removeAsset(a: Asset) {
  if (used(a)) {
    message.value = tr('used')
    return
  }
  if (confirm(tr('removeConfirm'))) p.value.assets.splice(p.value.assets.indexOf(a), 1)
}
function addVersion(a: Asset, original: Version) {
  a.versions.push({ description: original.description, id: uid() })
}
const missingDesigns = computed(() =>
  p.value.assets
    .flatMap((a) => a.versions)
    .filter((v) => !v.image && v.description.trim() && e.value.shots.some((s) => s.refs.includes(v.id)))
)
const missingFrames = computed(() =>
  e.value.shots.filter((s) => s.mode === 'frames' && (!s.frame || outdated(s)))
)
const missingVoices = computed(() => e.value.shots.filter((s) => s.speech.trim() && !s.audio))
const routeChoices = computed(() =>
  video.value
    ? videoOptions(
        video.value,
        { mode: 'frames', seconds: 6, resolution: p.value.resolution, size: 'auto' },
        1
      ).modes
    : ['frames', 'reference']
)
async function verifyImage(blob: Blob) {
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
  } catch {
    throw Error('media')
  } finally {
    URL.revokeObjectURL(url)
  }
}
async function preflight(list: Shot[], images: (s: Shot) => Blob[]) {
  const checked = new Set<Blob>()
  const errors: string[] = []
  for (const s of list) {
    if (paused.value || signal.aborted) return false
    try {
      for (const blob of images(s)) {
        if (checked.has(blob)) continue
        await verifyImage(blob)
        checked.add(blob)
      }
    } catch (err) {
      if (signal.aborted) return false
      const i = p.value.episodes.findIndex((ep) => ep.shots.includes(s))
      const ep = p.value.episodes[i]
      const index = ep.shots.indexOf(s)
      if (!errors.length) {
        if (part.value !== i) switchEpisode(i)
        selected.value = index
      }
      errors.push(`${ep.title} · ${tr('shotIssue', { n: index + 1, reason: explain(err) })}`)
    }
  }
  if (!errors.length) return !paused.value && !signal.aborted
  tab.value = 'shots'
  message.value = errors.slice(0, 4).join(' · ') + (errors.length > 4 ? ` (+${errors.length - 4})` : '')
  return false
}
const currentLimits = computed(() => {
  const s = current.value
  if (!s || !video.value) return undefined
  const count = s.mode === 'frames' ? (s.tail ? 2 : 1) : Math.max(1, s.refs.length)
  const options = videoOptions(
    video.value,
    { mode: s.mode, resolution: p.value.resolution, seconds: s.seconds, size: 'auto' },
    count
  )
  return options.modes.includes(s.mode) ? options : undefined
})
const issue = computed(() => {
  if (!current.value || !video.value) return ''
  try {
    videoInput(p.value, current.value, video.value)
    return ''
  } catch (err) {
    return explain(err)
  }
})
function setFrame(s: Shot, field: 'frame' | 'tail', blob?: Blob) {
  s[field] = blob
  s.mediaRevision = uid()
  if (field === 'frame') s.frameBasis = blob ? frameBasis(s) : undefined
}
function makeImage(targets: (Version | Shot)[]) {
  void run(async () => {
    const model = image.value
    if (!model) throw Error('selectModel')
    const shots = targets.filter((v): v is Shot => 'prompt' in v)
    if (!(await preflight(shots, (s) => storyboardInput(p.value, s, model.max_references).refs))) return
    const inputs = targets.map((target) => {
      const input =
        'description' in target
          ? { text: target.description, refs: [] }
          : storyboardInput(p.value, target, model.max_references)
      if (!input.text.trim() || Array.from(input.text).length > 16000) throw Error('limits')
      return { ...input, target }
    })
    const price = imageQuote(model, p.value.portrait)
    if (!(await confirmCharge(model.label, inputs.length, price == null ? null : price * inputs.length)))
      return
    for (const [i, { text, refs, target }] of inputs.entries()) {
      if (paused.value) break
      signal.throwIfAborted()
      busy.value = `${tr('working')} ${i + 1} / ${inputs.length}`
      const blob = await api.image(p.value, model, text, refs, p.value.portrait)
      await verifyImage(blob)
      signal.throwIfAborted()
      if ('description' in target) target.image = blob
      else setFrame(target, 'frame', blob)
      await save()
    }
  })
}
function makeSpeech(shots: Shot[]) {
  void run(async () => {
    const group = voices.value.find((g) => g.id === p.value.voiceGroup)
    if (!group) throw Error('selectModel')
    if (shots.some((s) => !s.speech.trim() || s.speech.length > 2000)) throw Error('limits')
    if (!(await confirmCharge(`${group.name} · ${p.value.voice}`, shots.length))) return
    for (const [i, s] of shots.entries()) {
      if (paused.value) break
      signal.throwIfAborted()
      busy.value = `${tr('working')} ${i + 1} / ${shots.length}`
      s.audio = await api.speech(p.value, s.speech)
      await save()
    }
  })
}
function addShot() {
  e.value.shots.push(shot('', p.value.mode))
  selected.value = e.value.shots.length - 1
  tab.value = 'shots'
}
function move(i: number, by: number) {
  const list = e.value.shots
  const [item] = list.splice(i, 1)
  list.splice(i + by, 0, item)
  selected.value = i + by
  movie.value = undefined
}
function removeShot(i: number) {
  if (unresolved(e.value.shots[i]) && !confirm(tr('removePending'))) return
  if (confirm(tr('removeConfirm'))) {
    e.value.shots.splice(i, 1)
    selected.value = Math.max(0, i - 1)
    movie.value = undefined
  }
}
function setClip(s: Shot) {
  s.start = 0
  s.end = activeClip(s)?.seconds || 0
  movie.value = undefined
}
function importClip(s: Shot, file: Blob) {
  void run(async () => {
    if (!['video/mp4', 'video/webm'].includes(file.type) || file.size > 256 * 1024 * 1024)
      throw Error('media')
    const meta = await readVideoMetadata(file, signal)
    addClip(s, file, meta.videoDurationMs / 1000)
    library.value = []
  })
}
function importAudio(s: Shot, file: File) {
  void run(async () => {
    if (!/^audio\/(mpeg|wav|x-wav|mp4|ogg|webm)$/.test(file.type) || file.size > 32 * 1024 * 1024)
      throw Error('media')
    const ctx = new AudioContext()
    try {
      await ctx.decodeAudioData(await file.arrayBuffer())
      s.audio = file
    } finally {
      await ctx.close()
    }
  })
}
function importScript(file: File) {
  void run(async () => {
    if (file.size > 1024 * 1024) throw Error('limits')
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    if (text.length > 16000) throw Error('limits')
    if (e.value.source) e.value.revisions.push(e.value.source)
    e.value.source = text
  })
}
function picture(target: Shot | Version, field: 'frame' | 'tail' | 'image', file: File) {
  void run(async () => {
    busy.value = t('imageStudio.importing')
    const blob = await prepareImageImport(file)
    signal.throwIfAborted()
    if (paused.value) return
    if (field === 'image' && 'description' in target) target.image = blob
    else if (field !== 'image' && 'prompt' in target) setFrame(target, field, blob)
  })
}
function batch(list: Shot[]) {
  void run(async () => {
    const model = video.value
    if (!model) throw Error('selectModel')
    if (!list.length) throw Error('empty')
    if (!(await preflight(list, (s) => videoInput(p.value, s, model).images))) return
    if (list.some(unresolved) && !confirm(tr('noRepeat'))) return
    if (
      !(await confirmCharge(model.label, list.length, quote(prices.value, model, list, p.value.resolution)))
    )
      return
    for (const [i, s] of list.entries()) {
      if (paused.value) break
      signal.throwIfAborted()
      busy.value = `${tr('working')} ${i + 1} / ${list.length}`
      const input = await videoRequest(p.value, s, model)
      signal.throwIfAborted()
      if (paused.value) break
      const data: Job = {
        id: uid(),
        created: Date.now(),
        shot: s.id,
        group: model.group_id,
        protocol: model.protocol,
        model: model.model,
        state: 'unknown',
        prompt: input.prompt,
        previousClip: s.clip,
        previousStart: s.start,
        previousEnd: s.end,
        visual: s.prompt,
        mode: s.mode,
        mediaRevision: s.mediaRevision,
        versions: [...s.refs],
        seconds: s.seconds,
        resolution: p.value.resolution
      }
      p.value.jobs.unshift(data)
      const job = p.value.jobs[0]
      await save()
      signal.throwIfAborted()
      if (paused.value) {
        p.value.jobs.shift()
        await save()
        break
      }
      tab.value = 'jobs'
      const response = await api.create(input)
      job.task = response.id
      job.state = 'pending'
      await save()
      if (paused.value) break
      await retrieve(job, s)
      if (p.value.jobs[0].state !== 'done') {
        tab.value = 'jobs'
        break
      }
    }
    if (!paused.value && p.value.jobs[0]?.state === 'done') tab.value = 'shots'
    if (paused.value) {
      message.value = tr('paused')
      tab.value = 'jobs'
    }
  })
}
async function retrieve(job: Job, s: Shot) {
  retrieving = new AbortController()
  const controller = retrieving
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })
  try {
    signal.throwIfAborted()
    const before = s.clip
    await api.recover(job, s, save, controller.signal)
    if (job.state === 'done' && s.clip === before) message.value = tr('historyOnly')
    if (job.state === 'pending') message.value = tr('stillPending')
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
function openJob(j: Job) {
  const i = p.value.episodes.findIndex((ep) => ep.shots.some((s) => s.id === j.shot))
  if (i < 0) return
  switchEpisode(i)
  selected.value = e.value.shots.findIndex((s) => s.id === j.shot)
  tab.value = 'shots'
}
function recover(j: Job) {
  void run(async () => {
    const s = shotFor(j)
    if (s && j.task && j.state === 'pending') await retrieve(j, s)
  })
}
const nextPage = ref(0)
function checkUsage(page = 1) {
  void run(async () => {
    const rows = await usageAPI.query({ page, page_size: 100 }, { signal })
    signal.throwIfAborted()
    const recent = rows.items.filter((r) => r.user_id === props.user)
    matched.value = reconcile(
      [...p.value.jobs, ...p.value.calls],
      page === 1 ? recent : [...matched.value, ...recent]
    )
    nextPage.value = page < rows.pages ? page + 1 : 0
  })
}
const sheet = ref<HTMLElement>()
const printing = ref(false)
function printSheet() {
  void run(async () => {
    boards(e.value)
    printing.value = true
    try {
      await nextTick()
      if (!sheet.value) throw Error('media')
      await Promise.all(Array.from(sheet.value.querySelectorAll('img'), (img) => img.decode()))
      if (!paused.value && !signal.aborted) await window.print()
    } finally {
      printing.value = false
    }
  })
}
function output(mode: 'preview' | 'export' | 'draft' | 'boards' | 'animatic') {
  void run(async () => {
    exporting = new AbortController()
    const stop = exporting.signal
    const name = `${p.value.title}-${e.value.title}`
    if (mode === 'boards') {
      const archive = await boardArchive(e.value, stop)
      stop.throwIfAborted()
      download(archive, `${name}-boards.zip`)
      return
    }
    const blob =
      mode === 'draft'
        ? await draft(e.value, p.value.portrait, stop)
        : await renderMP4(
            e.value,
            p.value.portrait,
            stop,
            (n) => {
              busy.value = `${tr('working')} ${n} / ${e.value.shots.length}`
            },
            mode === 'animatic'
          )
    stop.throwIfAborted()
    if (mode === 'animatic') download(blob, `${name}-animatic.mp4`)
    else if (mode === 'preview') movie.value = blob
    else download(blob, `${p.value.title}-${e.value.title}.${mode === 'draft' ? 'zip' : 'mp4'}`)
  })
}
</script>
<template>
  <section ref="root" class="production" data-production>
    <div v-if="failure" class="warning" role="alert">
      {{ failure }} <button v-if="p" @click="save().catch(() => {})">{{ tr('retrySave') }}</button>
    </div>
    <div v-if="message" class="warning" role="alert">
      {{ message }} <button aria-label="Close" @click="message = ''">×</button>
    </div>
    <div v-if="busy" class="working" role="status">
      {{ busy }}
      <button @click="exporting ? exporting.abort() : pause()">
        {{ tr(exporting ? 'stop' : 'pause') }}
      </button>
    </div>
    <fieldset v-if="ready && p" :disabled="!!busy" class="layout">
      <aside>
        <div class="row between">
          <strong>{{ tr('project') }}</strong><button @click="addProject()">＋ {{ tr('newProject') }}</button>
        </div>
        <select
          :value="index"
          :aria-label="tr('project')"
          @change="switchProject(Number(($event.target as HTMLSelectElement).value))"
        >
          <option v-for="(row, i) in projects" :key="row.id" :value="i">
            {{ row.title || tr('untitled') }}
          </option>
        </select>
        <input v-model="p.title" :aria-label="tr('name')" maxlength="120" />
        <div class="row">
          <button @click="exportBackup">{{ tr('backup') }}</button>
          <FileButton accept=".studio" @pick="(file) => run(async () => addProject(await restore(file)))">{{
            tr('restore')
          }}</FileButton>
          <button class="danger" @click="removeProject">{{ tr('remove') }}</button>
        </div>
        <hr />
        <div class="row between">
          <strong>{{ tr('episode') }}</strong><button v-if="p.kind !== 'ad'" @click="addEpisode">
            ＋ {{ tr('addEpisode') }}
          </button>
        </div>
        <button v-if="p.episodes.length > 1" class="danger" @click="removeEpisode">
          {{ tr('removeEpisode') }}
        </button>
        <div class="episodes">
          <button
            v-for="(ep, i) in p.episodes"
            :key="ep.id"
            :aria-pressed="part === i"
            @click="switchEpisode(i)"
          >
            <span>{{ ep.title }}</span><small>{{ ep.proposal ? tr('review') : ep.shots.length }}</small>
          </button>
        </div>
        <hr />
        <details :open="wide">
          <summary>{{ tr('models') }}</summary>
          <button :disabled="refreshing" @click="refreshModels">{{ tr('refreshModels') }}</button>
          <label v-for="field in controls" :key="field.key"
            >{{ tr(field.label) }}
            <select v-model="p[field.key]">
              <option value="">{{ tr(field.models.length ? 'choose' : 'noModel') }}</option>
              <option v-for="m in field.models" :key="m.id" :value="m.id">
                {{ m.group_name }} · {{ m.label }}
              </option>
            </select>
          </label>
          <label
            >{{ tr('voiceModel')
            }}<select v-model="p.voiceGroup">
              <option :value="0">{{ tr(voices.length ? 'choose' : 'noModel') }}</option>
              <option v-for="g in voices" :key="g.id" :value="g.id">{{ g.name }}</option>
            </select></label
          >
          <div class="pair">
            <select v-model="p.voice" aria-label="Voice">
              <option v-for="v in ['eve', 'ara', 'rex', 'sal', 'leo']" :key="v">{{ v }}</option></select
            ><select v-model="p.language" aria-label="Language">
              <option value="zh">中文</option>
              <option value="en">English</option>
            </select>
          </div>
          <div class="pair">
            <select v-model="p.resolution" :aria-label="t('videoStudio.resolution')">
              <option v-for="r in ['480', '720', '1080']" :key="r" :value="r">{{ r }}p</option></select
            ><select v-model="p.portrait" :aria-label="t('videoStudio.ratio')">
              <option :value="false">16:9</option>
              <option :value="true">9:16</option>
            </select>
          </div>
        </details>
        <small>{{ tr('local') }}</small>
      </aside>
      <main>
        <header class="row between">
          <h2>{{ p.title || tr('untitled') }} <span>/</span> {{ e.title }}</h2>
          <small role="status">{{ status ? tr(status) : '' }}</small>
        </header>
        <nav>
          <button v-for="item in tabs" :key="item" :aria-pressed="tab === item" @click="tab = item">
            {{ tr(item) }}
          </button>
        </nav>
        <div v-if="p.mode && video && !routeChoices.includes(p.mode)" class="warning" role="alert">
          {{ tr('modeMismatch') }} <button @click="tab = 'script'">{{ tr('projectMode') }}</button>
        </div>
        <div v-if="tab === 'script'" class="panel script">
          <div class="pair">
            <label>{{ tr('scriptTitle') }}<input v-model="e.title" maxlength="150" /></label
            ><label
              >{{ tr('kind')
              }}<select v-model="p.kind" :disabled="locked" :aria-label="tr('kind')">
                <option
                  v-for="k in kinds"
                  :key="k"
                  :value="k"
                  :disabled="k === 'ad' && p.episodes.length > 1"
                >
                  {{ tr(k) }}
                </option>
              </select></label
            >
          </div>
          <div v-if="p.mode" class="row">
            <label
              >{{ tr('projectMode')
              }}<select v-model="p.mode" :disabled="locked">
                <option v-for="mode in ['frames', 'reference']" :key="mode" :value="mode">
                  {{ t('videoStudio.' + mode) }}
                </option>
              </select></label
            >
            <small>{{ tr('lockHint') }}</small>
            <button v-if="locked" @click="copyMode">{{ tr('copyMode') }}</button>
          </div>
          <div class="row between">
            <strong>{{ tr('source') }}</strong>
            <div v-if="!plan" class="row">
              <FileButton accept=".txt,.md" @pick="importScript">{{ tr('importText') }}</FileButton>
              <button :disabled="!e.source" @click="e.revisions.push(e.source)">{{ tr('snapshot') }}</button>
              <select
                v-if="e.revisions.length"
                :aria-label="tr('revision')"
                value=""
                @change="
                  (ev) => {
                    const el = ev.target as HTMLSelectElement
                    const old = e.source
                    e.source = e.revisions[Number(el.value)]
                    e.revisions.push(old)
                    el.value = ''
                  }
                "
              >
                <option value="" disabled>{{ tr('revision') }}</option>
                <option v-for="(r, i) in e.revisions" :key="i" :value="i">
                  {{ i + 1 }} · {{ r.slice(0, 20) }}
                </option>
              </select>
            </div>
          </div>
          <textarea
            v-model="e.source"
            class="source"
            :readonly="!!plan"
            :placeholder="tr('sourceHint')"
            :aria-label="tr('source')"
            maxlength="16000"
          />
          <div class="row between">
            <small>{{ e.source.length }} / 16000</small>
            <div class="row">
              <button v-if="!plan" :disabled="!e.source.trim()" @click="manual">
                {{ tr('manual') }}</button><button
                v-if="!plan"
                class="primary"
                :disabled="!e.source.trim() || !writer"
                @click="makePlan"
              >
                {{ tr('plan') }}
              </button>
            </div>
          </div>
          <p>{{ tr('planHint') }}</p>
          <p v-if="include.length">{{ tr('attach') }} · {{ include.length }} / 3</p>
          <section v-if="plan" class="card">
            <h3>{{ tr('review') }}</h3>
            <p v-for="a in plan.assets" :key="a.name">{{ a.name }} · {{ a.description }}</p>
            <div v-for="(ep, i) in plan.episodes" :key="i">
              <input v-model="ep.title" :aria-label="tr('scriptTitle')" maxlength="150" />
              <div v-for="(s, j) in ep.shots" :key="j" class="row">
                <small>{{ j + 1 }}</small><label
                  >{{ t('videoStudio.seconds')
                  }}<input type="number" min="4" max="15" v-model.number="s.seconds" /></label
                ><input v-model="s.prompt" :aria-label="tr('visual')" /><input
                  v-model="s.speech"
                  maxlength="2000"
                  :aria-label="tr('speech')"
                /><small>{{ s.assets.join(' · ') }}</small>
              </div>
            </div>
            <div class="row">
              <button class="primary" @click="accept">{{ tr('apply') }}</button><button
                @click="e.proposal = undefined"
              >
                {{ tr('discard') }}
              </button>
            </div>
          </section>
        </div>
        <div v-else-if="tab === 'assets'" class="panel">
          <div class="row">
            <button v-for="k in roles" :key="k" @click="addAsset(k)">＋ {{ tr(k) }}</button>
          </div>
          <div class="row">
            <button @click="loadLibrary">{{ t('videoStudio.assets') }}</button><button
              v-if="library.length"
              @click="library = []"
            >
              {{ tr('clear') }}
            </button>
          </div>
          <div v-if="library.length" class="strip">
            <button
              v-for="(item, i) in library.filter((a) => a.kind === 'image')"
              :key="i"
              @click="importAsset(item.name, item.blob)"
            >
              <VideoMedia :blob="item.blob" kind="image" /><small>{{ item.name.slice(0, 12) }}</small>
            </button>
          </div>
          <p>{{ tr('assetsHint') }}</p>
          <div class="row">
            <button v-if="missingDesigns.length" :disabled="!image" @click="makeImage(missingDesigns)">
              {{ tr('batchAssets') }} · {{ missingDesigns.length }}
            </button>
            <button @click="tab = 'shots'">{{ tr('goShots') }} →</button>
          </div>
          <section v-for="a in p.assets" :key="a.id" class="card">
            <div class="row">
              <select v-model="a.kind" :disabled="used(a)" :aria-label="tr('assets')">
                <option v-for="k in roles" :key="k" :value="k">{{ tr(k) }}</option></select
              ><input v-model="a.name" :disabled="used(a)" :aria-label="tr('name')" maxlength="100" /><button
                class="danger"
                @click="removeAsset(a)"
              >
                {{ tr('remove') }}
              </button>
            </div>
            <div v-for="(v, i) in a.versions" :key="v.id" class="asset">
              <VideoMedia v-if="v.image" :blob="v.image" kind="image" :alt="a.name" /><strong v-else
                >V{{ i + 1 }}</strong
              >
              <div>
                <textarea
                  v-model="v.description"
                  :placeholder="tr('description')"
                  :aria-label="tr('description')"
                  :disabled="used(a) && p.episodes.some((ep) => ep.shots.some((s) => s.refs.includes(v.id)))"
                />
                <div class="row">
                  <small>V{{ i + 1 }}</small
                  ><button @click="addVersion(a, v)">{{ tr('newVersion') }}</button>
                  <template v-if="!v.image"
                    ><FileButton :accept="IMAGE_IMPORT_ACCEPT" @pick="(file) => picture(v, 'image', file)">{{
                      tr('image')
                    }}</FileButton
                    ><button :disabled="!image || !v.description.trim()" @click="makeImage([v])">
                      {{ tr('createImage') }}
                    </button></template
                  >
                  <label v-else class="check"
                    ><input v-model="include" type="checkbox" :value="v.id" />{{ tr('attach') }}</label
                  >
                </div>
              </div>
            </div>
          </section>
        </div>
        <div v-else-if="tab === 'shots' || tab === 'edit'" class="panel">
          <div class="row between">
            <strong>{{ tr('shotCount', { n: e.shots.length }) }}</strong>
            <div class="row">
              <button @click="addShot">＋ {{ tr('addShot') }}</button>
              <button
                v-if="tab === 'shots' && missingFrames.length"
                :disabled="!image"
                @click="makeImage(missingFrames)"
              >
                {{ tr('batchFrames') }} · {{ missingFrames.length }}
              </button>
              <button
                v-if="tab === 'edit' && missingVoices.length"
                :disabled="!p.voiceGroup"
                @click="makeSpeech(missingVoices)"
              >
                {{ tr('batchVoice') }} · {{ missingVoices.length }}
              </button>
              <button
                v-if="tab === 'shots'"
                class="primary"
                :disabled="!pending.length || !video"
                @click="batch(pending)"
              >
                {{ tr('batch') }} · {{ pending.length }}
              </button>
              <button
                v-if="tab === 'shots' && allPending.length > pending.length"
                :disabled="!video"
                @click="batch(allPending)"
              >
                {{ tr('allBatch') }} · {{ allPending.length }}
              </button>
            </div>
          </div>
          <div v-if="e.shots.length && tab === 'shots'" class="row">
            <small>{{
              tr('progress', { clips: e.shots.filter((s) => s.clip).length, total: e.shots.length })
            }}</small>
            <button v-if="missingDesigns.length" @click="tab = 'assets'">
              {{ tr('needAssets', { n: missingDesigns.length }) }} →
            </button>
            <button v-if="e.shots.some(unresolved)" @click="tab = 'jobs'">{{ tr('pending') }} →</button>
            <button v-if="e.shots.every((s) => s.clip)" @click="tab = 'edit'">{{ tr('edit') }} →</button>
          </div>
          <p v-if="!e.shots.length">{{ tr('addHint') }}</p>
          <div class="strip">
            <button
              v-for="(s, i) in e.shots"
              :key="s.id"
              :aria-pressed="selected === i"
              @click="selected = i"
            >
              <VideoMedia v-if="activeClip(s)" :blob="activeClip(s)!.blob" kind="video" /><VideoMedia
                v-else-if="s.frame"
                :blob="s.frame"
                kind="image"
              />
              <span v-else>{{ s.prompt || tr('shot') }}</span><small
                >{{ String(i + 1).padStart(2, '0') }} ·
                {{ s.clip ? (s.end - s.start).toFixed(1) : s.seconds }}s</small
              >
            </button>
          </div>
          <section v-if="current" :key="current.id" class="card">
            <div class="row between">
              <h3>{{ tr('shot') }} {{ selected + 1 }}</h3>
              <div class="row">
                <button :disabled="!selected" @click="move(selected, -1)">← {{ tr('previous') }}</button
                ><button :disabled="selected === e.shots.length - 1" @click="move(selected, 1)">
                  {{ tr('next') }} →</button
                ><button class="danger" @click="removeShot(selected)">{{ tr('remove') }}</button>
              </div>
            </div>
            <template v-if="tab === 'shots'">
              <label>{{ tr('visual') }}<textarea v-model="current.prompt" maxlength="32000" /></label>
              <div class="row">
                <label
                  >{{ t('videoStudio.mode')
                  }}<select v-model="current.mode" :disabled="!!p.mode">
                    <option value="frames">{{ t('videoStudio.frames') }}</option>
                    <option value="reference">{{ t('videoStudio.reference') }}</option>
                  </select></label
                ><label
                  >{{ t('videoStudio.seconds')
                  }}<input v-model.number="current.seconds" type="number" min="4" max="15"
                /></label>
              </div>
              <div class="row">
                <template v-for="a in p.assets" :key="a.id"
                  ><label v-for="(v, i) in a.versions" :key="v.id" class="check"
                    ><input v-model="current.refs" type="checkbox" :value="v.id" />{{ a.name }} · V{{
                      i + 1
                    }}</label
                  ></template
                >
              </div>
              <small v-if="currentLimits">{{
                tr('videoLimits', {
                  seconds: currentLimits.maxSeconds,
                  images: currentLimits.limit,
                  tiers: currentLimits.resolutions.join(' / ')
                })
              }}</small>
              <p>{{ tr(current.mode === 'frames' ? 'frameHelp' : 'refHelp') }}</p>
              <div v-if="current.mode === 'frames'" class="row">
                <template v-for="field in ['frame', 'tail'] as const" :key="field"
                  ><template v-if="current[field]"
                    ><VideoMedia :blob="current[field]!" kind="image" class="thumb" /><button
                      @click="setFrame(current, field)"
                    >
                      {{ tr('clear') }} · {{ tr(field) }}
                    </button></template
                  >
                  <FileButton
                    v-else
                    :accept="IMAGE_IMPORT_ACCEPT"
                    @pick="(file) => picture(current, field, file)"
                    >{{ tr(field) }}</FileButton
                  ></template
                >
                <button :disabled="!image || !current.prompt.trim()" @click="makeImage([current])">
                  {{ tr('storyboard') }}
                </button>
              </div>
              <div v-if="current.refs.length" class="row">
                <template v-for="v in references(p, current)" :key="v.id"
                  ><VideoMedia v-if="v.image" :alt="v.name" :blob="v.image" kind="image" class="thumb"
                /></template>
              </div>
              <details>
                <summary>{{ tr('finalPrompt') }}</summary>
                <p>{{ describeShot(p, current) }}</p>
                <small>{{
                  tr('imageCount', {
                    n:
                      current.mode === 'frames'
                        ? Number(!!current.frame) + Number(!!current.tail)
                        : references(p, current).filter((v) => v.image).length
                  })
                }}</small>
              </details>
              <div v-if="current.mode === 'frames' && outdated(current)" class="row">
                <span>{{ tr('outdated') }}</span>
                <button @click="current.frameBasis = frameBasis(current)">{{ tr('keepFrame') }}</button>
              </div>
              <p v-else-if="issue" role="status">{{ issue }}</p>
              <p v-if="!current.clip && current.clips.length">{{ tr('historyOnly') }}</p>
              <p v-if="unresolved(current)">{{ tr('noRepeat') }}</p>
              <div class="row">
                <button
                  class="primary"
                  :disabled="!video || !current.prompt.trim()"
                  @click="batch([current])"
                >
                  {{ t(current.clip ? 'videoStudio.regenerate' : 'videoStudio.generate') }}
                </button>
              </div>
            </template>
            <div v-if="library.length" class="strip">
              <button
                v-for="(item, i) in library.filter((a) => a.kind === 'video')"
                :key="i"
                @click="importClip(current, item.blob)"
              >
                <VideoMedia :blob="item.blob" kind="video" /><small>{{ item.name.slice(0, 12) }}</small>
              </button>
            </div>
            <div class="row">
              <button @click="library.length ? (library = []) : loadLibrary()">
                {{ t('videoStudio.assets') }}</button><FileButton
                accept="video/mp4,video/webm"
                @pick="(file) => importClip(current, file)"
                >{{ tr('importClip') }}</FileButton
              >
              <select
                v-if="current.clips.length"
                v-model="current.clip"
                :aria-label="tr('take')"
                @change="setClip(current)"
              >
                <option v-if="!current.clip" value="" disabled>{{ tr('take') }}</option>
                <option v-for="(clip, i) in current.clips" :key="clip.id" :value="clip.id">
                  {{ tr('version') }} {{ i + 1 }} · {{ clip.seconds }}s
                </option>
              </select>
              <button
                v-if="activeClip(current)"
                @click="
                  download(
                    activeClip(current)!.blob,
                    `shot-${selected + 1}.${activeClip(current)!.blob.type.split('/')[1]}`
                  )
                "
              >
                {{ t('videoStudio.download') }}
              </button>
            </div>
            <VideoMedia
              v-if="activeClip(current)"
              class="monitor"
              kind="video"
              controls
              :blob="activeClip(current)!.blob"
            />
            <template v-if="tab === 'edit'">
              <div class="pair">
                <label
                  >{{ tr('start')
                  }}<input v-model.number="current.start" type="number" min="0" step="0.01" /></label
                ><label
                  >{{ tr('end') }}<input v-model.number="current.end" type="number" min="0" step="0.01"
                /></label>
              </div>
              <div class="pair">
                <label
                  >{{ tr('volume') }} · {{ Math.round(current.volume * 100) }}%<input
                    v-model.number="current.volume"
                    type="range"
                    min="0"
                    max="1"
                    step="0.01" /></label
                ><label
                  >{{ tr('dub') }} · {{ Math.round(current.dub * 100) }}%<input
                    v-model.number="current.dub"
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                /></label>
              </div>
              <label>{{ tr('subtitle') }}<input v-model="current.subtitle" maxlength="500" /></label>
              <button @click="current.subtitle = current.speech">{{ tr('copy') }}</button>
            </template>
            <label>{{ tr('speech') }}<textarea v-model="current.speech" maxlength="2000" /></label>
            <div class="row">
              <FileButton accept="audio/*" @pick="(file) => importAudio(current, file)">{{
                tr('importVoice')
              }}</FileButton><button
                :disabled="!p.voiceGroup || !current.speech.trim()"
                @click="makeSpeech([current])"
              >
                {{ tr('voice') }}
              </button>
              <template v-if="current.audio"
                ><AudioPlayer :blob="current.audio" /><button @click="current.audio = undefined">
                  {{ tr('clear') }}
                </button></template
              >
            </div>
          </section>
          <template v-if="tab === 'edit' && e.shots.length">
            <div v-if="e.shots.every((s) => s.mode === 'frames')" class="row">
              <button @click="printSheet">{{ tr('print') }}</button>
              <button @click="output('boards')">{{ tr('boards') }}</button>
              <button @click="output('animatic')">{{ tr('animatic') }}</button>
              <small>{{ tr('boardHint') }}</small>
            </div>
            <p>{{ tr('exportHint') }}</p>
            <div class="row">
              <button
                v-for="mode in ['preview', 'export', 'draft'] as const"
                :key="mode"
                :class="{ primary: mode === 'export' }"
                @click="output(mode)"
              >
                {{ tr(mode) }}
              </button>
            </div>
            <VideoMedia v-if="movie" class="monitor" :blob="movie" kind="video" controls />
          </template>
        </div>
        <div v-else class="panel">
          <p>{{ tr('costHint') }}</p>
          <div class="row">
            <button @click="checkUsage()">{{ tr('refresh') }}</button><button
              v-if="nextPage"
              @click="checkUsage(nextPage)"
            >
              {{ tr('moreUsage') }}</button
            ><RouterLink to="/usage">{{ tr('usage') }} ↗</RouterLink
            ><small>{{ tr('cost', { n: matched.length }) }}</small>
          </div>
          <div v-if="matched.length" class="row">
            <strong
              v-for="(item, i) in ['balance', 'subscription']"
              v-show="matched.some((row) => row.billing_type === i)"
              :key="item"
              >{{ tr(item) }} · {{ subtotal(i) }}</strong
            >
          </div>
          <div v-for="(call, i) in p.calls" :key="i" class="row between">
            <strong
              >{{
                tr(call.protocol === 'plan' ? 'plan' : call.protocol === 'frame' ? 'imageModel' : 'voice')
              }}
              · {{ call.model }}</strong
            ><small
              >{{ new Date(call.created).toLocaleString() }} ·
              {{
                matched.find((r) => r.group_id === call.group && r.request_id === call.receipt)
                  ?.actual_cost ?? '—'
              }}</small
            >
          </div>
          <p v-if="!p.jobs.length">{{ tr('noJobs') }}</p>
          <section v-for="j in p.jobs" :key="j.id" class="card">
            <div class="row between">
              <strong>{{ j.model }} · {{ j.resolution }}p · {{ j.seconds }}s</strong
              ><small>{{ new Date(j.created).toLocaleString() }}</small>
            </div>
            <p>{{ j.prompt }}</p>
            <div class="row">
              <small>{{ j.task }}</small>{{ tr(j.state)
              }}<small v-if="j.task">{{
                matched.find((r) => r.group_id === j.group && r.request_id === 'grok-video:' + j.task)
                  ?.actual_cost ?? '—'
              }}</small>
              <span v-if="j.state === 'pending' && j.progress != null">{{ j.progress }}%</span>
              <button v-if="shotFor(j)" @click="openJob(j)">{{ tr('goShot') }}</button>
              <button v-if="j.task && j.state === 'pending' && shotFor(j)" @click="recover(j)">
                {{ tr('resume') }}</button><small v-if="!shotFor(j)">{{ tr('orphan') }}</small>
            </div>
          </section>
        </div>
      </main>
    </fieldset>
    <Teleport v-if="printing && ready && p" to="body">
      <section ref="sheet" class="production-print">
        <h1>{{ p.title }} / {{ e.title }}</h1>
        <article v-for="(s, i) in e.shots" :key="s.id">
          <VideoMedia v-if="s.frame" kind="image" :blob="s.frame" />
          <div>
            <strong>{{ tr('shot') }} {{ i + 1 }} · {{ s.seconds }}s</strong>
            <p>{{ s.prompt }}</p>
            <p v-if="s.speech">{{ tr('speech') }}: {{ s.speech }}</p>
            <p v-if="s.refs.length">
              {{
                references(p, s)
                  .map((v) => v.name)
                  .join(' · ')
              }}
            </p>
          </div>
        </article>
      </section>
    </Teleport>
  </section>
</template>
<style>
.production-print {
  display: none;
}
@media print {
  body:has(> .production-print) > :not(.production-print) {
    display: none !important;
  }
  body:has(> .production-print) {
    overflow: visible !important;
    height: auto !important;
  }
  .production-print {
    display: block;
    background: white;
    color: black;
    padding: 10mm;
    font-size: 11pt;
    overflow-wrap: anywhere;
  }
  .production-print article {
    display: grid;
    grid-template-columns: 35% 1fr;
    gap: 5mm;
    border-top: 1px solid #bbb;
    padding: 5mm 0;
    break-inside: avoid;
  }
  .production-print img {
    width: 100%;
    max-height: 72mm;
    object-fit: contain;
  }
  .production-print h1 {
    font-size: 16pt;
    margin-bottom: 6mm;
  }
  .production-print p {
    white-space: pre-wrap;
    margin: 2mm 0;
  }
}
</style>
<style scoped>
.production {
  --line: #dce2e9;
  --surface: #fff;
  --soft: #f6f8fa;
  --ink: #192331;
  --muted: #576473;
  --accent: #09695e;
  --tint: #e2f4ef;
  color: var(--ink);
  font-size: 14px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
:global(.dark .production) {
  --line: #344050;
  --surface: #141b25;
  --soft: #10161e;
  --ink: #e7edf5;
  --muted: #a6b5c5;
  --tint: #153c39;
  --accent: #69ddd0;
}
.layout {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 16px;
  overflow: hidden;
  background: var(--surface);
  min-height: calc(100dvh - 190px);
}
aside,
main,
.panel,
.card {
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 16px;
}
aside {
  padding: 18px;
  background: var(--soft);
  border-right: 1px solid var(--line);
  gap: 10px;
}
main {
  padding: 24px clamp(16px, 3vw, 48px) 36px;
}
.panel {
  width: 100%;
  max-width: 1080px;
  margin: 6px auto 0;
}
header {
  min-height: 40px;
}
h2 {
  font-size: clamp(18px, 2vw, 24px);
  font-weight: 650;
  letter-spacing: -0.02em;
}
h2 span {
  color: var(--muted);
  font-weight: 400;
  margin: 0 6px;
}
strong,
summary,
h3 {
  font-weight: 600;
}
summary {
  cursor: pointer;
}
hr {
  border-color: var(--line);
  margin: 6px 0;
}
small,
p {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}
.row,
.check,
nav,
.strip {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}
.between {
  justify-content: space-between;
}
.pair,
.asset {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.asset {
  grid-template-columns: minmax(76px, 16%) minmax(0, 1fr);
  align-items: center;
}
.asset img,
.thumb {
  width: 100%;
  max-height: 130px;
  border-radius: 8px;
  object-fit: contain;
  background: var(--soft);
}
.thumb {
  width: 80px;
}
.monitor {
  width: 100%;
  max-height: 330px;
  background: #101419;
  border-radius: 10px;
}
label {
  font-size: 13px;
  font-weight: 500;
  min-width: 0;
  display: grid;
  gap: 6px;
}
.row > label:not(.check),
.row > input {
  flex: 1 1 140px;
}
details label,
details .pair {
  margin-top: 10px;
}
.production :is(input:not([type='checkbox'], [type='range'], [type='file']), textarea, select),
.production :deep(button) {
  font: inherit;
  min-width: 0;
  max-width: 100%;
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--line);
  border-radius: 8px;
  min-height: 36px;
  padding: 7px 10px;
}
.production :is(input:not([type='checkbox']), textarea, select) {
  width: 100%;
}
.production input {
  accent-color: var(--accent);
}
.production textarea {
  resize: vertical;
  min-height: 88px;
  line-height: 1.8;
}
.production .source {
  min-height: clamp(240px, 36vh, 510px);
  font-size: 15px;
  padding: 18px;
  background: var(--soft);
}
.production :deep(button) {
  font-size: 13px;
  font-weight: 500;
  transition:
    background 0.15s,
    border-color 0.15s;
}
.production :deep(button:hover:not(:disabled)),
.production button[aria-pressed='true'] {
  border-color: var(--accent);
  background: var(--tint);
  color: var(--accent);
}
.production button.primary {
  background: var(--accent);
  color: var(--surface);
  border-color: var(--accent);
}
.production button.danger {
  color: #c55246;
}
.production :deep(button:disabled) {
  opacity: 0.5;
  cursor: not-allowed;
}
.production :deep(:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.production aside :deep(button) {
  padding: 5px 8px;
  min-height: 32px;
  font-size: 12px;
}
.episodes {
  max-height: 200px;
  overflow: auto;
  display: grid;
  gap: 5px;
}
.episodes button {
  display: flex;
  justify-content: space-between;
  align-items: center;
  text-align: left;
  gap: 6px;
}
.production nav {
  border-bottom: 1px solid var(--line);
  gap: 16px;
}
.production nav button {
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  padding: 10px 3px;
  color: var(--muted);
  background: none;
}
.production nav button[aria-pressed='true'] {
  border-color: var(--accent);
  color: var(--accent);
  font-weight: 650;
  background: none;
}
.card {
  padding: 18px;
  border: 1px solid var(--line);
  border-radius: 12px;
  gap: 12px;
}
.production .row > select {
  width: auto;
}
.production .row > select:only-child {
  width: 100%;
}
.strip {
  overflow-x: auto;
  flex-wrap: nowrap;
  padding: 3px;
}
.production .strip button {
  flex: 0 0 124px;
  padding: 5px;
  text-align: left;
}
.strip :is(img, video, span) {
  display: block;
  width: 100%;
  height: 64px;
  background: var(--soft);
  border-radius: 5px;
  object-fit: cover;
  overflow: hidden;
}
.strip span {
  padding: 7px;
}
.warning,
.working {
  position: sticky;
  top: 8px;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 10px;
  justify-content: space-between;
  margin-bottom: 10px;
  padding: 10px 16px;
  border-radius: 10px;
  color: #8a400a;
  background: #fff0d6;
}
.working {
  color: var(--accent);
  background: var(--tint);
}
@media (max-width: 850px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
  }
  aside {
    border-right: none;
    border-bottom: 1px solid var(--line);
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  aside > * {
    grid-column: span 2;
  }
  aside > select,
  aside > input,
  aside > details > label {
    grid-column: span 1;
  }
  details[open] {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 8px;
  }
  details summary {
    grid-column: span 2;
  }
  main {
    padding: 16px 12px;
  }
  .production nav {
    gap: 10px;
  }
  .card {
    padding: 12px;
  }
  .row > select {
    width: 100%;
  }
  .production .row > button {
    min-height: 40px;
  }
  .production details[open] {
    display: flex;
    flex-direction: column;
  }
  .production .row > select {
    width: 100%;
  }
}
</style>
