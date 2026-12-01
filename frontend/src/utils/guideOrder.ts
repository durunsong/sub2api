import type { GuideSummary } from '@/api/guides'

/** Keep the editor's library, reader navigation and previous/next links in sync. */
export function groupGuides<T extends GuideSummary>(items: readonly T[], locale: string): Array<[string, T[]]> {
  const compare = new Intl.Collator(locale).compare
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const category = item.category.trim()
    const group = groups.get(category)
    if (group) group.push(item)
    else groups.set(category, [item])
  }
  for (const group of groups.values()) {
    group.sort((a, b) => a.sort_order - b.sort_order || compare(a.title, b.title) || compare(a.id, b.id))
  }
  return [...groups].sort(([a], [b]) => compare(a, b))
}
