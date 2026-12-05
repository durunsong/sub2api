export type GroupSortTarget = 'start' | 'end' | { id: number; side: 'before' | 'after' }

export function moveSelectedGroups<T extends { id: number }>(
  groups: T[],
  selectedIds: ReadonlySet<number>,
  target: GroupSortTarget
): T[] {
  const selected = groups.filter(group => selectedIds.has(group.id))
  if (!selected.length || (typeof target === 'object' && selectedIds.has(target.id))) return groups

  const remaining = groups.filter(group => !selectedIds.has(group.id))
  let index = target === 'start' ? 0 : remaining.length
  if (typeof target === 'object') {
    index = remaining.findIndex(group => group.id === target.id)
    if (index < 0) return groups
    if (target.side === 'after') index++
  }
  return [...remaining.slice(0, index), ...selected, ...remaining.slice(index)]
}
