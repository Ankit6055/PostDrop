import { access, channel, detach, mode } from './accounts'
import type { connections } from './db/schema'

type Env = CloudflareBindings
const day = 86400000
// YouTube API data has to be deleted within 7 days of a disconnect and
// refreshed or deleted every 30 days. These limits leave time for retries.
const erase = `UPDATE publish_jobs SET external='',label='',remote=NULL,link=NULL,
 checkpoint=CASE checkpoint WHEN '{}' THEN '{}' ELSE '{"erased":true}' END,
 reason=CASE status WHEN 'scheduled' THEN 'YouTube was disconnected. Schedule this again.'
 WHEN 'attention' THEN 'YouTube was disconnected. Check YouTube before posting this again.' ELSE reason END,
 version=version+(status='scheduled'),
 status=CASE status WHEN 'scheduled' THEN 'canceled' ELSE status END
 WHERE provider='youtube' AND mode='live' AND external!='' AND detached<? AND status NOT IN ('uploading','processing')`

export async function retain(e: Env) {
  if (mode(e) !== 'live') return
  const now = Date.now()
  await refresh(e, now)
  await e.DB.batch([
    // Unconfirmed for three weeks: access was revoked or can't be verified.
    e.DB.prepare(
      "DELETE FROM connected_accounts WHERE provider='youtube' AND mode='live' AND coalesce(checked,updated)<?",
    ).bind(now - 21 * day),
    e.DB.prepare(detach + " WHERE provider='youtube' AND mode='live'").bind(
      now,
    ),
    e.DB.prepare(erase).bind(now - 6 * day),
  ])
}
async function refresh(e: Env, now: number) {
  const due = await e.DB.prepare(
    "SELECT * FROM connected_accounts WHERE provider='youtube' AND mode='live' AND problem IS NULL AND coalesce(checked,updated)<? ORDER BY coalesce(checked,updated) LIMIT 5",
  )
    .bind(now - 7 * day)
    .all<typeof connections.$inferSelect>()
  for (const a of due.results) {
    const flag = () =>
      e.DB.prepare(
        "UPDATE connected_accounts SET problem='reconnect' WHERE id=?",
      )
        .bind(a.id)
        .run()
    let token
    try {
      token = await access(e, a)
    } catch (error) {
      // Anything else is an outage, retried on the next run.
      if (error instanceof Error && error.message.startsWith('Reconnect'))
        await flag()
      continue
    }
    try {
      const current = await channel(token)
      if (current.external !== a.external) {
        await flag()
        continue
      }
      const missing = await missingVideos(e, a, token)
      await e.DB.batch([
        e.DB.prepare(
          'UPDATE connected_accounts SET label=?,checked=? WHERE id=?',
        ).bind(current.label, now, a.id),
        e.DB.prepare(
          "UPDATE publish_jobs SET label=? WHERE owner=? AND provider='youtube' AND mode='live' AND external=?",
        ).bind(current.label, a.owner, a.external),
        e.DB.prepare(
          'UPDATE publish_jobs SET remote=NULL,link=NULL WHERE id IN (SELECT value FROM json_each(?))',
        ).bind(JSON.stringify(missing)),
      ])
    } catch {
      // Retried on the next run.
    }
  }
}
// Jobs whose video no longer exists on YouTube.
async function missingVideos(
  e: Env,
  a: typeof connections.$inferSelect,
  token: string,
) {
  const { results } = await e.DB.prepare(
    "SELECT id,remote FROM publish_jobs WHERE owner=? AND provider='youtube' AND mode='live' AND external=? AND status='published' AND remote IS NOT NULL",
  )
    .bind(a.owner, a.external)
    .all<{ id: string; remote: string }>()
  const missing: string[] = []
  for (let i = 0; i < results.length; i += 50) {
    const rows = results.slice(i, i + 50)
    const r = await fetch(
      'https://www.googleapis.com/youtube/v3/videos?part=id&id=' +
        rows.map((j) => encodeURIComponent(j.remote)).join(','),
      { headers: { Authorization: 'Bearer ' + token }, redirect: 'manual' },
    )
    if (!r.ok) throw Error('YouTube unavailable')
    const { items = [] } = await r.json<{ items?: { id: string }[] }>()
    const found = new Set(items.map((v) => v.id))
    missing.push(...rows.filter((j) => !found.has(j.remote)).map((j) => j.id))
  }
  return missing
}
