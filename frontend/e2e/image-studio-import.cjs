/* eslint-disable @typescript-eslint/no-var-requires -- Host-provided Playwright, matching the studio e2e scripts. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')

;(async () => {
  const directory = path.join(__dirname, 'fixtures/image-import')
  const fixtures = fs.readdirSync(directory).filter(name => !name.endsWith('.md')).map(name => ({ name, bytes: [...fs.readFileSync(path.join(directory, name))] }))
  const browser = await chromium.launch({ headless: true, channel: 'chrome' })
  try {
    const page = await browser.newPage()
    const violations = []
    page.on('console', message => { if (/violates.*Content Security Policy|Refused to evaluate/i.test(message.text())) violations.push(message.text()) })
    await page.route('**/__studio_import_test', route => route.fulfill({
      contentType: 'text/html',
      headers: { 'Content-Security-Policy': "default-src 'self'; script-src 'self'; worker-src 'self' blob:; img-src 'self' blob: data:; connect-src 'self'" },
      body: '<!doctype html><title>Local image import checks</title>'
    }))
    await page.goto(`${process.env.STUDIO_TEST_URL || 'http://127.0.0.1:5179'}/__studio_import_test`)
    const results = await page.evaluate(async inputs => {
      const { prepareImageImport } = await import('/src/features/image-studio/imageImport.ts')
      const { imageToDataURL } = await import('/src/features/image-studio/api.ts')
      const { createImageStudioDB } = await import('/src/features/image-studio/storage.ts')
      const db = createImageStudioDB(990731)
      const results = []
      try {
        for (const input of inputs) {
          // Unknown MIME and a misleading filename must not change format recognition.
          const file = new File([new Uint8Array(input.bytes)], 'phone.bin', { type: 'application/octet-stream' })
          const image = await prepareImageImport(file).catch(error => { throw new Error(`${input.name}: ${error.message}`) })
          const bitmap = await createImageBitmap(image)
          const canvas = document.createElement('canvas')
          canvas.width = bitmap.width; canvas.height = bitmap.height
          const context = canvas.getContext('2d')
          context.drawImage(bitmap, 0, 0)
          const rgba = context.getImageData(canvas.width - 1, 0, 1, 1).data
          const dataURL = await imageToDataURL(image)
          await db.saveAsset({ id: input.name, name: input.name, image, createdAt: Date.now(), categoryID: null })
          results.push({ name: input.name, type: image.type, bytes: image.size, width: bitmap.width, height: bitmap.height, alpha: rgba[3], dataURL: dataURL.slice(0, 24), signature: [...new Uint8Array(await image.slice(0, 8).arrayBuffer())] })
          await db.deleteAsset(input.name)
          bitmap.close(); canvas.width = canvas.height = 1
        }
        let corruptRejected = false
        try { await prepareImageImport(new Blob([new Uint8Array([137,80,78,71,13,10,26,10])], { type: 'image/png' })) } catch { corruptRejected = true }
        const malformed = new Uint8Array([73,73,42,0,8,0,0,0,0,0,8,0,0,0])
        const unknownCompression = new Uint8Array(inputs.find(input => input.name === 'color-halves.tiff').bytes)
        const view = new DataView(unknownCompression.buffer), little = view.getUint16(0) === 0x4949
        const offset = view.getUint32(4, little), entries = view.getUint16(offset, little)
        for (let i = 0; i < entries; i++) {
          const entry = offset + 2 + 12 * i
          if (view.getUint16(entry, little) === 259) view.setUint16(entry + 8, 65535, little)
        }
        const malformedErrors = []
        for (const bytes of [malformed, unknownCompression]) {
          try { await prepareImageImport(new Blob([bytes])); malformedErrors.push('accepted') }
          catch (error) { malformedErrors.push(error.message) }
        }
        const large = document.createElement('canvas'); large.width = 5000; large.height = 20
        const original = await new Promise(resolve => large.toBlob(resolve, 'image/png'))
        const reduced = await prepareImageImport(original)
        const reducedBitmap = await createImageBitmap(reduced)
        const reducedWidth = reducedBitmap.width
        reducedBitmap.close(); large.width = large.height = 1
        return { images: results, corruptRejected, malformedErrors, reducedWidth }
      } finally { db.close() }
    }, fixtures)
    for (const result of results.images) {
      assert.equal(result.type, /\.jpe?g$/i.test(result.name) ? 'image/jpeg' : 'image/png', result.name)
      assert.ok(result.bytes > 0 && result.bytes <= 10 * 1024 * 1024, result.name)
      assert.ok(result.dataURL.startsWith(`data:${result.type};base64,`), result.name)
      assert.equal(result.width, result.name.startsWith('rotated') ? 16 : 24, result.name)
      assert.equal(result.height, result.name.startsWith('rotated') ? 24 : 16, result.name)
      if (result.name === 'transparent.webp') assert.equal(result.alpha, 0)
      if (result.type === 'image/png') assert.deepEqual(result.signature, [137,80,78,71,13,10,26,10])
      else assert.deepEqual(result.signature.slice(0, 3), [255,216,255])
    }
    assert.equal(results.corruptRejected, true)
    assert.deepEqual(results.malformedErrors, ['imageStudio.errors.importDecode', 'imageStudio.errors.importUnsupported'])
    assert.equal(results.reducedWidth, 4096)
    assert.deepEqual(violations, [])
    console.log(JSON.stringify(results, null, 2))
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
