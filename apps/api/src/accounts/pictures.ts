import type { Hono } from 'hono'
import { and, eq } from 'drizzle-orm'
import type { AppEnv } from '../index'
import { createDb } from '../db'
import { connections, insights } from '../db/schema'
import { lostAccess, report } from '../shared'
import { spend } from '../videos/quota'
import { headersFor } from '../linkedin'
import { access, graph, mode } from './accounts'

type Env = CloudflareBindings
type Account = typeof connections.$inferSelect
const linkedinPicture =
  'me?projection=(id,profilePicture(displayImage~digitalmediaAsset:playableStreams))'
function address(e: Env, a: Account) {
  if (a.provider === 'instagram')
    return `${graph(e)}/${encodeURIComponent(a.external)}?fields=profile_picture_url`
  if (a.provider === 'linkedin')
    // As in `member`: an app that reads statistics has no other way.
    return 'https://api.linkedin.com/v2/' + (a.insights ? linkedinPicture : 'userinfo')
  return (
    'https://www.googleapis.com/youtube/v3/channels?part=snippet&id=' +
    encodeURIComponent(a.external)
  )
}
// The links Instagram gives stop working after a while.
const fresh = 86400000
// How long a platform that didn't answer is left alone.
const rest = 3600000

async function read(e: Env, a: Account): Promise<string> {
  const token = await access(e, a)
  const r = await fetch(
    address(e, a),
    {
      headers: {
        Authorization: 'Bearer ' + token,
        ...(a.provider === 'linkedin' && headersFor(e)),
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    },
  )
  if (!r.ok) throw Error('HTTP ' + r.status)
  const answer = await r.json<any>()
  const sizes = answer.items?.[0]?.snippet?.thumbnails
  const url =
    answer.profile_picture_url ??
    answer.picture ??
    answer.profilePicture?.['displayImage~']?.elements?.[0]?.identifiers?.[0]
      ?.identifier ??
    sizes?.default?.url ?? sizes?.medium?.url
  return typeof url === 'string' && url.startsWith('https://') ? url : ''
}

// Kept with the account's statistics, so it goes when they do. Only the link is
// kept, and an account without a picture is left out.
export function pictureRoutes(app: Hono<AppEnv>) {
  app.get('/api/pictures', async (c) => {
    const e = c.env
    if (mode(e) === 'demo') return c.json({})
    const list = await createDb(e.DB)
      .select({ account: connections, at: insights.at, data: insights.data })
      .from(connections)
      .leftJoin(
        insights,
        and(eq(insights.account, connections.id), eq(insights.kind, 'picture')),
      )
      .where(
        and(eq(connections.owner, c.var.user.id), eq(connections.mode, mode(e))),
      )
    const now = Date.now()
    const due = (a: Account, at: number | null) =>
      !a.problem && !(at && now - at < fresh)
    const may =
      list.some((x) => due(x.account, x.at)) &&
      (!e.LIMITER ||
        (await e.LIMITER.limit({ key: 'insights ' + c.var.user.id })).success)
    const writes: D1PreparedStatement[] = []
    const found = await Promise.all(
      list.map(async ({ account: a, at, data }) => {
        const old: string = data ? JSON.parse(data) : ''
        if (!may || !due(a, at)) return [a.id, old]
        // The account may have been disconnected meanwhile.
        const keep = (url: string, stamp: number) =>
          writes.push(
            e.DB.prepare(
              `INSERT INTO account_insights(account,kind,at,data) SELECT id,'picture',?,? FROM connected_accounts WHERE id=?
 ON CONFLICT(account,kind) DO UPDATE SET at=excluded.at,data=excluded.data`,
            ).bind(stamp, JSON.stringify(url), a.id),
          )
        try {
          if (a.provider === 'youtube') await spend(e, a.owner, 1)
          const url = await read(e, a)
          keep(url, Date.now())
          return [a.id, url]
        } catch (error) {
          // Nothing depends on a picture, so nobody has to hear about it.
          if (!lostAccess(error)) report('picture', error, { account: a.id })
          keep(old, Date.now() - fresh + rest)
          return [a.id, old]
        }
      }),
    )
    if (writes.length) await e.DB.batch(writes)
    return c.json(Object.fromEntries(found.filter(([, url]) => url)))
  })
}
