import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prepareImageImport, isImageImportFile } from './imageImport'

const fallback = vi.hoisted(() => ({ heicTo: vi.fn(), decode: vi.fn(), decodeImage: vi.fn(), toRGBA8: vi.fn() }))
vi.mock('heic-to/csp', () => ({ heicTo: fallback.heicTo }))
vi.mock('utif2', () => fallback)
const pngBytes = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]
const png = () => new Blob([new Uint8Array(pngBytes)], { type: 'image/png' })
const heic = () => new Blob([new Uint8Array([0, 0, 0, 24]), 'ftypheic', new Uint8Array(12)], { type: 'image/heic' })
const tiffHeader = () => new Uint8Array([73, 73, 42, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0])
let bitmap: { width: number; height: number; close: ReturnType<typeof vi.fn> }
let context: { drawImage: ReturnType<typeof vi.fn>; getImageData: ReturnType<typeof vi.fn>; putImageData: ReturnType<typeof vi.fn>; transform: ReturnType<typeof vi.fn> }
let encode: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.clearAllMocks()
  bitmap = { width: 20, height: 10, close: vi.fn() }
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap))
  context = { drawImage: vi.fn(), getImageData: vi.fn().mockReturnValue({ data: new Uint8ClampedArray([0, 0, 0, 255]) }), putImageData: vi.fn(), transform: vi.fn() }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => callback(new Blob(['encoded'], { type })))
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('local image imports', () => {
  it('keeps an already compatible PNG without recompression and releases its decoded bitmap', async () => {
    const source = png()
    expect(await prepareImageImport(source)).toBe(source)
    expect(encode).not.toHaveBeenCalled()
    expect(bitmap.close).toHaveBeenCalledOnce()
  })
  it('recognizes real PNG bytes even when the MIME is empty or incorrect', async () => {
    const result = await prepareImageImport(new Blob([new Uint8Array(pngBytes)], { type: 'application/octet-stream' }))
    expect(result.type).toBe('image/png')
  })
  it('converts HEIC through the local decoder when the browser cannot decode it', async () => {
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error('unsupported'))
    fallback.heicTo.mockResolvedValue(png())
    const result = await prepareImageImport(heic())
    expect(fallback.heicTo).toHaveBeenCalledWith(expect.objectContaining({ type: 'image/png' }))
    expect(result.type).toBe('image/png')
    expect(encode).not.toHaveBeenCalled()
  })
  it('keeps transparency when rasterizing WebP and limits the longest edge', async () => {
    bitmap.width = 8000; bitmap.height = 4000
    context.getImageData.mockReturnValue({ data: new Uint8ClampedArray([0, 0, 0, 0]) })
    const result = await prepareImageImport(new Blob(['RIFF0000WEBP'], { type: 'image/webp' }))
    expect(result.type).toBe('image/png')
    expect(context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 4096, 2048)
  })
  it('shrinks again if the first encoding exceeds the upstream size limit', async () => {
    const tooLarge = new Blob(['large'], { type: 'image/png' })
    Object.defineProperty(tooLarge, 'size', { value: 11 * 1024 * 1024 })
    encode.mockImplementationOnce(callback => callback(tooLarge))
    expect((await prepareImageImport(new Blob(['GIF89a'], { type: 'image/gif' }))).size).toBeLessThanOrEqual(10 * 1024 * 1024)
    expect(encode).toHaveBeenCalledTimes(2)
  })
  it('rejects oversized files before decoding and corrupt or unsupported files without changing their MIME', async () => {
    const huge = png()
    Object.defineProperty(huge, 'size', { value: 33 * 1024 * 1024 })
    await expect(prepareImageImport(huge)).rejects.toThrow('imageStudio.errors.importTooLarge')
    await expect(prepareImageImport(new Blob(['<svg/>'], { type: 'image/png' }))).rejects.toThrow('imageStudio.errors.importUnsupported')
    expect(createImageBitmap).not.toHaveBeenCalled()
  })
  it('exports opaque phone photos as PNG without reading the entire canvas', async () => {
    for (const source of [heic(), new Blob(['RIFF0000WEBP']), new Blob(['GIF89a'])]) {
      expect((await prepareImageImport(source)).type).toBe('image/png')
    }
    expect(context.getImageData).not.toHaveBeenCalled()
  })
  it('checks declared dimensions before allocating a bitmap', async () => {
    const edge = [0, 0, 39, 16] // 10000
    const box = (type: string, ...body: number[]) => [0, 0, 0, body.length + 8, ...Array.from(type, c => c.charCodeAt(0)), ...body]
    for (const file of [
      new Blob([new Uint8Array(pngBytes), 'IHDR', new Uint8Array([...edge, ...edge])]),
      new Blob([new Uint8Array([255, 216, 255, 225, 0, 2, 255, 194, 0, 11, 8, 39, 16, 39, 16, 1, 1, 0, 0])]),
      new Blob(['GIF89a', new Uint8Array([16, 39, 16, 39])]),
      new Blob(['RIFF0000WEBPVP8X', new Uint8Array([10, 0, 0, 0, 0, 0, 0, 0, 15, 39, 0, 15, 39, 0])]),
      new Blob([heic(), new Uint8Array(box('meta', 0, 0, 0, 0, ...box('iprp', ...box('ipco', ...box('ispe', 0, 0, 0, 0, ...edge, ...edge)))))])
    ]) await expect(prepareImageImport(file)).rejects.toThrow('imageStudio.errors.importDimensions')
    expect(createImageBitmap).not.toHaveBeenCalled()
  })
  it('rejects excessive decoded dimensions and releases the bitmap', async () => {
    bitmap.width = 10000; bitmap.height = 10000
    await expect(prepareImageImport(png())).rejects.toThrow('imageStudio.errors.importDimensions')
    expect(bitmap.close).toHaveBeenCalledOnce()
  })
  it('reports decode and encoding failures without persisting a broken image', async () => {
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error('corrupt'))
    await expect(prepareImageImport(png())).rejects.toThrow('imageStudio.errors.importDecode')
    encode.mockImplementationOnce(callback => callback(null))
    await expect(prepareImageImport(new Blob(['GIF89a']))).rejects.toThrow('imageStudio.errors.importDecode')
    expect(bitmap.close).toHaveBeenCalledOnce()
  })
  it('checks TIFF pixel bounds and rejects RAW mosaics before decoding pixels', async () => {
    const file = new Blob([tiffHeader()])
    fallback.decode.mockReturnValueOnce([{ t256: [10000], t257: [10000], t262: [2] }])
    await expect(prepareImageImport(file)).rejects.toThrow('imageStudio.errors.importDimensions')
    fallback.decode.mockReturnValueOnce([{ t256: [24], t257: [16], t262: [32803] }])
    await expect(prepareImageImport(file)).rejects.toThrow('imageStudio.errors.importUnsupported')
    expect(fallback.decodeImage).not.toHaveBeenCalled()
  })
  it('rejects cyclic or out-of-bounds TIFF directories before calling the decoder', async () => {
    const cycle = tiffHeader(); cycle[10] = 8
    const outside = tiffHeader(); outside[4] = 255
    for (const bytes of [cycle, outside]) {
      await expect(prepareImageImport(new Blob([bytes]))).rejects.toThrow('imageStudio.errors.importDecode')
    }
    expect(fallback.decode).not.toHaveBeenCalled()
  })
  it('rejects TIFF SubIFD cycles and oversized value arrays before calling the decoder', async () => {
    const bytes = new Uint8Array(26)
    bytes.set(tiffHeader()); bytes[8] = 1
    const data = new DataView(bytes.buffer)
    data.setUint16(10, 330, true); data.setUint16(12, 4, true)
    data.setUint32(14, 1, true); data.setUint32(18, 8, true)
    await expect(prepareImageImport(new Blob([bytes]))).rejects.toThrow('imageStudio.errors.importDecode')
    data.setUint16(10, 256, true); data.setUint32(14, 0xffffffff, true)
    await expect(prepareImageImport(new Blob([bytes]))).rejects.toThrow('imageStudio.errors.importDecode')
    expect(fallback.decode).not.toHaveBeenCalled()
  })
  it('rejects unknown TIFF compression instead of accepting a black decoded placeholder', async () => {
    fallback.decode.mockReturnValueOnce([{ t256: [24], t257: [16], t262: [2], t259: [65535] }])
    await expect(prepareImageImport(new Blob([tiffHeader()]))).rejects.toThrow('imageStudio.errors.importUnsupported')
    expect(fallback.decodeImage).not.toHaveBeenCalled()
  })
  it('keeps the conversion queue usable after a bad file', async () => {
    await expect(prepareImageImport(new Blob(['not an image']))).rejects.toThrow('imageStudio.errors.importUnsupported')
    expect((await prepareImageImport(png())).type).toBe('image/png')
  })
  it('accepts phone filenames with missing MIME in drag/drop, but not unrelated files', () => {
    expect(isImageImportFile(new File(['x'], 'PHOTO.HEIC'))).toBe(true)
    expect(isImageImportFile(new File(['x'], 'PHOTO.TIFF', { type: 'application/octet-stream' }))).toBe(true)
    expect(isImageImportFile(new File(['x'], 'notes.txt'))).toBe(false)
  })
})
