const IMAGE_PROMPT_LIMIT = 16000

export function exceedsCodePointLimit(text: string, max: number): boolean {
  if (text.length <= max) return false
  if (text.length > max * 2) return true
  return Array.from(text).length > max
}

// The Images endpoint measures the trimmed prompt in Unicode code points.
export function imagePromptTooLong(text: string): boolean {
  return exceedsCodePointLimit(text.trim(), IMAGE_PROMPT_LIMIT)
}

export function validImagePrompt(text: string): boolean {
  return Boolean(text.trim()) && !imagePromptTooLong(text)
}
