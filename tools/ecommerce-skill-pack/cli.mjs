#!/usr/bin/env node
import { createPrivateKey, createPublicKey } from 'node:crypto'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { buildPackage, compareCatalogs, validateCatalog, verifyPackage } from './pack.mjs'

const usage = 'Usage: node tools/ecommerce-skill-pack/cli.mjs check --base <json> --candidate <json> | build --base <json> --candidate <json> --out <new-json> | verify --package <json> --public-key <pem>'
function args(values) {
  const result = {}
  for (let i = 0; i < values.length; i += 2) {
    const key = values[i], value = values[i + 1]
    if (!key?.startsWith('--') || !value || value.startsWith('--') || result[key.slice(2)]) throw new Error(usage)
    result[key.slice(2)] = value
  }
  return result
}
async function json(path) { return JSON.parse(await readFile(path, 'utf8')) }

try {
  const [command, ...rest] = process.argv.slice(2), options = args(rest)
  if (command === 'check') {
    if (!options.base || !options.candidate || Object.keys(options).length !== 2) throw new Error(usage)
    const base = await json(options.base), candidate = await json(options.candidate), changes = compareCatalogs(base, candidate)
    process.stdout.write(`${JSON.stringify({ valid: true, changes, noChanges: changes.length === 0, publishable: candidate.entries.every(entry => !entry.requiresClientUpgrade) }, null, 2)}\n`)
  } else if (command === 'build') {
    if (!options.base || !options.candidate || !options.out || Object.keys(options).length !== 3) throw new Error(usage)
    const base = await json(options.base), candidate = await json(options.candidate), changes = compareCatalogs(base, candidate)
    const keyPath = process.env.ECOMMERCE_PACK_SIGNING_KEY_FILE
    if (!keyPath) throw new Error('ECOMMERCE_PACK_SIGNING_KEY_FILE is required; signing key is never stored in the repository')
    const keyStat = await stat(keyPath)
    if ((keyStat.mode & 0o077) !== 0) throw new Error('Signing key file must be owner-readable only (mode 0600)')
    const privateKey = createPrivateKey(await readFile(keyPath))
    if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Signing key must be Ed25519')
    if (!changes.length) throw new Error('Catalog has no changes; refusing to create an empty release')
    const artifact = buildPackage({ ...candidate, changelog: changes, rollbackTo: base.packageVersion }, privateKey)
    const output = resolve(options.out)
    await writeFile(output, `${JSON.stringify(artifact, null, 2)}\n`, { flag: 'wx', mode: 0o644 })
    process.stdout.write(`${JSON.stringify({ built: basename(output), contentSHA256: artifact.contentSHA256, keyID: artifact.keyID, changeCount: changes.length, rollbackTo: artifact.rollbackTo }, null, 2)}\n`)
  } else if (command === 'verify') {
    if (!options.package || !options['public-key'] || Object.keys(options).length !== 2) throw new Error(usage)
    const artifact = await json(options.package), key = createPublicKey(await readFile(options['public-key']))
    if (key.asymmetricKeyType !== 'ed25519' || !verifyPackage(artifact, key)) throw new Error('Package signature, digest, schema, or trusted key verification failed')
    process.stdout.write(`${JSON.stringify({ valid: true, packageVersion: artifact.packageVersion, contentSHA256: artifact.contentSHA256, keyID: artifact.keyID })}\n`)
  } else throw new Error(usage)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Package operation failed'}\n`)
  process.exitCode = 1
}
