import { unseal } from './accounts'
import { eq, lt, or } from 'drizzle-orm'
import { createDb } from '../db'
import { revocations } from '../db/schema'
import { report } from '../shared'

type Env = CloudflareBindings
type Row = typeof revocations.$inferSelect
// 'ended' once Google confirmed it, 'retrying' while it can't be reached, and
// 'unknown' if the stored token can't be read, so only the creator can do it.
export type Ending = 'ended' | 'retrying' | 'unknown'
const day = 86400000

// Copies YouTube tokens aside, to run in the transaction that deletes them.
// Until Google confirms, this copy is the only way to end its consent.
export const setAside = (
  db: D1Database,
  table: 'connected_accounts' | 'oauth_grants',
  where: string,
  ...args: unknown[]
) =>
  db
    .prepare(
      `INSERT INTO revocations(id,owner,external,secret,created)
 SELECT lower(hex(randomblob(16))),owner,external,secret,? FROM ${table} WHERE provider='youtube' AND mode='live' AND secret!='' AND ${where}`,
    )
    .bind(Date.now(), ...args)

async function tell(e: Env, r: Row): Promise<Ending> {
  let token
  try {
    token = await unseal(e, 'youtube' + r.external, r.secret)
  } catch (error) {
    report('revoke', error, { revocation: r.id })
    // Without a key this is a setup problem, which can still be repaired.
    return e.TOKEN_KEY ? 'unknown' : 'retrying'
  }
  try {
    const answer = await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      // The refresh token stands for the whole consent.
      body: new URLSearchParams({ token: token.refresh ?? token.access }),
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    })
    if (answer.ok) return 'ended'
    const { error } =
      (await answer.json<{ error?: string }>().catch(() => null)) ?? {}
    // Already ended, in Google's settings or by a try whose answer was lost.
    if (answer.status === 400 && error === 'invalid_token') return 'ended'
    report('revoke', 'HTTP ' + answer.status, { revocation: r.id })
  } catch (error) {
    report('revoke', error, { revocation: r.id })
  }
  return 'retrying'
}
async function finish(e: Env, rows: Row[]): Promise<Ending> {
  if (!rows.length) return 'ended'
  const outcomes = await Promise.all(rows.map((r) => tell(e, r)))
  let worst: Ending = 'ended'
  const now = Date.now()
  const others = `provider='youtube' AND mode='live' AND (owner=? OR external=?)`
  const writes: D1PreparedStatement[] = []
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i],
      ending = outcomes[i]
    if (ending === 'retrying') {
      worst = ending
      writes.push(
        e.DB.prepare('UPDATE revocations SET attempted=? WHERE id=?').bind(
          now,
          r.id,
        ),
      )
      continue
    }
    if (ending === 'unknown' && worst === 'ended') worst = ending
    writes.push(
      e.DB.prepare('DELETE FROM revocations WHERE id=?').bind(r.id),
      // Google ends all of PostDrop's access for the Google account at once.
      // Channels that used the same one can't be told apart, so each has to
      // renew its access next, which leaves unrelated ones as they were.
      e.DB.prepare(
        `UPDATE connected_accounts SET expires=0,attempted=NULL WHERE ${others}`,
      ).bind(r.owner, r.external),
      e.DB.prepare(
        `UPDATE oauth_grants SET expires=0 WHERE stage='preview' AND ${others}`,
      ).bind(r.owner, r.external),
    )
  }
  await e.DB.batch(writes)
  return worst
}
const waiting = (e: Env, owner: string, external: string) =>
  createDb(e.DB)
    .select()
    .from(revocations)
    .where(
      external
        ? or(eq(revocations.owner, owner), eq(revocations.external, external))
        : eq(revocations.owner, owner),
    )
// Ends what a creator gave up. Never throws, since the cron tries again.
export async function endAccess(e: Env, owner: string): Promise<Ending> {
  try {
    return await finish(e, await waiting(e, owner, ''))
  } catch (error) {
    report('revoke', error)
    return 'retrying'
  }
}
// Whether an earlier ending is still open, which would also end a new consent.
export async function stillEnding(e: Env, owner: string, external = '') {
  const rows = await waiting(e, owner, external)
  if (!rows.length) return false
  const after = await finish(e, rows)
  // A consent given before that was ended with it.
  return !!external || after === 'retrying'
}
export async function revoke(e: Env) {
  const db = createDb(e.DB)
  const old = await db
    .delete(revocations)
    // YouTube data has to be gone within 7 days, and a token is part of it.
    .where(lt(revocations.created, Date.now() - 6 * day))
    .returning({ id: revocations.id })
  for (const { id } of old)
    report('revoke', 'Gave up', { revocation: id })
  await finish(
    e,
    await db.select().from(revocations).orderBy(revocations.attempted).limit(20),
  )
}
