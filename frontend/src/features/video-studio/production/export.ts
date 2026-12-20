import { timeline, uid, outdated, type Episode } from './project'
import { readVideoMetadata } from '../media'
import { zipFiles } from './zip'

export function download(blob: Blob, name: string) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(blob)
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
function mediaReady(el: HTMLMediaElement, event: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(failed, 15000)
    function clean() {
      clearTimeout(timer)
      el.removeEventListener(event, ok)
      el.removeEventListener('error', failed)
      signal.removeEventListener('abort', failed)
    }
    function failed() {
      clean()
      reject(Error('media'))
    }
    function ok() {
      clean()
      resolve()
    }
    el.addEventListener(event, ok)
    el.addEventListener('error', failed)
    signal.addEventListener('abort', failed)
    if (signal.aborted) failed()
  })
}
function paint(ctx: CanvasRenderingContext2D, v: HTMLVideoElement | ImageBitmap, subtitle: string) {
  const { width: w, height: h } = ctx.canvas
  const width = 'videoWidth' in v ? v.videoWidth : v.width
  const height = 'videoHeight' in v ? v.videoHeight : v.height
  const scale = Math.min(w / width, h / height),
    dw = width * scale,
    dh = height * scale
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(v, (w - dw) / 2, (h - dh) / 2, dw, dh)
  if (!subtitle) return
  ctx.textAlign = 'center'
  ctx.font = 'bold 34px sans-serif'
  ctx.lineWidth = 5
  ctx.strokeStyle = '#111'
  ctx.fillStyle = '#fff'
  const lines: string[] = ['']
  for (const char of subtitle) {
    if (char === '\n' || ctx.measureText(lines[lines.length - 1] + char).width > w * 0.9) lines.push('')
    if (char !== '\n') lines[lines.length - 1] += char
  }
  lines.forEach((text, i) => {
    const y = h * 0.91 - (lines.length - 1 - i) * 44
    ctx.strokeText(text, w / 2, y)
    ctx.fillText(text, w / 2, y)
  })
}
export function boards(e: Episode) {
  if (!e.shots.length) throw Error('empty')
  return e.shots.map((s, i) => {
    if (
      !s.frame ||
      outdated(s) ||
      s.mode !== 'frames' ||
      !Number.isInteger(s.seconds) ||
      s.seconds < 4 ||
      s.seconds > 15
    )
      throw Error(`board:${i + 1}`)
    return { ...s, blob: s.frame, start: 0, end: s.seconds, duration: s.seconds }
  })
}
export function boardArchive(e: Episode, signal: AbortSignal) {
  return zipFiles(
    boards(e).map(({ blob }, i) => ({
      name: `shot-${String(i + 1).padStart(3, '0')}.${blob.type.split('/')[1]}`,
      blob
    })),
    signal
  )
}

// Render only in a visible tab. Pausing while loading each next source avoids recording gaps.
export async function renderMP4(
  e: Episode,
  portrait: boolean,
  signal: AbortSignal,
  progress: (n: number) => void,
  storyboard = false
) {
  const items = storyboard ? boards(e) : timeline(e)
  const mime = [
    'video/mp4;codecs=avc1.42001f,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4'
  ].find((m) => window.MediaRecorder?.isTypeSupported(m))
  if (!mime || document.hidden) throw Error('encoder')
  const canvas = document.createElement('canvas')
  canvas.width = portrait ? 720 : 1280
  canvas.height = portrait ? 1280 : 720
  const ctx = canvas.getContext('2d')!,
    audio = new AudioContext(),
    mix = audio.createMediaStreamDestination()
  const stream = canvas.captureStream(30)
  stream.addTrack(mix.stream.getAudioTracks()[0])
  const parts: Blob[] = []
  let recorder: MediaRecorder | undefined,
    failed = false,
    total = 0
  try {
    await audio.resume()
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5000000 })
    recorder.ondataavailable = (ev) => {
      total += ev.data.size
      if (total > 512 * 1024 * 1024) failed = true
      else parts.push(ev.data)
    }
    recorder.onerror = () => {
      failed = true
    }
    for (const [index, s] of items.entries()) {
      signal.throwIfAborted()
      const v = document.createElement('video')
      v.playsInline = true
      const url = URL.createObjectURL(s.blob),
        source = audio.createMediaElementSource(v),
        vol = audio.createGain()
      source.connect(vol).connect(mix)
      vol.gain.value = s.volume
      let voice: AudioBufferSourceNode | undefined
      let still: ImageBitmap | undefined
      try {
        if (storyboard) {
          still = await createImageBitmap(s.blob)
        } else {
          const ready = mediaReady(v, 'loadeddata', signal)
          v.src = url
          await ready
          if (v.duration + 0.002 < s.end) throw Error(`clip:${index + 1}`)
          if (s.start) {
            const seek = mediaReady(v, 'seeked', signal)
            v.currentTime = s.start
            await seek
          }
        }
        if (s.audio) {
          voice = audio.createBufferSource()
          voice.buffer = await audio.decodeAudioData(await s.audio.arrayBuffer())
          const gain = audio.createGain()
          gain.gain.value = s.dub
          voice.connect(gain).connect(mix)
        }
        signal.throwIfAborted()
        paint(ctx, still ?? v, s.subtitle)
        if (index === 0) recorder.start(1000)
        else recorder.resume()
        if (!still) await v.play()
        voice?.start()
        const since = performance.now()
        while (true) {
          signal.throwIfAborted()
          if (document.hidden || failed || v.error || performance.now() - since > s.duration * 1000 + 5000)
            throw Error('encoder')
          paint(ctx, still ?? v, s.subtitle)
          if (still ? performance.now() - since >= s.duration * 1000 : v.ended || v.currentTime >= s.end)
            break
          await new Promise((r) => setTimeout(r, 16))
        }
        if (index < items.length - 1) recorder.pause()
        progress(index + 1)
      } finally {
        still?.close()
        v.pause()
        v.removeAttribute('src')
        v.load()
        URL.revokeObjectURL(url)
        source.disconnect()
        vol.disconnect()
        if (voice) {
          voice.disconnect()
          try {
            voice.stop()
          } catch {
            /* decode failed before start */
          }
        }
      }
    }
    const stop = new Promise<void>((resolve) => {
      recorder!.onstop = () => resolve()
    })
    recorder.stop()
    await stop
    if (failed || !parts.length) throw Error('encoder')
    const blob = new Blob(parts, { type: 'video/mp4' })
    const meta = await readVideoMetadata(blob, signal)
    if (
      Math.abs(meta.videoDurationMs / 1000 - items.reduce((n, x) => n + x.duration, 0)) >
      Math.max(0.5, items.length * 0.12)
    )
      throw Error('encoder')
    return blob
  } finally {
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    stream.getTracks().forEach((t) => t.stop())
    await audio.close()
  }
}

// Editable Jianying desktop draft. Relative paths refer to the unzipped project's own resources.
export async function draft(e: Episode, portrait: boolean, signal: AbortSignal) {
  const items = timeline(e),
    id = uid(),
    root = `Studio-${id.slice(0, 8)}`
  const files: { name: string; blob: Blob }[] = []
  const tracks = ['video', 'audio', 'text'].map((type) => ({
    type,
    id: uid(),
    flag: 0,
    attribute: 0,
    segments: [] as object[]
  }))
  const videos: object[] = [],
    audios: object[] = [],
    texts: object[] = [],
    speeds: object[] = []
  const us = (seconds: number) => Math.round(seconds * 1e6)
  let duration = 0
  const frame = { width: portrait ? 720 : 1280, height: portrait ? 1280 : 720, ratio: 'original' }
  for (const [i, s] of items.entries()) {
    signal.throwIfAborted()
    const meta = await readVideoMetadata(s.blob, signal)
    if (meta.videoDurationMs + 1 < s.end * 1000) throw Error(`clip:${i + 1}`)
    duration = us(s.offset + s.duration)
    const segment = (index: number, material: string, volume: number, d = s.duration) => {
      const speed = uid()
      speeds.push({ id: speed, type: 'speed', mode: 0, speed: 1, curve_speed: null })
      const clip = {
        alpha: 1,
        flip: { horizontal: false, vertical: false },
        rotation: 0,
        scale: { x: 1, y: 1 },
        transform: { x: 0, y: index === 2 ? -0.8 : 0 }
      }
      tracks[index].segments.push({
        id: uid(),
        material_id: material,
        target_timerange: { start: us(s.offset), duration: us(d) },
        source_timerange: index === 2 ? null : { start: index === 0 ? us(s.start) : 0, duration: us(d) },
        clip: index === 1 ? null : clip,
        extra_material_refs: [speed],
        render_index: index === 2 ? 15000 : 0,
        visible: true,
        volume,
        speed: 1,
        reverse: false,
        track_attribute: 0,
        track_render_index: index
      })
    }
    const videoID = uid(),
      name = `Resources/v${i + 1}.${s.blob.type === 'video/mp4' ? 'mp4' : 'webm'}`
    files.push({ name, blob: s.blob })
    videos.push({
      id: videoID,
      type: 'video',
      path: name,
      material_name: name.split('/')[1],
      width: meta.width,
      height: meta.height,
      duration: meta.videoDurationMs * 1000,
      has_audio: true,
      crop: {
        upper_left_x: 0,
        upper_left_y: 0,
        upper_right_x: 1,
        upper_right_y: 0,
        lower_left_x: 0,
        lower_left_y: 1,
        lower_right_x: 1,
        lower_right_y: 1
      }
    })
    segment(0, videoID, s.volume)
    if (s.audio) {
      const audioID = uid(),
        ext = s.audio.type.split('/')[1].replace('mpeg', 'mp3').replace('x-wav', 'wav').replace('mp4', 'm4a'),
        path = `Resources/a${i + 1}.${ext}`
      const decoder = new AudioContext()
      let seconds: number
      try {
        seconds = (await decoder.decodeAudioData(await s.audio.arrayBuffer())).duration
      } finally {
        await decoder.close()
      }
      files.push({ name: path, blob: s.audio })
      audios.push({
        id: audioID,
        type: 'extract_music',
        path,
        name: path.split('/')[1],
        duration: us(seconds),
        local_material_id: uid()
      })
      segment(1, audioID, s.dub, Math.min(seconds, s.duration))
    }
    if (s.subtitle) {
      const textID = uid(),
        content = JSON.stringify({
          text: s.subtitle,
          styles: [
            {
              range: [0, s.subtitle.length],
              size: 8,
              fill: { content: { solid: { color: [1, 1, 1], alpha: 1 } } }
            }
          ]
        })
      texts.push({ id: textID, type: 'text', content, alignment: 1, font_size: 8, text_color: '#ffffff' })
      segment(2, textID, 1)
    }
  }
  const content = {
    id,
    name: e.title,
    version: 360000,
    new_version: '110.0.0',
    fps: 30,
    canvas_config: frame,
    duration,
    config: {},
    keyframes: {},
    tracks: tracks.filter((t) => t.segments.length),
    materials: {
      videos,
      audios,
      texts,
      speeds,
      canvases: [],
      transitions: [],
      sound_channel_mappings: [],
      beats: [],
      material_animations: [],
      effects: []
    }
  }
  const meta = {
    draft_id: id,
    draft_name: e.title,
    draft_fold_path: '',
    draft_root_path: '',
    tm_duration: duration,
    draft_materials: [0, 1, 2, 3, 6, 7, 8].map((type) => ({ type, value: [] }))
  }
  for (const [name, value] of [
    ['draft_content.json', content],
    ['draft_meta_info.json', meta]
  ] as const)
    files.push({ name, blob: new Blob([JSON.stringify(value)]) })
  return zipFiles(
    files.map((f) => ({ ...f, name: `${root}/${f.name}` })),
    signal
  )
}
