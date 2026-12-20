import { toRaw } from 'vue'
import type { Project } from './project'

export function productionDB(user: number) {
  if (!Number.isSafeInteger(user) || user <= 0) throw Error('account')
  const ready = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(`sub2api-video-production-${user}`, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('projects', { keyPath: 'id' })
    request.onerror = () => reject(Error('storage'))
    request.onsuccess = () => resolve(request.result)
  })
  // Compare and write in the same transaction. A stale tab cannot overwrite edits,
  // revive a deleted project or send a second create based on the old revision.
  async function commit(p: Project, remove = false) {
    const db = await ready
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite'),
        store = tx.objectStore('projects')
      const req = store.get(p.id)
      tx.onabort = () => reject(Error('storage'))
      tx.oncomplete = () => {
        toRaw(p).revision++
        resolve()
      }
      req.onsuccess = () => {
        if ((req.result?.revision ?? 0) !== p.revision) {
          reject(Error('conflict'))
          tx.abort()
          return
        }
        if (remove) store.delete(p.id)
        else store.put({ ...toRaw(p), revision: p.revision + 1 })
      }
    })
  }
  let tail = Promise.resolve()
  return {
    async list(): Promise<Project[]> {
      const db = await ready
      return new Promise((resolve, reject) => {
        const req = db.transaction('projects').objectStore('projects').getAll()
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(Error('storage'))
      })
    },
    save(p: Project, remove = false) {
      tail = tail.catch(() => {}).then(() => commit(p, remove))
      return tail
    },
    close() {
      void tail.finally(() => ready.then((db) => db.close())).catch(() => {})
    }
  }
}
