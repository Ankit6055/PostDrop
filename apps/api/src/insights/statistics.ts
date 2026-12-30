// What the statistics look like, for the API and the web app alike.
export type Total = { now: number | null; before: number | null }
export type Count = { key: string; value: number }
export type Stats = Record<string, number | null>
export type Overview = {
  // The first and last day, as YYYY-MM-DD in Pacific time.
  from: string
  to: string
  // The 24 hours up to now, which isn't a number of whole days.
  rolling?: boolean
  // Days that Instagram has no totals for, which the ones here leave out.
  without?: Span[]
  followers: number | null
  // Whether a channel hides that count from everybody else.
  hidden?: boolean
  // This period, and the same number of days before it.
  totals: Record<string, Total>
  // One value a day, or null where the platform gave none.
  daily: Record<string, (number | null)[]>
  // How people found the videos, or whether they were followers.
  sources: Count[]
  // Only Instagram has these: views, and what people did, by where it happened,
  // such as in stories.
  places?: Count[]
  interacted?: Count[]
  // What people did, by whether they follow.
  interactors?: Count[]
  // The rest only YouTube has. Instagram's audience is asked for apart.
  // Percentages.
  ages?: Count[]
  genders?: Count[]
  // Views.
  countries?: Count[]
  cities?: Count[]
  devices?: Count[]
  formats?: Format[]
  // What people typed into YouTube's search.
  searches?: Count[]
  // Other websites and apps that views came from.
  sites?: Count[]
  // Where people sent the videos.
  services?: Count[]
  // Views by people who were subscribed, and by those who weren't. For Instagram,
  // that's about followers, where it can't say how many people they were.
  subscribed?: Count[]
}
export type FormatName = 'short' | 'video' | 'live' | 'other'
export type Format = {
  key: FormatName
  stats: Stats
}
export type Post = {
  id: string
  title: string
  kind: 'reel' | 'post' | 'video' | 'story'
  // Whether YouTube counts it as a Short. Missing until it says so.
  format?: FormatName
  // Who can see it, unless everybody can, or that it's still going on.
  state?: 'private' | 'unlisted' | 'live'
  at: number
  // Whose it is, where the account is only its collaborator.
  by?: string
  link: string
  image: string
  stats: Stats
  // Views, likes and comments are YouTube's counters as they stand right now,
  // rather than what its reports say about the period.
  live?: boolean
  // It's so new that YouTube's reports don't have it yet.
  waiting?: boolean
}
// Why some of an answer is missing.
type Partly = { problem?: string }
// `more` tells that the period has posts beyond these. Where `older` is given,
// those can be asked for with it.
export type Posts = Partly & {
  from: string
  to: string
  rolling?: boolean
  posts: Post[]
  more: boolean
  older?: number
}
// What the platforms know at this moment, which the reports take days for.
export type Latest = Partly & {
  posts: Post[]
  followers: number | null
  hidden?: boolean
  // All views the channel ever had. Only YouTube counts those.
  views?: number | null
  // The last 24 hours. Only Instagram has those.
  day?: Stats
}
export type Stories = Partly & {
  // Those that are up now, the newest first.
  posts: Post[]
  // How many are up, if that's more than these.
  all?: number
  // Those that ended, with what they had when PostDrop last looked.
  earlier: Post[]
}
// Percentages of the people the platform knows this about.
export type People = {
  ages: Count[]
  genders: Count[]
  countries: Count[]
  cities: Count[]
}
export const crowds = ['followers', 'reached', 'engaged'] as const
export type Audience = {
  crowds: Record<(typeof crowds)[number], People>
  // How many followers were online in each hour of a day in Pacific time.
  online: (number | null)[]
}
// Instagram gives most numbers only as a total, so each day is asked for apart.
// `left` tells how many of them are still to come.
export type Days = {
  from: string
  to: string
  daily: Record<string, (number | null)[]>
  left: number
}
// What a post had at some moment.
export type Reading = {
  at: number
  views: number | null
  likes: number | null
  comments: number | null
}
// One hundredth of a video: when it ends in seconds, how many of the views saw
// it, and how that compares with videos of the same length. Both in percent.
export type Moment = {
  at: number
  watching: number | null
  against: number | null
}
// Everything there is about one post.
export type Detail = {
  from: string
  to: string
  post: Post
  // Since it was posted, as it stands right now.
  now: Stats
  readings: Reading[]
  // Only YouTube has the rest, all of it for the days above.
  stats?: Stats
  daily?: Record<string, (number | null)[]>
  sources?: Count[]
  searches?: Count[]
  countries?: Count[]
  cities?: Count[]
  devices?: Count[]
  subscribed?: Count[]
  moments?: Moment[]
  // Days on which its thumbnail was seen.
  reach?: { day: string; impressions: number; rate: number | null }[]
  // Whether YouTube was asked to count those.
  counting?: boolean
}

// Instagram and YouTube both count days in Pacific time.
const pacific = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const dayMs = 86400000
const midnightCache = new Map<string, number>()
export const dayOf = (time: number) => pacific.format(time)
export const shift = (day: string, n: number) =>
  new Date(Date.parse(day + 'T00:00Z') + n * dayMs).toISOString().slice(0, 10)
export function midnight(day: string) {
  const cached = midnightCache.get(day)
  if (cached !== undefined) return cached
  // Midnight is 8:00 UTC, or 7:00 in summer.
  const winter = Date.parse(day + 'T08:00Z')
  const value = dayOf(winter - 3600000) === day ? winter - 3600000 : winter
  if (midnightCache.size >= 1000) midnightCache.clear()
  midnightCache.set(day, value)
  return value
}
export type Span = { from: string; to: string }
// Whole days that are counted, since the others would always look like a drop.
// YouTube takes up to three days to count one, unless its last one is known.
export function spans(
  provider: string,
  days: number,
  now = Date.now(),
  to = shift(dayOf(now), provider === 'youtube' ? -3 : -1),
) {
  const from = shift(to, 1 - days)
  return {
    now: { from, to },
    before: { from: shift(from, -days), to: shift(from, -1) },
  }
}
// A single day stands for the 24 hours up to now, which cross midnight. The
// platform hasn't counted all of it yet, so there's nothing fair to compare it
// with.
type Period = Span & { rolling?: boolean }
export const period = (provider: string, days: number, now = Date.now()): Period =>
  days > 1
    ? spans(provider, days, now).now
    : { from: dayOf(now - dayMs), to: dayOf(now), rolling: true }
// The moment it began.
export const began = ({ from, rolling }: Period, now = Date.now()) =>
  rolling ? now - dayMs : midnight(from)
export function daysIn({ from, to }: Span) {
  const start = Date.parse(from + 'T00:00Z')
  const len = Math.round((Date.parse(to + 'T00:00Z') - start) / dayMs) + 1
  const out: string[] = []
  for (let i = 0; i < len; i++)
    out.push(new Date(start + i * dayMs).toISOString().slice(0, 10))
  return out
}

// The last day YouTube has counted, going by the days it answered with. One day
// too few is better than one that would look like a drop.
export function counted(days: string[], now = Date.now()) {
  const today = dayOf(now)
  const first = shift(today, -3)
  const last = shift(today, -1)
  let latest = first
  for (let i = 0; i < days.length; i++)
    if (days[i] > latest) latest = days[i]
  return latest > last ? last : latest
}

// Shares of the people the platform knows this about.
export function shares(rows: Count[]): Count[] {
  const all = rows.reduce((a, r) => a + r.value, 0)
  return all ? rows.map((r) => ({ ...r, value: (100 * r.value) / all })) : []
}
