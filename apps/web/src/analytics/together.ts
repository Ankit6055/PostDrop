import type { Post } from '../../../api/src/insights/statistics'

// The posts of a period with their numbers from a moment ago. One that was just
// posted may not be among them yet. Older ones, which only YouTube lists, have
// what the reports say about the period, and what they ever had isn't that.
// `ahead` tells whether the newest ones were read last.
export function together(
  posts: Post[],
  newest: Post[],
  from: number,
  ahead = true,
) {
  const now = new Map(newest.map((p) => [p.id, p]))
  const known = new Set(posts.map((p) => p.id))
  return [
    ...newest.filter((p) => !known.has(p.id) && p.at >= from),
    ...posts.map((p) => {
      const fresh = now.get(p.id)
      if (!fresh || p.at < from) return p
      const [older, newer] = ahead ? [p, fresh] : [fresh, p]
      const known = Object.entries(newer.stats).filter(([, n]) => n !== null)
      return {
        ...p,
        // A live video may have ended.
        state: newer.state,
        stats: { ...older.stats, ...Object.fromEntries(known) },
      }
    }),
  ]
}
