import { endAccess, setAside } from './revoke'
import { check } from '../shared'

type Row = { id: string; upload: string; status: string }
// Erase everything a creator has stored. Every step can be repeated, so a
// failed attempt is finished by trying again.
export async function removeUser(e: CloudflareBindings, owner: string) {
  const db = e.DB
  const busy = `SELECT 1 FROM publish_jobs WHERE owner=? AND status IN ('uploading','processing')`
  const guarded = (sql: string) =>
    db.prepare(`${sql} AND NOT EXISTS(${busy})`).bind(owner, owner)
  // One transaction, so publishing can't start halfway through.
  const [active, assets] = await db.batch([
    db.prepare(busy).bind(owner),
    db
      .prepare(
        "SELECT id,upload,status FROM media_assets WHERE owner=? AND status!='removed'",
      )
      .bind(owner),
    guarded(
      'DELETE FROM publish_attempts WHERE job IN (SELECT id FROM publish_jobs WHERE owner=?)',
    ),
    guarded('DELETE FROM publish_jobs WHERE owner=?'),
    guarded('DELETE FROM posts WHERE owner=?'),
    ...(['connected_accounts', 'oauth_grants'] as const).map((table) =>
      setAside(db, table, `owner=? AND NOT EXISTS(${busy})`, owner, owner),
    ),
    guarded('DELETE FROM connected_accounts WHERE owner=?'),
    guarded('DELETE FROM oauth_grants WHERE owner=?'),
    guarded("UPDATE media_assets SET status='removing',updated=0 WHERE owner=?"),
  ])
  check(
    !active.results.length,
    'A post is being published. Wait for it to finish, then try again.',
    409,
  )
  // What Google doesn't confirm now is tried again without the account.
  const rows = assets.results as Row[]
  const ops: Promise<unknown>[] = [endAccess(e, owner)]
  for (let i = 0; i < rows.length; i += 1000)
    ops.push(e.MEDIA.delete(rows.slice(i, i + 1000).map((a) => a.id)))
  for (const a of rows)
    if (a.upload && a.status !== 'ready' && a.status !== 'invalid')
      // The bucket drops unfinished uploads after 7 days if this fails.
      ops.push(
        e.MEDIA.resumeMultipartUpload(a.id, a.upload)
          .abort()
          .catch(() => {}),
      )
  await Promise.all(ops)
  // Sessions and sign-in tokens go with the user. A video added meanwhile
  // makes this fail instead of being left behind.
  await db.batch([
    db
      .prepare("DELETE FROM media_assets WHERE owner=? AND status IN ('removing','removed')")
      .bind(owner),
    // What was used today still counts for everyone together.
    db
      .prepare(
        `INSERT INTO youtube_quota(day,owner,used) SELECT day,'',used FROM youtube_quota WHERE owner=?
 ON CONFLICT DO UPDATE SET used=used+excluded.used`,
      )
      .bind(owner),
    db.prepare('DELETE FROM youtube_quota WHERE owner=?').bind(owner),
    db
      .prepare(
        `INSERT INTO assistant_days(day,owner,used) SELECT day,'',used FROM assistant_days WHERE owner=?
 ON CONFLICT DO UPDATE SET used=used+excluded.used`,
      )
      .bind(owner),
    db.prepare('DELETE FROM assistant_days WHERE owner=?').bind(owner),
    db.prepare('DELETE FROM memories WHERE owner=?').bind(owner),
    db.prepare('DELETE FROM user WHERE id=?').bind(owner),
  ])
}
