import type { Hono } from 'hono'
import { z } from 'zod'
import { access, graph, mode } from './accounts'
import type { connections } from './db/schema'
import type { AppEnv } from './index'
import { sampleOverview, samplePosts } from './sample'
import { check, Refusal, report } from './shared'

type Env = CloudflareBindings
type Account = typeof connections.$inferSelect
type Total = { now: number | null; before: number | null }
type Count = { key: string; value: number }
export type Overview = {
  // The first and last day, as YYYY-MM-DD in Pacific time.
  from: string
  to: string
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
}
export type Post = {
  id: string
  title: string
  kind: 'reel' | 'post' | 'video'
  at: number
  link: string
  image: string
  stats: Record<string, number | null>
}
// `more` tells that the period has posts beyond these.
export type Posts = { posts: Post[]; more: boolean }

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
// Whole days that are over, since today's numbers would always look like a drop.
export function spans(days: number, now = Date.now()) {
  const to = shift(dayOf(now), -1)
  const from = shift(to, 1 - days)
  return {
    now: { from, to },
    before: { from: shift(from, -days), to: shift(from, -1) },
  }
}
export const daysIn = ({ from, to }: Span) =>
  Array.from(
    { length: Math.round((Date.parse(to) - Date.parse(from)) / dayMs) + 1 },
    (_, i) => shift(from, i),
  )

const denied = () =>
  new Refusal(
    'statistics',
    'PostDrop isn’t allowed to read this account’s statistics. Reconnect it and allow that too.',
    409,
  )
async function ask(url: string, token: string) {
  let r
  try {
    r = await fetch(url, {
      headers: { Authorization: 'Bearer ' + token },
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    })
    if (r.ok) return await r.json<any>()
  } catch (e) {
    report('insights', e)
    throw new Refusal(
      'unavailable',
      'The platform isn’t responding. Try again in a few minutes.',
      503,
    )
  }
  const error = (await r.json<any>().catch(() => null))?.error
  const reasons: string[] = (error?.errors ?? []).map((x: any) => x.reason)
  report('insights', 'HTTP ' + r.status, {
    code: error?.code,
    subcode: error?.error_subcode,
    reasons,
  })
  const has = (...list: string[]) => reasons.some((x) => list.includes(x))
  if (
    r.status === 429 ||
    [4, 17, 32, 613].includes(error?.code) ||
    has(
      'quotaExceeded',
      'dailyLimitExceeded',
      'rateLimitExceeded',
      'userRateLimitExceeded',
    )
  )
    throw new Refusal(
      'busy',
      'The platform’s limit for reading statistics is used up. Try again in an hour.',
      429,
    )
  if (r.status === 401 || error?.code === 190)
    throw new Refusal(
      'reconnect',
      'Reconnect this account to see its statistics.',
      409,
    )
  if (
    [10, 200].includes(error?.code) ||
    has('insufficientPermissions', 'forbidden')
  )
    throw denied()
  throw new Refusal(
    'unavailable',
    'The platform didn’t send these statistics. Try again in a few minutes.',
    503,
  )
}
// Leaves out one part the platform doesn't give, such as the audience of a
// small account. Anything that would fail for every part still counts.
async function part<T>(answer: Promise<T>, without: T): Promise<T> {
  try {
    return await answer
  } catch (e) {
    if (e instanceof Refusal && ['reconnect', 'busy'].includes(e.code)) throw e
    return without
  }
}
const number = (x: unknown) =>
  typeof x === 'number' && Number.isFinite(x) ? x : null
const sum = (list: (number | null)[]) =>
  list.some((x) => x !== null)
    ? list.reduce<number>((a, x) => a + (x ?? 0), 0)
    : null
// Shares of the people the platform knows this about.
export function shares(rows: Count[]): Count[] {
  const all = rows.reduce((a, r) => a + r.value, 0)
  return all ? rows.map((r) => ({ ...r, value: (100 * r.value) / all })) : []
}

// Instagram answers for at most 30 days at a time.
function windows({ from, to }: Span) {
  const list = []
  for (let start = from; start <= to; start = shift(start, 30)) {
    const end = shift(start, 29)
    const since = midnight(start) / 1000
    const until = midnight(shift(end < to ? end : to, 1)) / 1000
    // The clocks may change in between, which makes it an hour longer.
    list.push({ since, until: Math.min(until, since + 30 * 86400) })
  }
  return list
}
const igTotals = [
  'views',
  'reach',
  'total_interactions',
  'likes',
  'comments',
  'saves',
  'shares',
]
async function instagram(
  e: Env,
  a: Account,
  token: string,
  days: number,
): Promise<Overview> {
  const base = graph(e) + '/' + encodeURIComponent(a.external)
  const read = (params: Record<string, string | number>) =>
    ask(
      base +
        '/insights?' +
        new URLSearchParams(
          Object.entries(params).map(([k, v]) => [k, String(v)]),
        ),
      token,
    ).then((r): any[] => r.data ?? [])
  const { now, before } = spans(days)
  const totals = async (span: Span) => {
    const answers = await Promise.all(
      windows(span).map((w) =>
        read({
          metric: igTotals.join(),
          period: 'day',
          metric_type: 'total_value',
          ...w,
        }),
      ),
    )
    const value = (list: any[], name: string) =>
      number(list.find((m) => m.name === name)?.total_value?.value)
    return Object.fromEntries(
      igTotals.map((name) => [
        name,
        // The same person can be reached in two windows, so reach has no sum.
        name === 'reach' && answers.length > 1
          ? null
          : sum(answers.map((list) => value(list, name))),
      ]),
    )
  }
  const split = async (metric: string, dimension: string, span: Span) => {
    const answers = await Promise.all(
      windows(span).map((w) =>
        read({
          metric,
          period: 'day',
          metric_type: 'total_value',
          breakdown: dimension,
          ...w,
        }),
      ),
    )
    const out: Record<string, number> = {}
    for (const [m] of answers)
      for (const r of m?.total_value?.breakdowns?.[0]?.results ?? [])
        out[r.dimension_values?.[0]] =
          (out[r.dimension_values?.[0]] ?? 0) + (number(r.value) ?? 0)
    return out
  }
  const series = async (metric: string, span: Span) => {
    const found = new Map<string, number>()
    const answers = await Promise.all(
      windows(span).map((w) =>
        read({ metric, period: 'day', metric_type: 'time_series', ...w }),
      ),
    )
    for (const [m] of answers)
      for (const v of m?.values ?? [])
        // The time given is when the day ended.
        if (number(v.value) !== null)
          found.set(dayOf(Date.parse(v.end_time) - 1000), v.value)
    return found
  }
  const people = async (dimension: string) => {
    const [m] = await read({
      metric: 'follower_demographics',
      period: 'lifetime',
      timeframe: 'this_month',
      metric_type: 'total_value',
      breakdown: dimension,
    })
    const results: any[] = m?.total_value?.breakdowns?.[0]?.results ?? []
    return results
      .map((r) => ({
        key: String(r.dimension_values?.[0] ?? ''),
        value: number(r.value) ?? 0,
      }))
      .filter((r) => r.key && r.value > 0)
  }
  // Only the last 30 days have new followers by day.
  const recent = days <= 30
  const lately = { from: days < 30 ? now.from : shift(now.to, -28), to: now.to }
  const none: Count[] = []
  const [
    profile,
    current,
    previous,
    reach,
    gained,
    follows,
    reached,
    ages,
    genders,
    countries,
  ] = await Promise.all([
    ask(base + '?fields=followers_count', token),
    totals(now),
    totals(before),
    part(series('reach', now), new Map<string, number>()),
    recent
      ? part(series('follower_count', lately), new Map<string, number>())
      : new Map<string, number>(),
    part(split('follows_and_unfollows', 'follow_type', now), {}),
    recent ? part(split('reach', 'follow_type', now), {}) : {},
    part(people('age'), none),
    part(people('gender'), none),
    part(people('country'), none),
  ])
  const list = daysIn(now)
  const daily = (found: Map<string, number>) =>
    list.map((day) => found.get(day) ?? null)
  const both = (name: string): Total => ({
    now: current[name],
    before: previous[name],
  })
  const change = follows as Record<string, number>
  return {
    ...now,
    followers: number(profile.followers_count),
    totals: {
      views: both('views'),
      reach: both('reach'),
      interactions: both('total_interactions'),
      likes: both('likes'),
      comments: both('comments'),
      saves: both('saves'),
      shares: both('shares'),
      gained: { now: change.FOLLOWER ?? null, before: null },
      lost: { now: change.NON_FOLLOWER ?? null, before: null },
    },
    daily: {
      reach: daily(reach),
      ...(gained.size > 0 && { gained: daily(gained) }),
    },
    sources: Object.entries(reached as Record<string, number>)
      .filter(([, value]) => value > 0)
      .map(([key, value]) => ({ key, value }))
      .sort((x, y) => y.value - x.value),
    ages: shares(ages).sort((x, y) => x.key.localeCompare(y.key)),
    genders: shares(
      genders.map((g) => ({
        ...g,
        key: { F: 'female', M: 'male' }[g.key] ?? 'other',
      })),
    ),
    countries: countries.sort((x, y) => y.value - x.value).slice(0, 8),
  }
}
// Each post's numbers take a call of their own, and one request can only make
// so many.
const most = 40
async function instagramPosts(
  e: Env,
  a: Account,
  token: string,
  days: number,
): Promise<Posts> {
  const { now } = spans(days)
  const since = midnight(now.from)
  const list = await ask(
    graph(e) +
      '/' +
      encodeURIComponent(a.external) +
      '/media?' +
      new URLSearchParams({
        fields:
          'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count',
        since: String(since / 1000),
        limit: String(most + 1),
      }),
    token,
  )
  const recent: any[] = (list.data ?? []).filter(
    (m: any) => Date.parse(m.timestamp) >= since,
  )
  const posts = await Promise.all(
    recent.slice(0, most).map(async (m): Promise<Post> => {
      const reel = m.media_product_type === 'REELS'
      const metrics =
        'views,reach,saved,shares,total_interactions' +
        (reel ? ',ig_reels_avg_watch_time' : '')
      // Posts from before the account was a professional one have no numbers.
      const data: any[] = await part(
        ask(
          graph(e) +
            '/' +
            encodeURIComponent(m.id) +
            '/insights?metric=' +
            metrics,
          token,
        ).then((r) => r.data ?? []),
        [],
      )
      const stat = (name: string) => {
        const found = data.find((x) => x.name === name)
        return number(found?.values?.[0]?.value ?? found?.total_value?.value)
      }
      const watched = stat('ig_reels_avg_watch_time')
      return {
        id: String(m.id),
        title: String(m.caption ?? '').slice(0, 300),
        kind: reel ? 'reel' : 'post',
        at: Date.parse(m.timestamp),
        link: web(m.permalink),
        // A video's own address is no picture.
        image: web(
          m.thumbnail_url ?? (m.media_type === 'VIDEO' ? '' : m.media_url),
        ),
        stats: {
          views: stat('views'),
          reach: stat('reach'),
          interactions: stat('total_interactions'),
          likes: number(m.like_count),
          comments: number(m.comments_count),
          saves: stat('saved'),
          shares: stat('shares'),
          watched: watched === null ? null : watched / 1000,
        },
      }
    }),
  )
  return { posts, more: recent.length > most }
}
// Only ever a link to a page.
const web = (x: unknown) =>
  typeof x === 'string' && x.startsWith('https://') ? x : ''

const ytTotals = {
  views: 'views',
  estimatedMinutesWatched: 'minutes',
  averageViewDuration: 'watched',
  averageViewPercentage: 'percent',
  likes: 'likes',
  comments: 'comments',
  shares: 'shares',
  subscribersGained: 'gained',
  subscribersLost: 'lost',
}
// Rows as objects, since YouTube names the columns apart from the values.
function table(r: any): Record<string, any>[] {
  const names: string[] = (r.columnHeaders ?? []).map((c: any) => c.name)
  return (r.rows ?? []).map((row: unknown[]) =>
    Object.fromEntries(names.map((name, i) => [name, row[i]])),
  )
}
const reports = (
  token: string,
  { from, to }: Span,
  params: Record<string, string>,
) =>
  ask(
    'https://youtubeanalytics.googleapis.com/v2/reports?' +
      new URLSearchParams({
        ids: 'channel==MINE',
        startDate: from,
        endDate: to,
        ...params,
      }),
    token,
  ).then(table)
async function youtube(token: string, days: number): Promise<Overview> {
  const { now, before } = spans(days)
  const totals = (span: Span) =>
    reports(token, span, { metrics: Object.keys(ytTotals).join() }).then(
      ([row]) => row ?? {},
    )
  const count = async (dimension: string, metric: string, extra = {}) =>
    (
      await reports(token, now, {
        dimensions: dimension,
        metrics: metric,
        ...extra,
      })
    )
      .map((r) => ({ key: String(r[dimension]), value: number(r[metric]) ?? 0 }))
      .filter((r) => r.value > 0)
  const none: Count[] = []
  const top = { sort: '-views', maxResults: '8' }
  const [channel, current, previous, byDay, sources, countries, ages, genders] =
    await Promise.all([
      ask(
        'https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true',
        token,
      ),
      totals(now),
      totals(before),
      part(
        reports(token, now, {
          dimensions: 'day',
          metrics: 'views,estimatedMinutesWatched,subscribersGained',
          sort: 'day',
        }),
        [],
      ),
      part(count('insightTrafficSourceType', 'views', { sort: '-views' }), none),
      part(count('country', 'views', top), none),
      part(count('ageGroup', 'viewerPercentage'), none),
      part(count('gender', 'viewerPercentage'), none),
    ])
  const found = new Map(byDay.map((r) => [r.day, r]))
  const daily = (name: string) =>
    daysIn(now).map((day) => number(found.get(day)?.[name]))
  const { subscriberCount, hiddenSubscriberCount } =
    channel.items?.[0]?.statistics ?? {}
  return {
    ...now,
    followers:
      hiddenSubscriberCount || subscriberCount === undefined
        ? null
        : number(Number(subscriberCount)),
    totals: Object.fromEntries(
      Object.entries(ytTotals).map(([theirs, ours]) => [
        ours,
        { now: number(current[theirs]), before: number(previous[theirs]) },
      ]),
    ),
    daily: {
      views: daily('views'),
      minutes: daily('estimatedMinutesWatched'),
      gained: daily('subscribersGained'),
    },
    sources: sources.slice(0, 8),
    ages: ages.map((x) => ({
      ...x,
      // As in age18-24 and age65-.
      key: x.key.replace(/^age/, '').replace(/-$/, '+'),
    })),
    genders: genders.map((x) => ({
      ...x,
      key: ['female', 'male'].includes(x.key) ? x.key : 'other',
    })),
    countries,
  }
}
async function youtubePosts(token: string, days: number): Promise<Posts> {
  const limit = 50
  const rows = await reports(token, spans(days).now, {
    dimensions: 'video',
    metrics: Object.keys(ytTotals)
      .filter((m) => m !== 'subscribersLost')
      .join(),
    sort: '-views',
    maxResults: String(limit),
  })
  if (!rows.length) return { posts: [], more: false }
  const { items = [] } = await ask(
    'https://www.googleapis.com/youtube/v3/videos?part=snippet&maxResults=50&id=' +
      rows.map((r) => encodeURIComponent(r.video)).join(),
    token,
  )
  const known = new Map<string, any>(items.map((v: any) => [v.id, v.snippet]))
  return {
    // A deleted video still has views, but nothing to show.
    posts: rows
      .filter((r) => known.has(r.video))
      .map((r) => {
        const s = known.get(r.video)
        return {
          id: r.video,
          title: String(s.title ?? ''),
          kind: 'video',
          at: Date.parse(s.publishedAt),
          link: 'https://www.youtube.com/watch?v=' + encodeURIComponent(r.video),
          image: web(s.thumbnails?.medium?.url ?? s.thumbnails?.default?.url),
          stats: Object.fromEntries(
            Object.entries(ytTotals)
              .filter(([, ours]) => ours !== 'lost')
              .map(([theirs, ours]) => [ours, number(r[theirs])]),
          ),
        }
      }),
    more: rows.length === limit,
  }
}

const fresh = 15 * 60000
export function insightRoutes(app: Hono<AppEnv>) {
  const answer = <T extends object>(
    path: string,
    kind: string,
    sample: (a: Account, days: number) => T,
    live: (e: Env, a: Account, token: string, days: number) => Promise<T>,
  ) =>
    app.get(path, async (c) => {
      const e = c.env
      const days = z
        .enum(['7', '30', '90'])
        .safeParse(c.req.query('days') ?? '30')
      check(days.success, 'Choose 7, 30 or 90 days')
      const n = Number(days.data)
      const a = await e.DB.prepare(
        'SELECT * FROM connected_accounts WHERE id=? AND owner=? AND mode=?',
      )
        .bind(c.req.param('id'), c.var.user.id, mode(e))
        .first<Account>()
      check(a, 'This account is no longer connected.', 404)
      if (a.mode === 'demo')
        return c.json({ ...sample(a, n), at: Date.now(), sample: true })
      if (!a.insights) throw denied()
      const key = kind + ':' + n
      const kept = await e.DB.prepare(
        'SELECT at,data FROM account_insights WHERE account=? AND kind=?',
      )
        .bind(a.id, key)
        .first<{ at: number; data: string }>()
      const old = kept && { ...JSON.parse(kept.data), at: kept.at }
      if (kept && Date.now() - kept.at < fresh) return c.json(old)
      try {
        if (a.problem)
          throw new Refusal(
            'reconnect',
            'Reconnect this account to see its statistics.',
            409,
          )
        if (
          e.LIMITER &&
          !(await e.LIMITER.limit({ key: 'insights ' + a.owner })).success
        )
          throw new Refusal(
            'busy',
            'Too many requests. Wait a minute, then try again.',
            429,
          )
        const data = await live(e, a, await access(e, a), n)
        const at = Date.now()
        // The account may have been disconnected meanwhile.
        await e.DB.prepare(
          `INSERT INTO account_insights(account,kind,at,data) SELECT id,?,?,? FROM connected_accounts WHERE id=?
 ON CONFLICT(account,kind) DO UPDATE SET at=excluded.at,data=excluded.data`,
        )
          .bind(key, at, JSON.stringify(data), a.id)
          .run()
        return c.json({ ...data, at })
      } catch (error) {
        if (!old) throw error
        if (!(error instanceof Refusal))
          report('insights', error, { account: a.id })
        // Older numbers say more than an error does.
        return c.json({
          ...old,
          problem:
            error instanceof Refusal
              ? error.message
              : 'These statistics couldn’t be updated. Try again later.',
        })
      }
    })
  answer<Overview>(
    '/api/analytics/:id',
    'overview',
    sampleOverview,
    (e, a, token, days) =>
      a.provider === 'instagram'
        ? instagram(e, a, token, days)
        : youtube(token, days),
  )
  answer<Posts>(
    '/api/analytics/:id/posts',
    'posts',
    samplePosts,
    (e, a, token, days) =>
      a.provider === 'instagram'
        ? instagramPosts(e, a, token, days)
        : youtubePosts(token, days),
  )
}
