import { access, channel, detach, mode } from './accounts'
import { eq } from 'drizzle-orm'
import { createDb } from '../db'
import { connections } from '../db/schema'
import { lostAccess, report } from '../shared'
import { kept } from '../insights/history'
import { reachKept } from '../insights/reach'
import { dayOf } from '../insights/statistics'

type Env = CloudflareBindings
const day = 86400000
const hour = 3600000
// YouTube API data has to be deleted within 7 days of a disconnect and
// refreshed or deleted every 30 days. These limits leave time for retries.
const erase = `UPDATE publish_jobs SET external='',label='',remote=NULL,link=NULL,
 checkpoint=CASE checkpoint WHEN '{}' THEN '{}' ELSE '{"erased":true}' END,
 reason=CASE status WHEN 'scheduled' THEN 'YouTube was disconnected. Schedule this again.'
 WHEN 'attention' THEN 'YouTube was disconnected. Check YouTube before posting this again.' ELSE reason END,
 fix=NULL,version=version+(status='scheduled'),
 status=CASE status WHEN 'scheduled' THEN 'canceled' ELSE status END
 WHERE provider='youtube' AND mode='live' AND external!='' AND detached<? AND status NOT IN ('uploading','processing')`

// Recovery only needs a checkpoint while its post is unresolved. New ones are
// cleared as posts end, which leaves what was stored before and what expired.
const tidy = `UPDATE publish_jobs SET checkpoint=CASE
 WHEN status IN ('published','failed') THEN '{}'
 WHEN status='canceled' THEN '{"erased":true}'
 ELSE json_remove(checkpoint,'$.session','$.at','$.last') END
 WHERE mode='live' AND provider='youtube' AND (
  (status IN ('published','failed','canceled') AND checkpoint NOT IN ('{}','{"erased":true}'))
  OR (status='attention' AND json_extract(checkpoint,'$.video') IS NOT NULL AND json_extract(checkpoint,'$.session') IS NOT NULL)
 )`
// YouTube forgets an unfinished upload long before this, so it can't continue.
const expire = `UPDATE publish_jobs SET checkpoint='{"erased":true}',fix=NULL,reason='YouTube never confirmed this post. Check YouTube before posting it again as a new post.'
 WHERE mode='live' AND provider='youtube' AND status='attention' AND json_extract(checkpoint,'$.session') IS NOT NULL AND updated<?`
const settled = `status IN ('published','attention','failed','canceled')`

export async function retain(e: Env) {
  if (mode(e) !== 'live') return
  const now = Date.now()
  // First, while old checkpoints can still name the videos it looks for.
  await refresh(e, now)
  await e.DB.batch([
    // Unconfirmed for three weeks: access was revoked or can't be verified.
    e.DB.prepare(
      "DELETE FROM connected_accounts WHERE provider='youtube' AND mode='live' AND coalesce(checked,updated)<?",
    ).bind(now - 21 * day),
    e.DB.prepare(detach + " AND provider='youtube' AND mode='live'").bind(now),
    e.DB.prepare(erase).bind(now - 6 * day),
    e.DB.prepare(tidy),
    e.DB.prepare(expire).bind(now - 28 * day),
    // Statistics nobody looked at for a week. They're read again when needed.
    e.DB.prepare('DELETE FROM account_insights WHERE at<?').bind(now - 7 * day),
    // LinkedIn allows 48 hours for what members did. An answer can hold numbers
    // that were a day old already, and this runs every five minutes.
    e.DB.prepare(
      "DELETE FROM account_insights WHERE at<? AND account IN (SELECT id FROM connected_accounts WHERE provider='linkedin')",
    ).bind(now - 0.9 * day),
    // Only today's count matters. A week of them helps when something is off.
    e.DB.prepare('DELETE FROM youtube_uploads WHERE day<?').bind(
      dayOf(now - 7 * day),
    ),
    e.DB.prepare('DELETE FROM youtube_quota WHERE day<?').bind(
      dayOf(now - 7 * day),
    ),
    e.DB.prepare('DELETE FROM post_readings WHERE at<?').bind(now - kept * day),
    e.DB.prepare('DELETE FROM reach_days WHERE day<?').bind(
      dayOf(now - reachKept * day),
    ),
  ])
}
// Failing accounts go to the back of the queue and are retried hourly.
async function refresh(e: Env, now: number) {
  const due = await e.DB.prepare(
    `UPDATE connected_accounts SET attempted=?1 WHERE id IN (
 SELECT id FROM connected_accounts WHERE provider='youtube' AND mode='live' AND problem IS NULL
 AND (expires=0 OR coalesce(checked,updated)<?2) AND coalesce(attempted,0)<?3 ORDER BY attempted LIMIT 5) RETURNING *`,
  )
    .bind(now, now - 7 * day, now - hour)
    .all<typeof connections.$inferSelect>()
  await Promise.all(
    due.results.map(async (a) => {
      const flag = () =>
        createDb(e.DB)
          .update(connections)
          .set({ problem: 'reconnect' })
          .where(eq(connections.id, a.id))
      let token
      try {
        token = await access(e, a)
      } catch (error) {
        // Anything else is an outage, retried on the next run.
        if (lostAccess(error)) await flag()
        else report('refresh', error, { account: a.id })
        return
      }
      try {
        const current = await channel(token)
        if (current.external !== a.external) {
          await flag()
          return
        }
        const missing = await missingVideos(e, a, token)
        const writes = [
          e.DB.prepare(
            'UPDATE connected_accounts SET label=?,checked=? WHERE id=?',
          ).bind(current.label, now, a.id),
        ]
        if (current.label !== a.label)
          writes.push(
            e.DB.prepare(
              "UPDATE publish_jobs SET label=? WHERE owner=? AND provider='youtube' AND mode='live' AND external=?",
            ).bind(current.label, a.owner, a.external),
          )
        if (missing.length)
          writes.push(
            e.DB.prepare(
              // One that was resumed meanwhile finds out by itself.
              `UPDATE publish_jobs SET remote=NULL,link=NULL,fix=NULL,checkpoint=CASE status WHEN 'published' THEN '{}' ELSE '{"erased":true}' END,
 reason=CASE status WHEN 'attention' THEN 'This video is no longer on YouTube. Create a new post to publish it again.' ELSE reason END
 WHERE ${settled} AND id IN (SELECT value FROM json_each(?))`,
            ).bind(JSON.stringify(missing)),
          )
        await e.DB.batch(writes)
      } catch (error) {
        report('refresh', error, { account: a.id })
      }
    }),
  )
}
// Jobs whose video no longer exists on YouTube.
async function missingVideos(
  e: Env,
  a: typeof connections.$inferSelect,
  token: string,
) {
  const { results } = await e.DB.prepare(
    `SELECT id,coalesce(remote,json_extract(checkpoint,'$.video')) AS remote FROM publish_jobs WHERE owner=? AND provider='youtube' AND mode='live' AND external=? AND ${settled}
 AND coalesce(remote,json_extract(checkpoint,'$.video')) IS NOT NULL`,
  )
    .bind(a.owner, a.external)
    .all<{ id: string; remote: string }>()
  if (!results.length) return []
  const chunks: { id: string; remote: string }[][] = []
  for (let i = 0; i < results.length; i += 50)
    chunks.push(results.slice(i, i + 50))
  const found = await Promise.all(
    chunks.map(async (rows) => {
      const r = await fetch(
        'https://www.googleapis.com/youtube/v3/videos?part=id&id=' +
          rows.map((j) => encodeURIComponent(j.remote)).join(','),
        {
          headers: { Authorization: 'Bearer ' + token },
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
        },
      )
      if (!r.ok) throw Error('YouTube unavailable')
      const { items = [] } = await r.json<{ items?: { id: string }[] }>()
      const present = new Set(items.map((v) => v.id))
      return rows.filter((j) => !present.has(j.remote)).map((j) => j.id)
    }),
  )
  return found.flat()
}
