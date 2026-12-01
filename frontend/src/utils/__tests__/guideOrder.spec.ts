import { describe, expect, it } from 'vitest'
import { groupGuides } from '../guideOrder'

describe('guide library order', () => {
  it('orders categories by name, and articles by sort value, title and stable ID', () => {
    const items = [
      { category: 'Setup', title: 'Tokens', sort_order: 1, id: 'd' },
      { category: ' Basics ', title: 'Intro', sort_order: 9, id: 'a' },
      { category: 'Setup', title: 'Tokens', sort_order: 1, id: 'c' },
      { category: 'Setup', title: 'Access', sort_order: 1, id: 'b' },
      { category: 'Basics', title: 'Welcome', sort_order: 0, id: 'e' },
    ]
    expect(groupGuides(items, 'en').map(([name, rows]) => [name, rows.map(row => row.id)]))
      .toEqual([['Basics', ['e', 'a']], ['Setup', ['b', 'c', 'd']]])
    expect(items[0].id).toBe('d')
  })
})
