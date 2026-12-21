export function normalizeDimensions(width: number, height: number, align: boolean, step: number): string {
  const normalize = (value: number) => {
    const integer = Math.max(1, Math.floor(Number(value) || 1))
    return align ? Math.ceil(integer / step) * step : integer
  }
  return `${normalize(width)}x${normalize(height)}`
}

export function isValidCustomSize(size: string, step: number): boolean {
  const match = /^(\d+)x(\d+)$/.exec(size)
  if (!match) return false
  const width = Number(match[1]), height = Number(match[2])
  const pixels = width * height
  return width > 0 && height > 0 && width <= 3840 && height <= 3840 && width % step === 0 && height % step === 0 && pixels >= 655360 && pixels <= 8294400 && Math.max(width, height) / Math.min(width, height) <= 3
}

const priceTiers = ['1k', '2k', '4k', '8k'] as const
export function selectablePriceTiers(sizes: string[], custom: boolean) {
  if (custom) return priceTiers.slice(0, 3) // Custom dimensions are capped at 3840 px.
  const selectable = new Set(sizes.map(size => {
    const value = size.trim().toLowerCase()
    const dimensions = /^(\d+)\s*x\s*(\d+)$/.exec(value)
    if (!dimensions) return value
    const width = Number(dimensions[1]), height = Number(dimensions[2])
    if (!width || !height) return undefined
    // Match ClassifyImageBillingTier: either orientation uses the longer edge.
    const edge = Math.max(width, height)
    return edge <= 1024 ? '1k' : edge <= 2048 ? '2k' : edge <= 4096 ? '4k' : '8k'
  }))
  return priceTiers.filter(tier => selectable.has(tier))
}
