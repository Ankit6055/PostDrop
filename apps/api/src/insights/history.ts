import { and, asc, eq, gte } from 'drizzle-orm'
import { createDb } from '../db'
import { readings as table, type connections } from '../db/schema'
import type { Post, Reading } from './statistics'

// How posts grow. The platforms only tell how much there is now, so PostDrop
// keeps what it reads: whenever somebody looks, and by itself for what was
// published here.
type Env = CloudflareBindings
type Account = typeof connections.$inferSelect
const minute = 60000
const day = 86400000
// YouTube data has to be refreshed or deleted within 30 days.
export const kept = 28
// Most of it happens in the first two days, so those are looked at more often.
export const gap = (at: string) =>
  `CASE WHEN ${at}>?1-${2 * day} THEN ${29 * minute} ELSE ${6 * 60 * minute} END`

export async function record(e: Env, a: Account, posts: Post[]) {
  const now = Date.now(),
    cutoff = now - kept * day
  const rows: Record<string, unknown>[] = []
  for (const p of posts)
    if (
      p.kind !== 'story' &&
      p.at > cutoff &&
      typeof p.stats.views === 'number'
    )
      rows.push({ id: p.id, at: p.at, ...p.stats })
  if (!rows.length) return
  await e.DB.prepare(
    // The account may have been disconnected meanwhile.
    `INSERT OR IGNORE INTO post_readings(account,post,at,views,likes,comments)
 SELECT c.id,json_extract(value,'$.id'),?1,json_extract(value,'$.views'),json_extract(value,'$.likes'),json_extract(value,'$.comments')
 FROM json_each(?2) JOIN connected_accounts c ON c.id=?3
 WHERE NOT EXISTS(SELECT 1 FROM post_readings r WHERE r.account=c.id AND r.post=json_extract(value,'$.id')
  AND r.views IS NOT NULL AND r.at>?1-${gap("json_extract(value,'$.at')")})`,
  )
    .bind(now, JSON.stringify(rows), a.id)
    .run()
}
export const readings = (
  e: Env,
  account: string,
  post: string,
): Promise<Reading[]> =>
  createDb(e.DB)
    .select({
      at: table.at,
      views: table.views,
      likes: table.likes,
      comments: table.comments,
    })
    .from(table)
    .where(
      and(
        eq(table.account, account),
        eq(table.post, post),
        gte(table.at, Date.now() - kept * day),
        // Without one, it only says that somebody tried.
        gte(table.views, 0),
      ),
    )
    .orderBy(asc(table.at))

export const jobs = `FROM publish_jobs j JOIN connected_accounts c
 ON c.owner=j.owner AND c.provider=j.provider AND c.mode=j.mode AND c.external=j.external
 WHERE j.status='published' AND j.remote IS NOT NULL AND j.mode='live'`
// What was published here on an account since a moment.
export async function published(e: Env, a: Account, since: number) {
  const { results } = await e.DB.prepare(
    `SELECT remote FROM publish_jobs
 WHERE owner=? AND mode='live' AND provider=? AND external=? AND status='published' AND remote IS NOT NULL AND due>=?
 ORDER BY due DESC LIMIT 10`,
  )
    .bind(a.owner, a.provider, a.external, since)
    .all<{ remote: string }>()
  return results.map((r) => r.remote)
}
