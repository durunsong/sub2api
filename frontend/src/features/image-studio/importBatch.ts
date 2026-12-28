import { computed, ref, shallowRef, type Ref } from 'vue'

type ImportReport = { success: number; failed: number; reason: string }

export function importedFilename(name: string, blob: Blob) {
  const jpeg = blob.type === 'image/jpeg'
  if (jpeg ? /\.jpe?g$/i.test(name) : /\.png$/i.test(name)) return name
  return name.replace(/\.[^.]+$/, '') + (jpeg ? '.jpg' : '.png')
}

export function imageImportError(error: unknown) {
  return error instanceof Error && /^imageStudio\.errors\.(importTooLarge|importDimensions|importUnsupported|importDecode|readImage)$/.test(error.message)
    ? error.message : ''
}

// Process in selection order. Never expose decoder or database diagnostics to the UI.
export async function importBatch<T>(items: T[], stale: () => boolean, add: (item: T) => Promise<string | void>, fallback: string) {
  const report: ImportReport = { success: 0, failed: 0, reason: '' }
  for (const item of items) {
    if (stale()) return
    let reason: string | void
    try { reason = await add(item) } catch (err) { reason = imageImportError(err) || fallback }
    if (reason) {
      report.failed++
      report.reason ||= reason
    } else report.success++
  }
  if (!stale()) return report
}

export function importMessage(report: ImportReport | undefined, t: (key: string, args?: Record<string, string | number>) => string) {
  if (!report?.failed) return ''
  const reason = t(report.reason)
  return report.failed + report.success > 1 ? t('imageStudio.importSummary', { ...report, reason }) : reason
}

export function useImportBatch(error: Ref<string>) {
  const importReport = shallowRef<ImportReport>()
  const pendingImports = ref(0)
  const importing = computed(() => pendingImports.value > 0)
  function resetImports() {
    pendingImports.value = 0
    importReport.value = undefined
  }
  async function runImport<T>(items: T[], stale: () => boolean, add: (item: T) => Promise<string | void>, fallback: string) {
    if (!items.length) return
    pendingImports.value++
    error.value = ''
    importReport.value = undefined
    try {
      const report = await importBatch(items, stale, add, fallback)
      if (!report || stale()) return
      if (report.failed) { importReport.value = report; error.value = report.reason }
    } finally {
      pendingImports.value--
      if (!importing.value && error.value === 'imageStudio.importing') error.value = ''
    }
  }
  return { importing, importReport, runImport, resetImports }
}
