import { describe, expect, it } from 'vitest'
import { catalogBaseline, catalogSkills, sceneTemplates, sceneVariantCount } from './data'
import { filterCatalog, normalizeCatalogState, validateSkillGraph } from './registry'

describe('ecommerce skill and scene catalog', () => {
  it('matches the pinned baseline counts with unique stable identifiers', () => {
    expect(catalogBaseline.sourceCommit).toBe('fb502cca8d7bf06b8dd110be505986a24d4ebf0d')
    expect(sceneTemplates).toHaveLength(25)
    expect(sceneVariantCount).toBe(88)
    expect(new Set(catalogSkills.map(skill => skill.id)).size).toBe(12)
    expect(new Set(sceneTemplates.flatMap(scene => scene.variants.map(variant => variant.id))).size).toBe(88)
  })

  it('searches scenes and skills offline by category, name and id', () => {
    expect(filterCatalog(sceneTemplates, '数码')).toHaveLength(5)
    expect(filterCatalog(catalogSkills, 'size-chart').map(skill => skill.id)).toEqual(['size-chart'])
    expect(filterCatalog(catalogSkills, 'not-a-skill')).toEqual([])
  })

  it('rejects duplicate skills, missing references, cycles and unknown processors', () => {
    const base = { name: 'A', kind: 'skill' as const, category: 'c', summary: 's', input: [], output: [], capability: [], version: '1', source: 'local', processorAvailable: false }
    expect(() => validateSkillGraph([{ ...base, id: 'a', dependencies: [], processorID: null }, { ...base, id: 'a', dependencies: [], processorID: null }])).toThrow(/duplicate/i)
    expect(() => validateSkillGraph([{ ...base, id: 'a', dependencies: ['missing'], processorID: null }])).toThrow(/missing/i)
    expect(() => validateSkillGraph([{ ...base, id: 'a', dependencies: ['b'], processorID: null }, { ...base, id: 'b', dependencies: ['a'], processorID: null }])).toThrow(/cycle/i)
    expect(() => validateSkillGraph([{ ...base, id: 'a', dependencies: [], processorID: 'private.exec', processorAvailable: true }])).toThrow(/processor/i)
  })

  it('persists bounded custom styles and selected variants only for the owning user', () => {
    const state = normalizeCatalogState({
      favoriteIDs: ['size-chart', 'unknown'], recentIDs: ['size-chart'],
      selectedVariantIDs: ['white-background-style-1', 'unknown'],
      customStyles: [{ id: 'custom-1', name: 'Brand', prompt: 'Keep label' }, { id: 'bad', prompt: 'missing name' }]
    }, new Set(['size-chart', 'white-background-style-1']))
    expect(state.selectedVariantIDs).toEqual(['white-background-style-1'])
    expect(state.customStyles).toEqual([{ id: 'custom-1', name: 'Brand', prompt: 'Keep label' }])
    expect(normalizeCatalogState({ customStyles: Array.from({ length: 105 }, (_, i) => ({ id: `custom-c${i}`, name: 'n', prompt: 'p' })) }, new Set()).customStyles).toHaveLength(100)
  })

  it('normalizes isolated local favorite and recent state without accepting unknown IDs', () => {
    expect(normalizeCatalogState({ version: 1, favoriteIDs: ['amazon-white-background', 'unknown'], recentIDs: ['size-chart', 'size-chart'] }, new Set(catalogSkills.map(skill => skill.id)))).toEqual({ version: 1, favoriteIDs: ['amazon-white-background'], recentIDs: ['size-chart'], selectedVariantIDs: [], customStyles: [] })
    expect(normalizeCatalogState(null, new Set())).toEqual({ version: 1, favoriteIDs: [], recentIDs: [], selectedVariantIDs: [], customStyles: [] })
  })
})
