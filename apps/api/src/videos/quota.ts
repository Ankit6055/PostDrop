import { dayOf } from '../insights/statistics'
import { Refusal } from '../shared'

// Google gives PostDrop 10,000 units a day for everything but uploads. All
// creators share them, and thumbnails and statistics need some too. So what
// isn't needed for posting, reading included, gets half, and nobody can use up
// all of that.
export const everyone = 5000
export const each = 1500
// Google counts a request even if it fails, so nothing is ever given back.
export async function spend(
  e: CloudflareBindings,
  owner: string,
  units: number,
) {
  const today = dayOf(Date.now())
  const taken = await e.DB.prepare(
    `INSERT INTO youtube_quota(day,owner,used) SELECT ?1,?2,?3
 WHERE EXISTS(SELECT 1 FROM (
  SELECT coalesce(sum(used),0) AS total,coalesce(sum(CASE WHEN owner=?2 THEN used ELSE 0 END),0) AS mine
  FROM youtube_quota WHERE day=?1
 ) WHERE total+?3<=?4 AND mine+?3<=?5)
 ON CONFLICT DO UPDATE SET used=used+excluded.used`,
  )
    .bind(today, owner, units, everyone, each)
    .run()
  if (!taken.meta.changes)
    throw new Refusal(
      'busy',
      'You’ve reached today’s limit for YouTube in PostDrop, so this couldn’t be done. Try again after midnight Pacific time, or use YouTube Studio.',
      429,
    )
}
