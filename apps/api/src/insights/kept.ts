import { and, eq, inArray } from 'drizzle-orm'
import { createDb } from '../db'
import { insights, type connections } from '../db/schema'
import { daysIn, type Post, type Span } from './statistics'

// What the platforms answered, for as long as it stands.
type Env = CloudflareBindings
type Account = typeof connections.$inferSelect

// Answers from before their shape changed have another name, so nobody gets one.
export const version = 'v2:'
export async function recall(e: Env, a: Account, kind: string) {
  const kept = await createDb(e.DB)
    .select({ at: insights.at, data: insights.data })
    .from(insights)
    .where(and(eq(insights.account, a.id), eq(insights.kind, version + kind)))
    .get()
  return kept && { at: kept.at, data: JSON.parse(kept.data) }
}
export async function recallMany(e: Env, a: Account, kinds: string[]) {
  const rows = await createDb(e.DB)
    .select({ kind: insights.kind, at: insights.at, data: insights.data })
    .from(insights)
    .where(
      and(
        eq(insights.account, a.id),
        inArray(
          insights.kind,
          kinds.map((k) => version + k),
        ),
      ),
    )
  const out = new Map<string, { at: number; data: any }>()
  for (const r of rows)
    out.set(r.kind.slice(version.length), { at: r.at, data: JSON.parse(r.data) })
  return out
}
export const keepStmt = (
  e: Env,
  a: Account,
  kind: string,
  data: object,
  at = Date.now(),
) =>
  // The account may have been disconnected meanwhile.
  e.DB.prepare(
    `INSERT INTO account_insights(account,kind,at,data) SELECT id,?,?,? FROM connected_accounts WHERE id=?
 ON CONFLICT(account,kind) DO UPDATE SET at=excluded.at,data=excluded.data`,
  ).bind(version + kind, at, JSON.stringify(data), a.id)
export const keep = (
  e: Env,
  a: Account,
  kind: string,
  data: object,
  at = Date.now(),
) => keepStmt(e, a, kind, data, at).run()

// A platform that wants fewer calls gets none for this long.
export const restPause = 15 * 60000
export const rest = (e: Env, a: Account) => keep(e, a, 'rest', {})
export const resting = async (e: Env, a: Account) =>
  Date.now() - ((await recall(e, a, 'rest'))?.at ?? 0) < restPause

// Whether there's nothing in it, such as a list of days without any number.
const blank = (x: unknown) =>
  x === null || x === undefined || (Array.isArray(x) && x.every((v) => v === null))
const whole = (x: unknown): x is Record<string, any> =>
  typeof x === 'object' && x !== null && !Array.isArray(x)
// What a platform left out this time may still be known from the last time.
export function patched(now: any, had: any): any {
  if (blank(now)) return had ?? now
  // Such as one value for each day.
  if (Array.isArray(now) && Array.isArray(had) && now.length === had.length)
    return now.map((x, i) => x ?? had[i] ?? null)
  if (!whole(now) || !whole(had)) return now
  const names = new Set([...Object.keys(now), ...Object.keys(had)])
  return Object.fromEntries(
    [...names].map((name) => [name, patched(now[name], had[name])]),
  )
}
// The values of each day, moved to where those days are in another period.
type Daily = Record<string, (number | null)[]>
export function moved(had: Span & { daily: Daily }, to: Span): Daily {
  const place = new Map(daysIn(had).map((day, i) => [day, i]))
  const idx = daysIn(to).map((day) => place.get(day) ?? -1)
  const out: Daily = {}
  for (const [name, list] of Object.entries(had.daily)) {
    const shifted = idx.map((i) => (i >= 0 ? (list[i] ?? null) : null))
    if (!blank(shifted)) out[name] = shifted
  }
  return out
}
// `all` also brings back those that aren't there this time.
export function filled(posts: Post[], had: Post[] = [], all = false) {
  const before = new Map(had.map((p) => [p.id, p]))
  const ids = all ? new Set(posts.map((p) => p.id)) : null
  const out = posts.map((p) => {
    const old = before.get(p.id)
    return old
      ? {
          ...p,
          ...(!p.format && old.format && { format: old.format }),
          stats: patched(p.stats, old.stats),
        }
      : p
  })
  if (ids) for (const p of had) if (!ids.has(p.id)) out.push(p)
  return out
}
