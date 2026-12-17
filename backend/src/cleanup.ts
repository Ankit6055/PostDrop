// Reserve orphans in the same statement that checks references. A saved draft
// must only acquire ready assets. Keep job history even after deleting bytes.
export const reserve = `UPDATE media_assets SET status='removing' WHERE id IN (
 SELECT a.id FROM media_assets a WHERE a.updated<? AND a.status!='removed'
 AND NOT EXISTS(SELECT 1 FROM posts WHERE original=a.id OR alternate=a.id)
 AND NOT EXISTS(SELECT 1 FROM publish_jobs WHERE asset=a.id AND status NOT IN ('published','canceled'))
 ORDER BY a.updated LIMIT 10) RETURNING id,upload`
export async function cleanup(e: CloudflareBindings) {
  const now = Date.now()
  await e.DB.prepare('DELETE FROM oauth_grants WHERE updated<?')
    .bind(now - 600000)
    .run()
  const rows = await e.DB.prepare(reserve)
    .bind(now - 3 * 86400000)
    .all<{ id: string; upload: string }>()
  for (const { id, upload } of rows.results) {
    try {
      if (await e.MEDIA.head(id)) await e.MEDIA.delete(id)
      else await e.MEDIA.resumeMultipartUpload(id, upload).abort()
      await e.DB.prepare(
        "UPDATE media_assets SET status='removed',parts='{}' WHERE id=? AND status='removing'",
      )
        .bind(id)
        .run()
    } catch {
      // Delay retries so an expired multipart ID can't starve other candidates.
      await e.DB.prepare('UPDATE media_assets SET updated=? WHERE id=?')
        .bind(now, id)
        .run()
    }
  }
}
