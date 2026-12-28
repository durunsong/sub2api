// Import formats are wider than the persisted/upstream contract: only rasterized PNG/JPEG leave here.
export const IMAGE_IMPORT_ACCEPT = 'image/*,.heic,.heif,.avif,.jpg,.jpeg,.png,.webp,.tif,.tiff,.bmp,.gif,.ico'
const MAX_INPUT_BYTES = 32 * 1024 * 1024
const MAX_OUTPUT_BYTES = 10 * 1024 * 1024
const MAX_EDGE = 4096
const MAX_PIXELS = 64 * 1024 * 1024
let pending: Promise<unknown> = Promise.resolve()

function fail(code: string): never { throw new Error(`imageStudio.errors.${code}`) }

export function isImageImportFile(file: File): boolean {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif|tiff?|ico)$/i.test(file.name)
}

function readBytes(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(new Error('imageStudio.errors.readImage'))
    reader.readAsArrayBuffer(blob)
  })
}

function imageType(bytes: Uint8Array): string {
  const text = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end))
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value)) return 'image/png'
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg'
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp'
  if (text(0, 6) === 'GIF87a' || text(0, 6) === 'GIF89a') return 'image/gif'
  if (text(0, 2) === 'BM') return 'image/bmp'
  if (text(0, 4) === 'II*\0' || text(0, 4) === 'MM\0*') return 'image/tiff'
  if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0) return 'image/x-icon'
  if (text(4, 8) === 'ftyp') {
    const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0)
    const brands = [text(8, 12)]
    for (let i = 16; i + 4 <= Math.min(size, bytes.length); i += 4) brands.push(text(i, i + 4))
    if (brands.some(brand => ['avif', 'avis'].includes(brand))) return 'image/avif'
    if (brands.some(brand => ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(brand))) return 'image/heic'
  }
  return fail('importUnsupported')
}

function checkDimensions(width: number, height: number) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
    width > 32768 || height > 32768 || width * height > MAX_PIXELS) fail('importDimensions')
}

// Best effort on a bounded prefix only. Metadata may be missing or late; always recheck the decoded image.
function checkHeader(type: string, header: ArrayBuffer) {
  const v = new DataView(header), n = v.byteLength
  const text = (i: number) => String.fromCharCode(...new Uint8Array(header, i, 4))
  if (type === 'image/png' && n >= 24 && text(12) === 'IHDR') checkDimensions(v.getUint32(16), v.getUint32(20))
  if (type === 'image/gif' && n >= 10) checkDimensions(v.getUint16(6, true), v.getUint16(8, true))
  if (type === 'image/bmp' && n >= 26 && v.getUint32(14, true) >= 40) checkDimensions(v.getUint32(18, true), Math.abs(v.getInt32(22, true)))
  if (type === 'image/webp' && n >= 30) {
    const chunk = text(12)
    if (chunk === 'VP8X') checkDimensions(1 + (v.getUint32(24, true) & 0xffffff), 1 + (v.getUint32(26, true) >>> 8))
    if (chunk === 'VP8 ') checkDimensions(v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff)
    if (chunk === 'VP8L') {
      const bits = v.getUint32(21, true)
      checkDimensions(1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff))
    }
  }
  if (type === 'image/jpeg') {
    for (let i = 2; i + 9 <= n && v.getUint8(i) === 0xff;) {
      const marker = v.getUint8(i + 1), length = v.getUint16(i + 2)
      if (marker === 0xff) { i++; continue }
      if (marker === 0xda || length < 2) break
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        checkDimensions(v.getUint16(i + 7), v.getUint16(i + 5))
        break
      }
      i += 2 + length
    }
  }
  if (type === 'image/heic' || type === 'image/avif') {
    // Walk only the ISO image property path, never search arbitrary compressed data for tags.
    const path = ['meta', 'iprp', 'ipco', 'ispe']
    const visit = (start: number, end: number, depth: number) => {
      for (let i = start; i + 8 <= end;) {
        const size = v.getUint32(i)
        if (size < 8) break
        if (text(i + 4) === path[depth]) {
          const next = Math.min(i + size, end)
          if (depth < 3) visit(i + (depth === 0 ? 12 : 8), next, depth + 1)
          else if (i + 20 <= next) checkDimensions(v.getUint32(i + 12), v.getUint32(i + 16))
        }
        i += size
      }
    }
    visit(0, n, 0)
  }
}

type DecodedImage = { source: CanvasImageSource; png?: Blob; width: number; height: number; orientation?: number; close: () => void }

async function decodeNative(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
  }
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => { image.src = ''; URL.revokeObjectURL(url) } }
  } catch (error) { URL.revokeObjectURL(url); throw error }
}

function validateTIFF(bytes: ArrayBuffer) {
  if (bytes.byteLength < 8) fail('importDecode')
  const view = new DataView(bytes), little = view.getUint16(0) === 0x4949
  const seen = new Set<number>()
  let values = 0
  const sizes = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4]
  const visit = (offset: number, depth: number) => {
    if (offset < 8 || offset + 2 > bytes.byteLength || seen.has(offset) || seen.size >= 64 || depth > 8) fail('importDecode')
    seen.add(offset)
    const count = view.getUint16(offset, little), end = offset + 2 + count * 12
    if (count > 1024 || end + 4 > bytes.byteLength) fail('importDecode')
    for (let entry = offset + 2; entry < end; entry += 12) {
      const tag = view.getUint16(entry, little), type = view.getUint16(entry + 2, little)
      const count = view.getUint32(entry + 4, little)
      values += count
      if (!sizes[type] || values > 1_000_000) fail('importDecode')
      const length = count * sizes[type], start = length <= 4 ? entry + 8 : view.getUint32(entry + 8, little)
      if (start + length > bytes.byteLength) fail('importDecode')
      // Private RAW directories are outside the supported raster TIFF contract.
      if (tag === 50740 || tag === 61440) fail('importUnsupported')
      if ([330, 34665, 34853].includes(tag)) {
        if (type !== 4 && type !== 13) fail('importDecode')
        for (let i = 0; i < count; i++) visit(view.getUint32(start + i * 4, little), depth + 1)
      }
    }
    const next = view.getUint32(end, little)
    if (next) visit(next, depth + 1)
  }
  visit(view.getUint32(4, little), 0)
}

async function decodeTIFF(blob: Blob): Promise<DecodedImage> {
  const tiff = await import('utif2')
  const bytes = await readBytes(blob)
  // UTIF follows directory links without cycle checks; validate them before entering it.
  validateTIFF(bytes)
  const read = tiff.decode as (bytes: ArrayBuffer, options: { parseMN: boolean }) => ReturnType<typeof tiff.decode>
  const frame = read(bytes, { parseMN: false })[0]
  if (!frame) fail('importDecode')
  const tag = (id: string, fallback: number) => Number((frame[id] as number[] | undefined)?.[0] ?? fallback)
  const width = tag('t256', 0), height = tag('t257', 0)
  checkDimensions(width, height)
  // RAW sensor mosaics cannot be treated as displayable RGB images.
  if (![0, 1, 2, 3, 5, 6, 8].includes(tag('t262', -1))) fail('importUnsupported')
  if (![1, 2, 3, 4, 5, 6, 7, 8, 32773, 32809, 32946, 34892].includes(tag('t259', 1))) fail('importUnsupported')
  const channels = tag('t277', 1), bits = (frame.t258 as number[] | undefined) ?? [1]
  if (channels < 1 || channels > 4 || tag('t284', 1) !== 1 || bits.some(value => ![1, 2, 4, 8, 16].includes(value)) ||
    width * height * channels * Math.max(...bits) / 8 > 256 * 1024 * 1024) fail('importUnsupported')
  const tiled = frame.t322 !== undefined
  if (tiled) checkDimensions(tag('t322', 0), tag('t323', 0))
  const offsets = frame[tiled ? 't324' : 't273'] as number[] | undefined
  const lengths = frame[tiled ? 't325' : 't279'] as number[] | undefined
  if (!offsets?.length || !lengths || offsets.length !== lengths.length ||
    offsets.some((offset, index) => offset + lengths[index]! > bytes.byteLength)) fail('importDecode')
  const orientation = tag('t274', 1)
  if (orientation < 1 || orientation > 8) fail('importDecode')
  tiff.decodeImage(bytes, frame)
  const rgba = tiff.toRGBA8(frame)
  if (rgba.length !== width * height * 4) fail('importDecode')
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  try {
    const context = canvas.getContext('2d')
    if (!context) fail('importDecode')
    context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0)
    return { source: canvas, width: orientation >= 5 ? height : width, height: orientation >= 5 ? width : height, orientation, close: () => { canvas.width = canvas.height = 1 } }
  } catch (error) { canvas.width = canvas.height = 1; throw error }
}

async function decode(blob: Blob, type: string): Promise<DecodedImage> {
  // TIFF orientation is handled consistently across browsers by the same decoder.
  if (type === 'image/tiff') return decodeTIFF(blob)
  try { return await decodeNative(blob) } catch {
    if (type !== 'image/heic') fail('importDecode')
    const { heicTo } = await import('heic-to/csp')
    const png = await heicTo({ blob, type: 'image/png' })
    if (!png.size || png.type !== 'image/png') fail('importDecode')
    return { ...await decodeNative(png), png }
  }
}

function encode(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.size && blob.type === type) resolve(blob)
    else reject(new Error('imageStudio.errors.importDecode'))
  }, type, 0.92))
}

async function convert(input: Blob): Promise<Blob> {
  if (!input.size) fail('importDecode')
  if (input.size > MAX_INPUT_BYTES) fail('importTooLarge')
  const header = await readBytes(input.slice(0, 128 * 1024))
  const type = imageType(new Uint8Array(header, 0, Math.min(512, header.byteLength)))
  checkHeader(type, header)
  const blob = input.type === type ? input : input.slice(0, input.size, type)
  let decoded: DecodedImage | undefined
  let canvas: HTMLCanvasElement | undefined
  try {
    decoded = await decode(blob, type)
    checkDimensions(decoded.width, decoded.height)
    const compatible = type === 'image/png' || type === 'image/jpeg' ? blob : decoded.png
    if (compatible && compatible.size <= MAX_OUTPUT_BYTES && Math.max(decoded.width, decoded.height) <= MAX_EDGE) return compatible
    canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) fail('importDecode')
    let scale = Math.min(1, MAX_EDGE / Math.max(decoded.width, decoded.height))
    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = Math.max(1, Math.round(decoded.width * scale))
      canvas.height = Math.max(1, Math.round(decoded.height * scale))
      const w = canvas.width, h = canvas.height
      const transforms: Record<number, [number, number, number, number, number, number]> = {
        2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, h], 4: [1, 0, 0, -1, 0, h],
        5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, w, 0], 7: [0, -1, -1, 0, w, h], 8: [0, -1, 1, 0, 0, h]
      }
      const orientation = decoded.orientation ?? 1
      if (transforms[orientation]) context.transform(...transforms[orientation])
      context.drawImage(decoded.source, 0, 0, orientation >= 5 ? h : w, orientation >= 5 ? w : h)
      const output = await encode(canvas, type === 'image/jpeg' ? 'image/jpeg' : 'image/png')
      if (output.size <= MAX_OUTPUT_BYTES) return output
      scale *= 0.75
    }
    return fail('importTooLarge')
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('imageStudio.errors.')) throw error
    return fail('importDecode')
  } finally {
    decoded?.close()
    if (canvas) canvas.width = canvas.height = 1
  }
}

export function prepareImageImport(input: Blob): Promise<Blob> {
  // Share the queue across references/assets to bound memory during simultaneous paste/drop.
  const result = pending.then(() => convert(input))
  pending = result.catch(() => undefined)
  return result
}
