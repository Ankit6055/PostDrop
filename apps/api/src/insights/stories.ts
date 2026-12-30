import { access, mode } from '../accounts/accounts'
import type { connections } from '../db/schema'
import { report } from '../shared'
import { asker, Limited } from './ask'
import { stories } from './instagram'
import { filled, keep, recall, rest, resting, version } from './kept'
import type { Post } from './statistics'

// Instagram forgets a story's numbers once it ends, after a day. So PostDrop
// keeps the last ones it read.
type Env = CloudflareBindings
type Account = typeof connections.$inferSelect
const hour = 3600000
// With the week that answers are kept after the last look, that's 28 days.
const kept = 21 * 24 * hour
export async function remember(e: Env, a: Account, posts: Post[]) {
  const had: Post[] = (await recall(e, a, 'stories:kept'))?.data.posts ?? []
  const ids = new Set(posts.map((p) => p.id))
  const all = [...filled(posts, had), ...had.filter((p) => !ids.has(p.id))]
    .filter((p) => p.at > Date.now() - kept)
    .sort((x, y) => y.at - x.at)
    .slice(0, 100)
  await keep(e, a, 'stories:kept', { posts: all })
  return all
}

// Runs with the cron, for accounts whose statistics somebody looked at in the
// last week. One at a time, and only a few stories, since other tasks need calls
// too: those nobody has read yet, and then those that end next.
const gap = 3 * hour
const atOnce = 5
export async function gather(e: Env) {
  if (mode(e) !== 'live') return
  const now = Date.now()
  const a = await e.DB.prepare(
    `SELECT c.* FROM connected_accounts c
 JOIN account_insights seen ON seen.account=c.id AND seen.kind=?1
 LEFT JOIN account_insights tried ON tried.account=c.id AND tried.kind=?2
 WHERE c.provider='instagram' AND c.mode='live' AND c.insights=1 AND c.problem IS NULL
 AND seen.at>?3 AND coalesce(tried.at,0)<=?4 ORDER BY tried.at LIMIT 1`,
  )
    .bind(
      version + 'latest',
      version + 'stories:tried',
      now - 7 * 24 * hour,
      now - gap,
    )
    .first<Account>()
  if (!a) return
  // First, so one that fails can't hold up the others.
  await keep(e, a, 'stories:tried', {})
  if (await resting(e, a)) return
  try {
    const had: Post[] = (await recall(e, a, 'stories:kept'))?.data.posts ?? []
    const read = new Set(had.map((p) => p.id))
    let unread = 0
    const ask = asker(await access(e, a))
    const { posts } = await stories(e, a, ask, (up) => {
      const [old, fresh] = [true, false].map((known) =>
        up.toReversed().filter((m) => read.has(String(m.id)) === known),
      )
      unread = fresh.length
      return [...fresh, ...old].slice(0, atOnce)
    })
    if (posts.length) await remember(e, a, posts)
    if (ask.gaps()?.limited) await rest(e, a)
    // Some are left, so it's this account's turn again, after the others.
    else if (unread > atOnce) await keep(e, a, 'stories:tried', {}, now - gap)
  } catch (error) {
    if (error instanceof Limited) await rest(e, a)
    // Nothing is flagged. Opening Analytics tells what's wrong.
    report('stories', error, { account: a.id })
  }
}
