import { and, eq } from 'drizzle-orm'
import { createDb } from '../db'
import { jobs } from '../db/schema'
import { mode } from '../accounts/accounts'
import { report } from '../shared'
import type { Params } from './run'
type Env = CloudflareBindings
export async function start(e: Env, id: string, version: number, due: number) {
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
      if (['errored', 'terminated', 'complete'].includes(state.status))
        await existing.restart()
      else if (
        !['running', 'queued', 'waiting', 'paused'].includes(state.status)
      )
        return
    } catch (error) {
      report('dispatch', error, { job: id, version })
      return
    }
  }
  await createDb(e.DB)
    .update(jobs)
    .set({ dispatched: Date.now() })
    .where(and(eq(jobs.id, id), eq(jobs.version, version)))
}
export async function recover(e: Env) {
  // Also revisit overdue jobs that stopped reporting progress.
  const stale = Date.now() - 600000
  const rows = await e.DB.prepare(
    `SELECT id,version,due FROM publish_jobs WHERE mode=? AND ((status='scheduled' AND dispatched IS NULL)
 OR (status IN ('scheduled','uploading','processing') AND due<? AND updated<? AND coalesce(dispatched,0)<?)) ORDER BY due LIMIT 20`,
  )
    .bind(mode(e), stale, stale, stale)
    .all<Params>()
  for (const r of rows.results) await start(e, r.id, r.version, r.due)
}
