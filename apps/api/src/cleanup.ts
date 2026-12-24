import { report } from './shared'
// Reserve orphans in the same statement that checks references. A saved draft
// must only acquire ready assets. Keep job history even after deleting bytes.
export const reserve = `UPDATE media_assets SET status='removing' WHERE id IN (
 SELECT a.id FROM media_assets a WHERE a.updated<? AND a.status!='removed'
 AND NOT EXISTS(SELECT 1 FROM posts WHERE deleted IS NULL AND (original=a.id OR alternate=a.id))
 AND NOT (a.fingerprint LIKE 'image:%' AND (
 EXISTS(SELECT 1 FROM posts p WHERE p.owner=a.owner AND p.deleted IS NULL AND instr(p.draft,a.id))
 OR EXISTS(SELECT 1 FROM publish_jobs j JOIN posts p ON p.id=j.post WHERE j.owner=a.owner AND p.deleted IS NULL AND j.status NOT IN ('published','canceled')
 AND a.id IN (json_extract(j.metadata,'$.cover.id'),json_extract(j.metadata,'$.thumbnail.id')))))
 AND NOT EXISTS(SELECT 1 FROM publish_jobs j JOIN posts p ON p.id=j.post WHERE j.asset=a.id AND p.deleted IS NULL AND j.status NOT IN ('published','canceled'))
 ORDER BY a.updated LIMIT 10) RETURNING id,upload`
export async function cleanup(e: CloudflareBindings) {
  await e.DB.prepare('DELETE FROM oauth_grants WHERE updated<?')
    .bind(Date.now() - 600000)
    .run()
  await sweep(e)
}
export async function sweep(e: CloudflareBindings) {
  const now = Date.now()
  const rows = await e.DB.prepare(reserve)
    .bind(now - 86400000)
    .all<{ id: string; upload: string }>()
  for (const { id, upload } of rows.results) {
    try {
      if (await e.MEDIA.head(id)) await e.MEDIA.delete(id)
      // An upload that can't be aborted has expired, or the bucket drops it
      // after 7 days.
      else if (upload)
        await e.MEDIA.resumeMultipartUpload(id, upload)
          .abort()
          .catch((error) => report('abort', error, { asset: id }))
      await e.DB.prepare(
        "UPDATE media_assets SET status='removed',parts='{}' WHERE id=? AND status='removing'",
      )
        .bind(id)
        .run()
    } catch (error) {
      report('cleanup', error, { asset: id })
      // Delay retries so one that keeps failing can't starve the others.
      await e.DB.prepare('UPDATE media_assets SET updated=? WHERE id=?')
        .bind(now, id)
        .run()
    }
  }
}
