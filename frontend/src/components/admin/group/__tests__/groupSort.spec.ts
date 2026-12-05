import { describe, expect, it } from 'vitest'
import { moveSelectedGroups, type GroupSortTarget } from '../groupSort'

describe('moveSelectedGroups', () => {
  const groups = [1, 2, 3, 4, 5].map(id => ({ id, name: `Group ${id}` }))

  it.each<[GroupSortTarget, number[]]>([
    ['start', [2, 4, 1, 3, 5]],
    ['end', [1, 3, 5, 2, 4]],
    [{ id: 3, side: 'before' }, [1, 2, 4, 3, 5]],
    [{ id: 3, side: 'after' }, [1, 3, 2, 4, 5]],
    [{ id: 5, side: 'after' }, [1, 3, 5, 2, 4]],
    [{ id: 1, side: 'before' }, [2, 4, 1, 3, 5]]
  ])('moves a noncontiguous selection to %j without losing either relative order', (target, expected) => {
    const result = moveSelectedGroups(groups, new Set([4, 2]), target)
    expect(result.map(group => group.id)).toEqual(expected)
    expect(groups.map(group => group.id)).toEqual([1, 2, 3, 4, 5])
    expect(result.find(group => group.id === 2)).toBe(groups[1])
  })

  it.each<[number[], GroupSortTarget]>([
    [[], 'end'],
    [[2, 4], { id: 2, side: 'after' }],
    [[2, 4], { id: 99, side: 'before' }],
    [[1, 2, 3, 4, 5], 'end'],
    [[99], 'start']
  ])('leaves order unchanged for selection %j and target %j', (selected, target) => {
    expect(moveSelectedGroups(groups, new Set(selected), target).map(group => group.id)).toEqual([1, 2, 3, 4, 5])
  })

  it('accepts an empty group list', () => {
    expect(moveSelectedGroups([], new Set([1]), 'end')).toEqual([])
  })
})
