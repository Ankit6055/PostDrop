import type { Hono } from 'hono'
import { and, desc, eq, isNull } from 'drizzle-orm'
import type { AppEnv } from '../index'
import { mode } from '../accounts/accounts'
import { createDb } from '../db'
import { assets, connections, posts } from '../db/schema'
import { contentFor, coverOf, type Content, type Draft } from '../media/media'
import { reelDefaults, shortDefaults } from './text'

// Compares only what this platform publishes.
export function same(p: string, a: Content, b: Content) {
  const parts = (d: Content) =>
    p === 'instagram'
      ? [d.alternate || d.original, d.caption, { ...reelDefaults, ...d.reel }]
      : [
          d.original,
          d.title,
          d.description,
          d.privacy,
          d.audience,
          { ...shortDefaults, ...d.short },
        ]
  return (
    coverOf(p, a) === coverOf(p, b) &&
    JSON.stringify(parts(a)) === JSON.stringify(parts(b))
  )
}

type Sent = {
  post: string
  provider: string
  metadata: string
  // Missing when the account it went to is no longer connected.
  account: string | null
}
// Where a draft was published. It's done once every account it goes to has it,
// as it is now: changes made since would otherwise be out of sight. Once it's out
// somewhere, a platform it has no account for isn't waited for.
export function outcome(d: Draft, sent: Sent[], connected: Set<string>) {
  const goals = (['instagram', 'youtube'] as const)
    .filter((p) => d[p])
    .map((p) => {
      const picks = (d.channels ?? []).filter((c) => c.provider === p)
      const got = sent.filter(
        (j) =>
          j.provider === p &&
          (!j.account || picks.some((c) => c.id === j.account)),
      )
      return {
        p,
        got,
        aimed: picks.length > 0 || got.length > 0,
        // An account that's gone can't be told by its ID, so it's counted.
        full:
          got.length >= Math.max(1, picks.length) &&
          picks.every(
            (c) => !connected.has(c.id) || got.some((j) => j.account === c.id),
          ),
      }
    })
  return {
    published: goals.filter((g) => g.full).map((g) => g.p),
    // Some accounts of a platform have it, and others don't.
    partly: goals.some((g) => !g.full && g.got.length > 0),
    done:
      goals.some((g) => g.got.length > 0) &&
      goals.every(
        (g) =>
          !g.aimed ||
          (g.full &&
            g.got.every(
              (j) =>
                !j.account ||
                same(g.p, JSON.parse(j.metadata), contentFor(d, j.account)),
            )),
      ),
  }
}

export function draftRoutes(app: Hono<AppEnv>) {
  app.get('/api/posts', async (c) => {
    const owner = c.var.user.id,
      db = createDb(c.env.DB)
    const [rows, accounts, { results }] = await Promise.all([
      db
        .select({
          id: posts.id,
          updated: posts.updated,
          draft: posts.draft,
          name: assets.name,
        })
        .from(posts)
        .innerJoin(assets, eq(posts.original, assets.id))
        .where(and(eq(posts.owner, owner), isNull(posts.deleted)))
        .orderBy(desc(posts.updated)),
      db
        .select({ id: connections.id })
        .from(connections)
        .where(
          and(eq(connections.owner, owner), eq(connections.mode, mode(c.env))),
        ),
      c.env.DB.prepare(
        `SELECT j.post,j.provider,j.metadata,c.id AS account FROM publish_jobs j JOIN posts p ON p.id=j.post
 LEFT JOIN connected_accounts c ON c.owner=j.owner AND c.provider=j.provider AND c.mode=j.mode AND c.external=j.external
 WHERE j.owner=? AND j.mode=? AND j.status='published' AND p.deleted IS NULL`,
      )
        .bind(owner, mode(c.env))
        .all<Sent>(),
    ])
    const connected = new Set(accounts.map((a) => a.id))
    const sent = Map.groupBy(results, (j) => j.post)
    return c.json(
      rows.map((r) => {
        const draft: Draft = JSON.parse(r.draft)
        return {
          ...r,
          draft,
          ...outcome(draft, sent.get(r.id) ?? [], connected),
        }
      }),
    )
  })
}
