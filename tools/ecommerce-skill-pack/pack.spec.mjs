import { generateKeyPairSync } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { buildPackage, compareCatalogs, validateCatalog, verifyPackage } from './pack.mjs'

const source = (id, commit) => ({ id, repository: `https://example.invalid/${id}`, commit, license: { identifier: 'CC0-1.0', approved: true } })
const rootDir = new URL('.', import.meta.url)
const base = () => ({
  formatVersion: 1, packageVersion: '1.0.0', minimumClientVersion: '0.2.32',
  sources: [source('scenes', 'a'.repeat(40)), source('skills', 'b'.repeat(40))],
  entries: [{ id: 'amazon-main', sourceID: 'skills', version: '1.0.0', kind: 'skill', changeClass: 'declarative', requiresClientUpgrade: false, dependencies: [], prompt: 'Keep product identity' }, { id: 'removed-scene', sourceID: 'scenes', version: '1.0.0', kind: 'scene', changeClass: 'declarative', requiresClientUpgrade: false, dependencies: [], prompt: 'Scene draft' }],
  resources: [{ path: 'catalog/details.json', content: '{"safe":true}' }]
})
let root

afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }); root = undefined })

describe('ecommerce skill package pipeline', () => {
  it('validates sources, identifiers, paths, sizes, and client compatibility', () => {
    const catalog = base()
    assert.doesNotThrow(() => validateCatalog(catalog))
    assert.throws(() => validateCatalog({ ...catalog, entries: [...catalog.entries, catalog.entries[0]] }), /duplicate/i)
    assert.throws(() => validateCatalog({ ...catalog, resources: [{ path: '../secret', content: 'x' }] }), /path/i)
    assert.throws(() => validateCatalog({ ...catalog, resources: [{ path: 'catalog/large.json', content: 'x'.repeat(1024 * 1024 + 1) }] }), /1 MiB/i)
    assert.throws(() => validateCatalog({ ...catalog, entries: [{ ...catalog.entries[0], dependencies: ['missing'] }] }), /missing dependency/i)
    assert.throws(() => validateCatalog({ ...catalog, sources: [{ ...catalog.sources[0], license: { identifier: '', approved: false } }, catalog.sources[1]] }), /license/i)
    assert.throws(() => validateCatalog({ ...catalog, entries: [{ ...catalog.entries[0], changeClass: 'client-feature', requiresClientUpgrade: false }] }), /client upgrade/i)
  })

  it('reports added, removed, renamed, and changed declarations by source', () => {
    const candidate = base()
    candidate.entries = [
      { ...candidate.entries[0], id: 'amazon-main-v2', renamedFrom: 'amazon-main' },
      { id: 'new-skill', sourceID: 'skills', version: '1.0.0', kind: 'skill', changeClass: 'declarative', requiresClientUpgrade: false, dependencies: [], prompt: 'New' }
    ]
    candidate.sources[0].commit = 'c'.repeat(40)
    candidate.resources[0].content = '{"safe":false}'
    const diff = compareCatalogs(base(), candidate)
    assert.deepEqual(diff.map(change => change.type), ['renamed', 'removed', 'added', 'source-updated', 'resource-changed'])
    assert.deepEqual(diff.slice(0, 4).map(change => change.sourceID), ['skills', 'scenes', 'skills', 'scenes'])
    assert.deepEqual(diff[1], { type: 'removed', sourceID: 'scenes', id: 'removed-scene' })
    assert.deepEqual(diff[4], { type: 'resource-changed', path: 'catalog/details.json' })
    for (const sourceID of ['scenes', 'skills']) {
      const independentlyUpdated = base(); independentlyUpdated.sources.find(item => item.id === sourceID).commit = 'c'.repeat(40)
      assert.deepEqual(compareCatalogs(base(), independentlyUpdated).map(change => change.sourceID), [sourceID])
    }
  })

  it('creates deterministic signed packages and rejects tampering or an unknown key', async () => {
    root = await mkdtemp(join(tmpdir(), 'ecommerce-pack-'))
    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const privatePath = join(root, 'private.pem'), publicPath = join(root, 'public.pem')
    await writeFile(privatePath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
    await writeFile(publicPath, publicKey.export({ type: 'spki', format: 'pem' }))
    const input = base()
    const first = buildPackage(input, privateKey)
    assert.deepEqual(buildPackage(input, privateKey), first)
    assert.equal(verifyPackage(first, publicKey), true)
    assert.equal(verifyPackage({ ...first, catalog: { ...first.catalog, packageVersion: '9.9.9' } }, publicKey), false)
    assert.equal(verifyPackage({ ...first, rollbackTo: '8.8.8' }, publicKey), false)
    assert.equal(verifyPackage({ ...first, packageVersion: '8.8.8' }, publicKey), false)
    const anotherKey = generateKeyPairSync('ed25519')
    assert.equal(verifyPackage(first, anotherKey.publicKey), false)
    assert.match(await readFile(privatePath, 'utf8'), /PRIVATE KEY/)
    assert.match(await readFile(publicPath, 'utf8'), /PUBLIC KEY/)
  })

  it('runs the offline CLI against accepted and rejected package inputs', async () => {
    root = await mkdtemp(join(tmpdir(), 'ecommerce-cli-'))
    const key = generateKeyPairSync('ed25519')
    const privatePath = join(root, 'private.pem'), publicPath = join(root, 'public.pem'), output = join(root, 'pack.json')
    await writeFile(privatePath, key.privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
    await writeFile(publicPath, key.publicKey.export({ type: 'spki', format: 'pem' }))
    const cli = new URL('./cli.mjs', import.meta.url).pathname
    const fixture = name => new URL(`./fixtures/${name}.json`, import.meta.url).pathname
    const env = { ...process.env, ECOMMERCE_PACK_SIGNING_KEY_FILE: privatePath }
    const check = spawnSync(process.execPath, [cli, 'check', '--base', fixture('base'), '--candidate', fixture('candidate')], { encoding: 'utf8' })
    assert.equal(check.status, 0, check.stderr)
    assert.equal(JSON.parse(check.stdout).changes.length, 4)
    const empty = spawnSync(process.execPath, [cli, 'check', '--base', fixture('base'), '--candidate', fixture('base')], { encoding: 'utf8' })
    assert.equal(JSON.parse(empty.stdout).noChanges, true)
    const noRelease = spawnSync(process.execPath, [cli, 'build', '--base', fixture('base'), '--candidate', fixture('base'), '--out', join(root, 'empty.json')], { encoding: 'utf8', env })
    assert.notEqual(noRelease.status, 0)
    assert.match(noRelease.stderr, /no changes/i)
    const build = spawnSync(process.execPath, [cli, 'build', '--base', fixture('base'), '--candidate', fixture('candidate'), '--out', output], { encoding: 'utf8', env })
    assert.equal(build.status, 0, build.stderr)
    const verifyResult = spawnSync(process.execPath, [cli, 'verify', '--package', output, '--public-key', publicPath], { encoding: 'utf8' })
    assert.equal(verifyResult.status, 0, verifyResult.stderr)
    const duplicate = spawnSync(process.execPath, [cli, 'build', '--base', fixture('base'), '--candidate', fixture('candidate'), '--out', output], { encoding: 'utf8', env })
    assert.notEqual(duplicate.status, 0)
    assert.match(duplicate.stderr, /already exists|exist/i)
  })
})
