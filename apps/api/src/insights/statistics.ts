// What the statistics look like, for the API and the web app alike.
export type Total = { now: number | null; before: number | null }
export type Count = { key: string; value: number }
export type Overview = {
  // The first and last day, as YYYY-MM-DD in Pacific time.
  from: string
  to: string
  // The 24 hours up to now, which isn't a number of whole days.
  rolling?: boolean
  followers: number | null
  // This period, and the same number of days before it.
  totals: Record<string, Total>
  // One value a day, or null where the platform gave none.
  daily: Record<string, (number | null)[]>
  // How people found the videos, or whether they were followers.
  sources: Count[]
  // Percentages.
  ages: Count[]
  genders: Count[]
  // Followers on Instagram, views on YouTube.
  countries: Count[]
  // Only YouTube has these. Answers from before they existed lack them.
  formats?: Format[]
  // What people typed into YouTube's search.
  searches?: Count[]
  // Views by people who were subscribed, and by those who weren't.
  subscribed?: Count[]
}
export type FormatName = 'short' | 'video' | 'live' | 'other'
export type Format = {
  key: FormatName
  stats: Record<string, number | null>
}
export type Post = {
  id: string
  title: string
  kind: 'reel' | 'post' | 'video'
  // Whether YouTube counts it as a Short.
  format?: FormatName
  at: number
  link: string
  image: string
  stats: Record<string, number | null>
}
// `more` tells that the period has posts beyond these.
export type Posts = { posts: Post[]; more: boolean }
// One hundredth of a video: when it ends in seconds, how many of the views saw
// it, and how that compares with videos of the same length. Both in percent.
export type Moment = {
  at: number
  watching: number | null
  against: number | null
}
export type VideoStats = {
  from: string
  to: string
  moments: Moment[]
  // Days on which its thumbnail was seen.
  reach: { day: string; impressions: number; rate: number | null }[]
}

// Instagram and YouTube both count days in Pacific time.
const pacific = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const dayMs = 86400000
export const dayOf = (time: number) => pacific.format(time)
export const shift = (day: string, n: number) =>
  new Date(Date.parse(day + 'T00:00Z') + n * dayMs).toISOString().slice(0, 10)
export function midnight(day: string) {
  // Midnight is 8:00 UTC, or 7:00 in summer.
  const winter = Date.parse(day + 'T08:00Z')
  return dayOf(winter - 3600000) === day ? winter - 3600000 : winter
}
export type Span = { from: string; to: string }
// Whole days that are counted, since the others would always look like a drop.
// YouTube takes up to three days to count one.
export function spans(provider: string, days: number, now = Date.now()) {
  const to = shift(dayOf(now), provider === 'youtube' ? -3 : -1)
  const from = shift(to, 1 - days)
  return {
    now: { from, to },
    before: { from: shift(from, -days), to: shift(from, -1) },
  }
}
// The 24 hours up to now, which cross midnight. The platform hasn't counted all
// of it yet, so there's nothing fair to compare it with.
export const lately = (now = Date.now()) => ({
  from: dayOf(now - dayMs),
  to: dayOf(now),
  since: now - dayMs,
  until: now,
})
export const daysIn = ({ from, to }: Span) =>
  Array.from(
    { length: Math.round((Date.parse(to) - Date.parse(from)) / dayMs) + 1 },
    (_, i) => shift(from, i),
  )

// Shares of the people the platform knows this about.
export function shares(rows: Count[]): Count[] {
  const all = rows.reduce((a, r) => a + r.value, 0)
  return all ? rows.map((r) => ({ ...r, value: (100 * r.value) / all })) : []
}
