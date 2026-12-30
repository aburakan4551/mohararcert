// Runs the platform's own approval engine on the server, over one stored document.
// The browser gets the answers of this engine and nothing else.
import { memory } from './storage-shim.mjs'
import { localProvider } from '../../src/services/providers/local.provider.js'
import { getStore } from '@netlify/blobs'
import { initialEntries } from './trial-data.mjs'

const PREFIX = 'mohararcert_db_'
const DOCUMENT = 'database-v1'
const MAX_TRIES = 8

const store = () => getStore({ name: 'managers-trial', consistency: 'strong' })

const loadInto = (entries) => {
  memory.clear()
  for (const [key, value] of Object.entries(entries)) memory.set(key, value)
}
const snapshot = () => Object.fromEntries([...memory].filter(([key]) => key !== `${PREFIX}users`))
const firstEntries = () => Object.fromEntries(Object.entries(initialEntries()).map(([key, value]) => [PREFIX + key, JSON.stringify(value)]))

// One request at a time in this process: they share the engine's memory
let queue = Promise.resolve()
const alone = (task) => {
  const run = queue.then(task, task)
  queue = run.catch(() => {})
  return run
}

/**
 * Runs action(engine) as `user` and saves what it changed. If someone else saved meanwhile, the
 * action is repeated on the newer data, so no approval is lost or applied to an outdated stage.
 */
export const withEngine = (user, users, action) => alone(async () => {
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const stored = await store().getWithMetadata(DOCUMENT, { type: 'json' })
    loadInto(stored?.data || firstEntries())
    memory.set(`${PREFIX}users`, JSON.stringify(users))
    if (user) sessionStorage.setItem('current_user_session', JSON.stringify(user))
    else sessionStorage.removeItem('current_user_session')
    localProvider.__triggerMigration()

    const before = snapshot()
    let result, failure
    try {
      result = await action(localProvider)
    } catch (error) {
      failure = error
      // Nothing of a refused action is kept, except its entry in the audit log
      const log = memory.get(`${PREFIX}audit_logs`)
      loadInto(before)
      if (log) memory.set(`${PREFIX}audit_logs`, log)
    }

    const after = snapshot()
    const text = JSON.stringify(after)
    if (stored && text === JSON.stringify(stored.data)) {
      if (failure) throw failure
      return result
    }
    const { modified } = await store().set(DOCUMENT, text, stored ? { onlyIfMatch: stored.etag } : { onlyIfNew: true })
    if (modified) {
      if (failure) throw failure
      return result
    }
    await new Promise(resolve => setTimeout(resolve, 40 + Math.random() * 120 * (attempt + 1)))
  }
  throw new Error('الخادم مشغول بعمليات أخرى. حاول من جديد.')
})
