import { mode } from '../accounts/accounts'
import { report } from '../shared'
import type { Params } from './run'
type Env = CloudflareBindings
const restartStates = new Set(['errored', 'terminated', 'complete'])
const liveStates = new Set(['running', 'queued', 'waiting', 'paused'])

async function dispatchOne(e: Env, id: string, version: number, due: number) {
  const instance = id + '-v' + version
  try {
    await e.PUBLISH.create({ id: instance, params: { id, version, due } })
  } catch {
    // Only acknowledge a duplicate if the deterministic instance really exists.
    try {
      const existing = await e.PUBLISH.get(instance)
      const state = await existing.status()
      // Claims and checkpoints are durable, so a crashed run can start over, as
      // can one that ended while its job was still open.
      if (restartStates.has(state.status)) await existing.restart()
      else if (!liveStates.has(state.status)) return false
    } catch (error) {
      report('dispatch', error, { job: id, version })
      return false
    }
  }
  return true
}
export async function start(e: Env, id: string, version: number, due: number) {
  if (!(await dispatchOne(e, id, version, due))) return
  await e.DB.prepare(
    'UPDATE publish_jobs SET dispatched=? WHERE id=? AND version=?',
  )
    .bind(Date.now(), id, version)
    .run()
}
export async function recover(e: Env) {
  // Also revisit overdue jobs that stopped reporting progress.
  const stale = Date.now() - 600000
  const rows = await e.DB.prepare(
    `SELECT id,version,due FROM publish_jobs WHERE mode=? AND status IN ('scheduled','uploading','processing') AND ((status='scheduled' AND dispatched IS NULL)
 OR (due<? AND updated<? AND coalesce(dispatched,0)<?)) ORDER BY due LIMIT 20`,
  )
    .bind(mode(e), stale, stale, stale)
    .all<Params>()
  if (!rows.results.length) return
  const ok = await Promise.all(
    rows.results.map((r) => dispatchOne(e, r.id, r.version, r.due)),
  )
  const now = Date.now()
  const writes: D1PreparedStatement[] = []
  for (let i = 0; i < rows.results.length; i++) {
    if (!ok[i]) continue
    const r = rows.results[i]
    writes.push(
      e.DB.prepare(
        'UPDATE publish_jobs SET dispatched=? WHERE id=? AND version=?',
      ).bind(now, r.id, r.version),
    )
  }
  if (!writes.length) return
  if (writes.length === 1) await writes[0].run()
  else await e.DB.batch(writes)
}
