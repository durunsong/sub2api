import DOMPurify from 'dompurify'
import { normalizeDisplayText } from './platformColors'
import { marked } from 'marked'

export function renderGuideMarkdown(content: string, search = '') {
  const fragment = DOMPurify.sanitize(marked.parse(content, { async: false }), {
    ALLOWED_TAGS: ['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'del', 'a', 'img', 'blockquote', 'ul', 'ol', 'li', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'kbd', 'details', 'summary'],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'start', 'align'],
    ALLOW_DATA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  }) ?? document.createDocumentFragment()
  // Recognize only the documented two-column template after sanitization.
  for (const table of fragment.querySelectorAll('table')) {
    const headers = Array.from(table.tHead?.rows[0]?.cells ?? [])
    const names = headers.map(cell => cell.textContent?.trim().toLowerCase()).join('|')
    const rows = Array.from(table.tBodies[0]?.rows ?? [])
    if (!['步骤|说明', 'steps|description'].includes(names) || !rows.length ||
        rows.some(row => row.cells.length !== 2) || !rows.some(row => row.cells[0]?.querySelector('img'))) continue
    table.classList.add('guide-steps')
    headers.forEach(cell => cell.setAttribute('scope', 'col'))
  }
  const used = new Set<string>()
  const nextSuffix = new Map<string, number>()
  const elements = Array.from(fragment.querySelectorAll('h1,h2,h3,h4,h5,h6'))
  const explicit = elements.map(el => (el.textContent ?? '').match(/\s+\{#([a-z][a-z0-9_-]{0,79})\}\s*$/)?.[1])
  const reserved = new Set(explicit.filter((id): id is string => !!id))
  const headings = elements.map((el, index) => {
    const customId = explicit[index]
    if (customId) {
      // Remove only the trailing marker, preserving the heading's inline markup.
      let remaining = (el.textContent ?? '').match(/\s+\{#[a-z][a-z0-9_-]{0,79}\}\s*$/)![0].length
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const nodes: Text[] = []
      while (walker.nextNode()) nodes.push(walker.currentNode as Text)
      for (const node of nodes.reverse()) {
        const count = Math.min(remaining, node.length)
        node.deleteData(node.length - count, count)
        remaining -= count
        if (!remaining) break
      }
    }
    const text = (el.textContent ?? '').trim()
    const base = customId || text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-') || 'section'
    let id = base
    if (used.has(id) || (!customId && reserved.has(id))) {
      let suffix = nextSuffix.get(base) ?? 2
      do { id = `${base}-${suffix++}` } while (used.has(id) || reserved.has(id))
      nextSuffix.set(base, suffix)
    }
    el.id = id
    used.add(id)
    return { id, text, level: Number(el.tagName.slice(1)) }
  })
  // Preserve existing heading IDs, hrefs, model examples and clipboard content.
  const labels = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT)
  while (labels.nextNode()) {
    const node = labels.currentNode as Text
    if (!node.parentElement?.closest('pre,code,kbd')) node.data = normalizeDisplayText(node.data)
  }
  elements.forEach((el, index) => { headings[index].text = (el.textContent ?? '').trim() })
  for (const image of fragment.querySelectorAll('img')) {
    image.setAttribute('loading', 'lazy')
    image.setAttribute('referrerpolicy', 'no-referrer')
  }
  if (search.trim()) {
    const literal = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const matches = new RegExp(literal, 'giu')
    const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT)
    const nodes: Text[] = []
    while (walker.nextNode()) nodes.push(walker.currentNode as Text)
    // A common single-character query in a long guide should not create thousands of nodes.
    let remaining = 200
    for (const node of nodes) {
      const original = node.data
      const replacement = document.createDocumentFragment()
      let end = 0
      for (const match of original.matchAll(matches)) {
        const start = match.index!
        const mark = document.createElement('mark')
        mark.textContent = match[0]
        replacement.append(original.slice(end, start), mark)
        end = start + match[0].length
        if (--remaining === 0) break
      }
      if (end) {
        replacement.append(original.slice(end))
        node.replaceWith(replacement)
      }
      if (!remaining) break
    }
  }
  const container = document.createElement('div')
  container.append(fragment)
  return { html: container.innerHTML, headings, hasImageSteps: !!container.querySelector('table.guide-steps') }
}
