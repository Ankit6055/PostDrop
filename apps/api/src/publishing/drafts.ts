import type { Hono } from 'hono'
import { and, desc, eq, isNull } from 'drizzle-orm'
import type { AppEnv } from '../index'
import { mode, provider, type Provider } from '../accounts/accounts'
import { createDb } from '../db'
import { assets, posts } from '../db/schema'
import { contentFor, coverOf, type Content, type Draft } from '../media/media'
import { reelDefaults, shortDefaults } from './text'

function sameList(a: string[], b: string[]) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

// Compares only what this platform publishes.
export function same(p: string, a: Content, b: Content) {
  if (coverOf(p, a) !== coverOf(p, b)) return false
  if (p === 'instagram') {
    if ((a.alternate || a.original) !== (b.alternate || b.original)) return false
    if (a.caption !== b.caption) return false
    const ar = a.reel,
      br = b.reel
    return (
      (ar?.trial ?? reelDefaults.trial) === (br?.trial ?? reelDefaults.trial) &&
      (ar?.feed ?? reelDefaults.feed) === (br?.feed ?? reelDefaults.feed) &&
      (ar?.ai ?? reelDefaults.ai) === (br?.ai ?? reelDefaults.ai) &&
      sameList(
        ar?.collaborators ?? reelDefaults.collaborators,
        br?.collaborators ?? reelDefaults.collaborators,
      )
    )
  }
  if (p === 'linkedin')
    return (
      a.original === b.original &&
      (a.commentary ?? '') === (b.commentary ?? '') &&
      (a.viewers ?? 'public') === (b.viewers ?? 'public')
    )
  if (
    a.original !== b.original ||
    a.title !== b.title ||
    a.description !== b.description ||
    a.privacy !== b.privacy ||
    a.audience !== b.audience
  )
    return false
  const as = a.short,
    bs = b.short
  return (
    (as?.ai ?? shortDefaults.ai) === (bs?.ai ?? shortDefaults.ai) &&
    (as?.paid ?? shortDefaults.paid) === (bs?.paid ?? shortDefaults.paid) &&
    (as?.partner ?? shortDefaults.partner) ===
      (bs?.partner ?? shortDefaults.partner) &&
    sameList(as?.tags ?? shortDefaults.tags, bs?.tags ?? shortDefaults.tags)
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
  const published: Provider[] = []
  let partly = false
  let anyGot = false
  let allDone = true
  for (const p of provider.options) {
    if (!d[p]) continue
    const picks = (d.channels ?? []).filter((c) => c.provider === p)
    const pickIds = new Set(picks.map((c) => c.id))
    const got: Sent[] = []
    const gotIds = new Set<string>()
    for (const j of sent) {
      if (j.provider !== p) continue
      if (!j.account || pickIds.has(j.account)) {
        got.push(j)
        if (j.account) gotIds.add(j.account)
      }
    }
    const aimed = picks.length > 0 || got.length > 0
    // An account that's gone can't be told by its ID, so it's counted.
    const full =
      got.length >= Math.max(1, picks.length) &&
      picks.every((c) => !connected.has(c.id) || gotIds.has(c.id))
    if (full) published.push(p)
    else if (got.length > 0) partly = true
    if (got.length > 0) anyGot = true
    if (
      aimed &&
      (!full ||
        !got.every(
          (j) =>
            !j.account ||
            same(p, JSON.parse(j.metadata), contentFor(d, j.account)),
        ))
    )
      allDone = false
  }
  return {
    published,
    // Some accounts of a platform have it, and others don't.
    partly,
    done: anyGot && allDone,
  }
}

export function draftRoutes(app: Hono<AppEnv>) {
  app.get('/api/posts', async (c) => {
    const owner = c.var.user.id,
      m = mode(c.env),
      db = createDb(c.env.DB)
    const [rows, [accounts, sentRows]] = await Promise.all([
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
      c.env.DB.batch([
        c.env.DB.prepare(
          'SELECT id FROM connected_accounts WHERE owner=? AND mode=?',
        ).bind(owner, m),
        c.env.DB.prepare(
          `SELECT j.post,j.provider,j.metadata,c.id AS account FROM publish_jobs j JOIN posts p ON p.id=j.post
 LEFT JOIN connected_accounts c ON c.owner=j.owner AND c.provider=j.provider AND c.mode=j.mode AND c.external=j.external
 WHERE j.owner=? AND j.mode=? AND j.status='published' AND p.deleted IS NULL`,
        ).bind(owner, m),
      ]),
    ])
    const connected = new Set(
      (accounts.results as { id: string }[]).map((a) => a.id),
    )
    const sent = Map.groupBy(sentRows.results as Sent[], (j) => j.post)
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
