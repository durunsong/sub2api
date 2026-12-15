// Ratios are display labels (notably 21:9). Only pixel sizes need reducing.
export function framing(value: string) {
  const match = /^(\d+)(x|:)(\d+)$/.exec(value)
  if (!match) return null
  const width = Number(match[1])
  const height = Number(match[3])
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || !width || !height) return null
  let a = width, b = height
  while (b) [a, b] = [b, a % b]
  return {
    aspect: width / height,
    ratio: match[2] === ':' ? value : `${width / a}:${height / a}`
  }
}

export function fitFrame(aspect: number, containerAspect = 1, limit = 100) {
  return {
    width: `${limit * Math.min(1, aspect / containerAspect)}%`,
    height: `${limit * Math.min(1, containerAspect / aspect)}%`
  }
}
