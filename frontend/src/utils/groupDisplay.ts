/** Plain-text group labels for selects and redemption history. Never use a billing rate as fallback. */
export function groupDisplayLabel(name: string, multiplier?: number): string {
  return name && multiplier != null && multiplier > 0 ? `${name} · ${multiplier}x` : name
}
