import type { CatalogSkill } from './data'

export interface CustomStyle { id: string; name: string; prompt: string }
export interface CatalogState { version: 1; favoriteIDs: string[]; recentIDs: string[]; selectedVariantIDs: string[]; customStyles: CustomStyle[] }
const registeredProcessors = new Set(['catalog.plan-preview'])

export function filterCatalog<T extends { id: string; name: string; category?: string; summary?: string; recommends?: string[] }>(items: T[], keyword: string): T[] {
  const query = keyword.trim().toLocaleLowerCase()
  if (!query) return [...items]
  return items.filter(item => [item.id, item.name, item.category ?? '', item.summary ?? '', ...(item.recommends ?? [])].join(' ').toLocaleLowerCase().includes(query))
}

export function validateSkillGraph(skills: CatalogSkill[]): void {
  const byID = new Map<string, CatalogSkill>()
  for (const skill of skills) {
    if (!skill.id.trim() || byID.has(skill.id)) throw new Error(`Duplicate or empty skill ID: ${skill.id}`)
    byID.set(skill.id, skill)
    if (skill.processorAvailable && (!skill.processorID || !registeredProcessors.has(skill.processorID))) throw new Error(`Unknown or unregistered processor for ${skill.id}`)
    if (!skill.processorAvailable && skill.processorID && registeredProcessors.has(skill.processorID)) throw new Error(`Processor availability is inconsistent for ${skill.id}`)
  }
  for (const skill of skills) for (const dependency of skill.dependencies) if (!byID.has(dependency)) throw new Error(`Missing skill dependency ${dependency} referenced by ${skill.id}`)
  const visiting = new Set<string>(), visited = new Set<string>()
  function visit(id: string) {
    if (visiting.has(id)) throw new Error(`Skill dependency cycle includes ${id}`)
    if (visited.has(id)) return
    visiting.add(id)
    for (const dependency of byID.get(id)?.dependencies ?? []) visit(dependency)
    visiting.delete(id)
    visited.add(id)
  }
  for (const id of byID.keys()) visit(id)
}

export function normalizeCatalogState(value: unknown, knownIDs: Set<string>): CatalogState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { version: 1, favoriteIDs: [], recentIDs: [], selectedVariantIDs: [], customStyles: [] }
  const candidate = value as Record<string, unknown>
  const ids = (raw: unknown, maximum: number, allowedIDs = knownIDs) => Array.isArray(raw)
    ? [...new Set(raw.filter((id): id is string => typeof id === 'string' && allowedIDs.has(id)))].slice(0, maximum)
    : []
  const customStyles = Array.isArray(candidate.customStyles) ? candidate.customStyles.flatMap((item): CustomStyle[] => {
    if (!item || typeof item !== 'object') return []
    const style = item as Record<string, unknown>
    return typeof style.id === 'string' && style.id.startsWith('custom-') && typeof style.name === 'string' && style.name.trim() && style.name.length <= 100 && typeof style.prompt === 'string' && style.prompt.trim() && style.prompt.length <= 4000 ? [{ id: style.id, name: style.name.trim(), prompt: style.prompt.trim() }] : []
  }).slice(0, 100) : []
  const allKnown = new Set([...knownIDs, ...customStyles.map(style => style.id)])
  return { version: 1, favoriteIDs: ids(candidate.favoriteIDs, 1000, allKnown), recentIDs: ids(candidate.recentIDs, 30, allKnown), selectedVariantIDs: ids(candidate.selectedVariantIDs, 100, allKnown), customStyles }
}

export function readCatalogState(storage: Pick<Storage, 'getItem'>, key: string, knownIDs: Set<string>): CatalogState {
  try { return normalizeCatalogState(JSON.parse(storage.getItem(key) ?? 'null'), knownIDs) }
  catch { return normalizeCatalogState(null, knownIDs) }
}

export function writeCatalogState(storage: Pick<Storage, 'setItem'>, key: string, value: CatalogState): boolean {
  try { storage.setItem(key, JSON.stringify(value)); return true }
  catch { return false }
}

export function validateBundledSkills(skills: CatalogSkill[]) { validateSkillGraph(skills) }
