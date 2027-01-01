import { lt } from 'drizzle-orm'
import { createDb } from '../db'
import { grants, verification } from '../db/schema'
import { report } from '../shared'
const most = 10
// Reserve orphans in the same statement that checks references. A saved draft
// must only acquire ready assets. Keep job history even after deleting bytes.
export const reserve = `UPDATE media_assets SET status='removing' WHERE id IN (
 SELECT a.id FROM media_assets a WHERE a.updated<? AND a.status!='removed'
 AND NOT EXISTS(SELECT 1 FROM posts WHERE deleted IS NULL AND (original=a.id OR alternate=a.id))
 AND NOT (a.fingerprint LIKE 'image:%' AND (
 EXISTS(SELECT 1 FROM posts p WHERE p.owner=a.owner AND p.deleted IS NULL AND instr(p.draft,a.id))
 OR EXISTS(SELECT 1 FROM publish_jobs j JOIN posts p ON p.id=j.post WHERE j.owner=a.owner AND p.deleted IS NULL AND j.status NOT IN ('published','canceled')
 AND a.id IN (json_extract(j.metadata,'$.cover.id'),json_extract(j.metadata,'$.thumbnail.id'),json_extract(j.metadata,'$.still.id')))))
 AND NOT EXISTS(SELECT 1 FROM publish_jobs j JOIN posts p ON p.id=j.post WHERE j.asset=a.id AND p.deleted IS NULL AND j.status NOT IN ('published','canceled'))
 ORDER BY a.updated LIMIT ${most}) RETURNING id,upload`
// Looking for an image takes reading its owner's drafts, so one that is in use
// is only looked for once a day. The rest of a full round keep their turn. The
// index leaves out removed files, and needs to be told that these are none.
export const inUse = `UPDATE media_assets SET updated=? WHERE updated<? AND status!='removed' AND status='ready' AND fingerprint LIKE 'image:%' AND changes()<${most}`
export async function cleanup(e: CloudflareBindings) {
  const db = createDb(e.DB)
  await db.batch([
    db.delete(grants).where(lt(grants.updated, Date.now() - 600000)),
    // Sign-ins that nobody finished. Better Auth only looks when one is finished.
    db.delete(verification).where(lt(verification.expiresAt, new Date())),
  ])
  await sweep(e)
}
export async function sweep(e: CloudflareBindings) {
  const now = Date.now(),
    old = now - 86400000
  const [rows] = await e.DB.batch<{ id: string; upload: string }>([
    e.DB.prepare(reserve).bind(old),
    e.DB.prepare(inUse).bind(now, old),
  ])
  if (!rows.results.length) return
  const writes: D1PreparedStatement[] = []
  await Promise.all(
    rows.results.map(async ({ id, upload }) => {
      try {
        if (!upload || (await e.MEDIA.head(id))) await e.MEDIA.delete(id)
        // An upload that can't be aborted has expired, or the bucket drops it
        // after 7 days.
        else
          await e.MEDIA.resumeMultipartUpload(id, upload)
            .abort()
            .catch((error) => report('abort', error, { asset: id }))
        writes.push(
          e.DB.prepare(
            "UPDATE media_assets SET status='removed',parts='{}' WHERE id=? AND status='removing'",
          ).bind(id),
        )
      } catch (error) {
        report('cleanup', error, { asset: id })
        // Delay retries so one that keeps failing can't starve the others.
        writes.push(
          e.DB.prepare('UPDATE media_assets SET updated=? WHERE id=?').bind(
            now,
            id,
          ),
        )
      }
    }),
  )
  await e.DB.batch(writes)
}
