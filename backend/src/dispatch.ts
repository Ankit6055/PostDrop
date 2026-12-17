import { mode } from './accounts'
type Env = CloudflareBindings
type Params = { id: string; version: number; due: number }
export async function start(e: Env, id: string, version: number, due: number) {
  const instance = id + '-v' + version
  try {
    await e.PUBLISH.create({ id: instance, params: { id, version, due } })
  } catch {
    // Only acknowledge a duplicate if the deterministic instance really exists.
    try {
      const state = await (await e.PUBLISH.get(instance)).status()
      if (
        !['running', 'queued', 'waiting', 'paused', 'complete'].includes(
          state.status,
        )
      )
        return
    } catch {
      return
    }
  }
  await e.DB.prepare(
    'UPDATE publish_jobs SET dispatched=? WHERE id=? AND version=?',
  )
    .bind(Date.now(), id, version)
    .run()
}
export async function recover(e: Env) {
  const rows = await e.DB.prepare(
    "SELECT id,version,due FROM publish_jobs WHERE status='scheduled' AND dispatched IS NULL AND mode=? ORDER BY due LIMIT 20",
  )
    .bind(mode(e))
    .all<Params>()
  for (const r of rows.results) await start(e, r.id, r.version, r.due)
}
