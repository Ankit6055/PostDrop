import { access, mode } from '../accounts/accounts'
import type { connections } from '../db/schema'
import { Refusal, report } from '../shared'
import { asker, Limited, part, some } from './ask'
import { gap, jobs } from './history'
import { glance as media } from './instagram'
import { keepStmt, restPause, version } from './kept'
import { glance as videos } from './youtube'
import type { Stats } from './statistics'

type Env = CloudflareBindings
type Account = typeof connections.$inferSelect
const day = 86400000
// Instagram says that a post isn't there, also when it may not be read. It's only
// asked about again after a day.
const lost = 'gone:'

// Runs with the cron, next to tasks that need calls too. So it's a few posts at
// a time, beginning with those that were left alone for longest.
export async function track(e: Env) {
  if (mode(e) !== 'live') return
  const now = Date.now()
  const { results } = await e.DB.prepare(
    `SELECT c.*,j.remote AS post,coalesce((SELECT max(at) FROM post_readings r WHERE r.account=c.id AND r.post=j.remote),0) AS last
 ${jobs} AND c.insights=1 AND c.provider!='linkedin' AND c.problem IS NULL AND j.due>?1-${7 * day} AND last<=?1-${gap('j.due')}
 AND NOT EXISTS(SELECT 1 FROM account_insights r WHERE r.account=c.id AND r.kind=?2 AND r.at>?3)
 AND NOT EXISTS(SELECT 1 FROM account_insights r WHERE r.account=c.id AND r.kind=?4||j.remote AND r.at>?1-${day})
 ORDER BY last LIMIT 40`,
  )
    .bind(now, version + 'rest', now - restPause, version + lost)
    .all<Account & { post: string }>()
  const accounts = Map.groupBy(results, (r) => r.id)
  const batch: { a: Account; posts: string[] }[] = []
  let left = 6
  for (const list of accounts.values()) {
    if (left <= 0) break
    const [a] = list
    // Instagram takes a call for each, and YouTube one for all of them.
    const posts = list
      .slice(0, a.provider === 'youtube' ? 40 : left)
      .map((r) => r.post)
    left -= a.provider === 'youtube' ? 2 : posts.length
    batch.push({ a, posts })
  }
  if (!batch.length) return
  // First, so one that fails can't hold up the others.
  await e.DB.batch(
    batch.map(({ a, posts }) =>
      saveStmt(e, a.id, now, new Map(posts.map((id) => [id, {}]))),
    ),
  )
  const writes: D1PreparedStatement[] = []
  await Promise.all(
    batch.map(async ({ a, posts }) => {
      try {
        const ask = asker(await access(e, a))
        if (a.provider === 'youtube') {
          writes.push(saveStmt(e, a.id, now, await videos(ask, posts)))
          return
        }
        const found = await some(ask, posts, (id) =>
          part(
            media(e, ask, id).catch((error) => {
              if (error instanceof Refusal && error.code === 'gone')
                writes.push(keepStmt(e, a, lost + id, {}))
              throw error
            }),
            {},
          ),
        )
        writes.push(
          saveStmt(
            e,
            a.id,
            now,
            new Map(posts.map((id, i) => [id, found[i] ?? {}])),
          ),
        )
        if (ask.gaps()?.limited) writes.push(keepStmt(e, a, 'rest', {}))
      } catch (error) {
        // YouTube's counters have an allowance that nothing else uses.
        if (error instanceof Limited && a.provider === 'instagram')
          writes.push(keepStmt(e, a, 'rest', {}))
        // Nothing is flagged. Opening Analytics tells what's wrong.
        report('track', error, { account: a.id })
      }
    }),
  )
  if (writes.length) await e.DB.batch(writes)
}
const saveStmt = (
  e: Env,
  account: string,
  at: number,
  found: Map<string, Stats>,
) =>
  e.DB.prepare(
    `INSERT INTO post_readings(account,post,at,views,likes,comments)
 SELECT c.id,json_extract(value,'$.id'),?,json_extract(value,'$.views'),json_extract(value,'$.likes'),json_extract(value,'$.comments')
 FROM json_each(?) JOIN connected_accounts c ON c.id=?
 WHERE true ON CONFLICT DO UPDATE SET views=excluded.views,likes=excluded.likes,comments=excluded.comments`,
  ).bind(
    at,
    JSON.stringify([...found].map(([id, stats]) => ({ id, ...stats }))),
    account,
  )
