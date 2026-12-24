import { createHash, createPublicKey, sign, verify } from 'node:crypto'

const MAX_RESOURCE_BYTES = 1024 * 1024
const MAX_PACKAGE_BYTES = 4 * 1024 * 1024
const hash = value => createHash('sha256').update(value).digest('hex')
const canonical = value => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}
const fail = message => { throw new Error(message) }

export function validateCatalog(catalog) {
  if (!catalog || catalog.formatVersion !== 1 || !/^\d+\.\d+\.\d+$/.test(catalog.packageVersion) || !/^\d+\.\d+\.\d+$/.test(catalog.minimumClientVersion)) fail('Unsupported catalog format or version')
  if (!Array.isArray(catalog.sources) || catalog.sources.length < 1) fail('At least one pinned source is required')
  const sources = new Set()
  for (const source of catalog.sources) {
    if (!source || typeof source.id !== 'string' || sources.has(source.id)) fail(`Duplicate or invalid source ID: ${source?.id}`)
    sources.add(source.id)
    if (typeof source.repository !== 'string' || !/^https:\/\//.test(source.repository) || !/^[a-f0-9]{40}$/.test(source.commit)) fail(`Source ${source.id} must have an HTTPS repository and full commit SHA`)
    if (!source.license?.approved || typeof source.license.identifier !== 'string' || !source.license.identifier.trim()) fail(`Source ${source.id} license approval is missing`)
  }
  if (!Array.isArray(catalog.entries) || !Array.isArray(catalog.resources)) fail('Entries and resources must be arrays')
  const entries = new Map()
  for (const entry of catalog.entries) {
    if (!entry || typeof entry.id !== 'string' || entries.has(entry.id)) fail(`Duplicate or invalid entry ID: ${entry?.id}`)
    if (!sources.has(entry.sourceID)) fail(`Entry ${entry.id} references an unknown source`)
    if (!/^\d+\.\d+\.\d+$/.test(entry.version) || !['skill', 'scene'].includes(entry.kind)) fail(`Entry ${entry.id} has invalid kind or version`)
    if (!['declarative', 'client-feature'].includes(entry.changeClass)) fail(`Entry ${entry.id} has an unsupported change class`)
    if (entry.changeClass === 'client-feature' && entry.requiresClientUpgrade !== true) fail(`Entry ${entry.id} client upgrade requirement is missing`)
    if (entry.changeClass === 'declarative' && entry.requiresClientUpgrade !== false) fail(`Entry ${entry.id} has an inconsistent client upgrade requirement`)
    if (!Array.isArray(entry.dependencies) || entry.dependencies.some(id => typeof id !== 'string')) fail(`Entry ${entry.id} dependencies are invalid`)
    if (typeof entry.prompt !== 'string' || entry.prompt.length > 4000) fail(`Entry ${entry.id} prompt is invalid or too large`)
    entries.set(entry.id, entry)
  }
  for (const entry of entries.values()) for (const dependency of entry.dependencies) if (!entries.has(dependency)) fail(`Entry ${entry.id} references missing dependency ${dependency}`)
  const visiting = new Set(), visited = new Set()
  function visit(id) {
    if (visiting.has(id)) fail(`Entry dependency cycle includes ${id}`)
    if (visited.has(id)) return
    visiting.add(id)
    for (const dependency of entries.get(id).dependencies) visit(dependency)
    visiting.delete(id); visited.add(id)
  }
  for (const id of entries.keys()) visit(id)
  const paths = new Set(); let resourceBytes = 0
  for (const resource of catalog.resources) {
    const path = resource?.path
    if (typeof path !== 'string' || path.startsWith('/') || path.includes('\\') || path.split('/').some(part => !part || part === '.' || part === '..') || !/^[a-zA-Z0-9._/-]+$/.test(path)) fail(`Unsafe resource path: ${path}`)
    if (paths.has(path)) fail(`Duplicate resource path: ${path}`)
    paths.add(path)
    if (typeof resource.content !== 'string') fail(`Resource ${path} content must be text`)
    resourceBytes += Buffer.byteLength(resource.content)
    if (resourceBytes > MAX_RESOURCE_BYTES) fail('Resource bundle exceeds 1 MiB')
  }
  return { resourceBytes, entryCount: entries.size }
}

export function compareCatalogs(base, candidate) {
  validateCatalog(base); validateCatalog(candidate)
  const changes = [], before = new Map(base.entries.map(entry => [entry.id, entry])), after = new Map(candidate.entries.map(entry => [entry.id, entry]))
  const renameTargets = new Map(candidate.entries.filter(entry => entry.renamedFrom).map(entry => [entry.renamedFrom, entry]))
  for (const oldEntry of base.entries) {
    const next = after.get(oldEntry.id)
    if (next && canonical(next) !== canonical(oldEntry)) changes.push({ type: 'changed', sourceID: next.sourceID, id: next.id })
    else if (!next && renameTargets.has(oldEntry.id)) changes.push({ type: 'renamed', sourceID: renameTargets.get(oldEntry.id).sourceID, from: oldEntry.id, to: renameTargets.get(oldEntry.id).id })
    else if (!next) changes.push({ type: 'removed', sourceID: oldEntry.sourceID, id: oldEntry.id })
  }
  for (const entry of candidate.entries) if (!before.has(entry.id) && !entry.renamedFrom) changes.push({ type: 'added', sourceID: entry.sourceID, id: entry.id })
  const oldSources = new Map(base.sources.map(source => [source.id, source]))
  for (const source of candidate.sources) if (!oldSources.has(source.id) || canonical(oldSources.get(source.id)) !== canonical(source)) changes.push({ type: 'source-updated', sourceID: source.id, commit: source.commit })
  for (const source of base.sources) if (!candidate.sources.some(item => item.id === source.id)) changes.push({ type: 'source-removed', sourceID: source.id })
  const oldResources = new Map(base.resources.map(item => [item.path, item.content])), newResources = new Map(candidate.resources.map(item => [item.path, item.content]))
  for (const [path, content] of oldResources) if (!newResources.has(path)) changes.push({ type: 'resource-removed', path })
  for (const [path, content] of newResources) {
    if (!oldResources.has(path)) changes.push({ type: 'resource-added', path })
    else if (oldResources.get(path) !== content) changes.push({ type: 'resource-changed', path })
  }
  return changes
}

export function buildPackage(catalog, privateKey) {
  validateCatalog(catalog)
  const changelog = catalog.changelog ?? [], rollbackTo = catalog.rollbackTo ?? null
  const content = { packageVersion: catalog.packageVersion, minimumClientVersion: catalog.minimumClientVersion, changelog, rollbackTo, catalog }
  const digest = hash(canonical(content)), publicKey = createPublicKey(privateKey)
  const keyID = hash(publicKey.export({ type: 'spki', format: 'der' }))
  const artifact = { artifactFormat: 1, ...content, contentSHA256: digest, keyID, signature: sign(null, Buffer.from(digest), privateKey).toString('base64') }
  if (Buffer.byteLength(canonical(artifact)) > MAX_PACKAGE_BYTES) fail('Package exceeds 4 MiB')
  return artifact
}

export function verifyPackage(artifact, publicKey) {
  try {
    if (!artifact || artifact.artifactFormat !== 1 || !artifact.catalog || artifact.packageVersion !== artifact.catalog.packageVersion || artifact.minimumClientVersion !== artifact.catalog.minimumClientVersion || !Array.isArray(artifact.changelog) || Buffer.byteLength(canonical(artifact)) > MAX_PACKAGE_BYTES) return false
    validateCatalog(artifact.catalog)
    const { artifactFormat, packageVersion, minimumClientVersion, changelog, rollbackTo, catalog } = artifact
    const digest = hash(canonical({ packageVersion, minimumClientVersion, changelog, rollbackTo, catalog }))
    const keyID = hash(publicKey.export({ type: 'spki', format: 'der' }))
    return artifact.contentSHA256 === digest && artifact.keyID === keyID && verify(null, Buffer.from(digest), publicKey, Buffer.from(artifact.signature, 'base64'))
  } catch { return false }
}
