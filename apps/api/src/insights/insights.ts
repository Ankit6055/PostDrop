import type { Hono } from 'hono'
import { z } from 'zod'
import { access, extrasOf, graph, mode } from '../accounts/accounts'
import { and, eq } from 'drizzle-orm'
import { createDb } from '../db'
import { connections, insights } from '../db/schema'
import type { AppEnv } from '../index'
import { reachOf } from './reach'
import { sampleOverview, samplePosts, sampleVideo } from './sample'
import { check, Refusal, report } from '../shared'
import { spend } from '../videos/quota'
import {
  dayOf,
  daysIn,
  lately,
  midnight,
  shares,
  shift,
  spans,
  type Count,
  type FormatName,
  type Overview,
  type Post,
  type Posts,
  type Span,
  type Total,
  type VideoStats,
} from './statistics'

type Env = CloudflareBindings
type Account = typeof connections.$inferSelect

const denied = () =>
  new Refusal(
    'statistics',
    'PostDrop isn’t allowed to read this account’s statistics. Reconnect it and allow that too.',
    409,
  )
async function ask(url: string, token: string, last = false): Promise<any> {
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
    // Once more, unless the creator has already waited for long.
    if (!last && (e as Error).name !== 'TimeoutError')
      return ask(url, token, true)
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
  // Instagram also sends errors that pass as a 400, with these codes.
  const passing =
    r.status >= 500 ||
    r.status === 408 ||
    error?.is_transient === true ||
    [-1, 1, 2].includes(error?.code)
  if (passing && !last) return ask(url, token, true)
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
    passing ? 'unavailable' : 'missing',
    'The platform didn’t send these statistics. Try again in a few minutes.',
    503,
  )
}
// Leaves out one part the platform doesn't give, such as the audience of a
// small account. An outage isn't an answer, so it must not look like one.
async function part<T>(answer: Promise<T>, without: T): Promise<T> {
  try {
    return await answer
  } catch (e) {
    if (e instanceof Refusal && ['missing', 'statistics'].includes(e.code))
      return without
    throw e
  }
}
// Only a few at a time, since the others' time would run while they wait.
async function each<T, R>(list: T[], run: (x: T) => Promise<R>) {
  const out: R[] = []
  const left = list.entries()
  const work = async () => {
    for (const [i, x] of left) out[i] = await run(x)
  }
  await Promise.all(Array.from({ length: 6 }, work))
  return out
}
const number = (x: unknown) =>
  typeof x === 'number' && Number.isFinite(x) ? x : null
const sum = (list: (number | null)[]) =>
  list.some((x) => x !== null)
    ? list.reduce<number>((a, x) => a + (x ?? 0), 0)
    : null
type Window = { since: number; until: number }
// Instagram answers for at most 30 days at a time.
function windows({ from, to }: Span) {
  const list: Window[] = []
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
type Numbers = Record<string, number | null>
function igNumbers(
  current: Numbers,
  previous: Numbers,
  follows: Record<string, number>,
): Overview['totals'] {
  const both = (name: string): Total => ({
    now: current[name],
    before: previous[name] ?? null,
  })
  return {
    views: both('views'),
    reach: both('reach'),
    interactions: both('total_interactions'),
    likes: both('likes'),
    comments: both('comments'),
    saves: both('saves'),
    shares: both('shares'),
    gained: { now: follows.FOLLOWER ?? null, before: null },
    lost: { now: follows.NON_FOLLOWER ?? null, before: null },
  }
}
const bySize = (counts: Record<string, number>): Count[] =>
  Object.entries(counts)
    .filter(([, value]) => value > 0)
    .map(([key, value]) => ({ key, value }))
    .sort((x, y) => y.value - x.value)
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
  const totals = async (
    spans: Window[],
  ): Promise<Record<string, number | null>> => {
    const answers = await Promise.all(
      spans.map((w) =>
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
        // Neither has a period that is partly missing. One number left out of
        // an answer is different, since Instagram does that when it's zero.
        (name === 'reach' && answers.length > 1) ||
        answers.some((list) => !list.length)
          ? null
          : sum(answers.map((list) => value(list, name))),
      ]),
    )
  }
  const split = async (metric: string, dimension: string, spans: Window[]) => {
    const answers = await Promise.all(
      spans.map((w) =>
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
    // As with totals, some of the period isn't all of it.
    if (answers.some((list) => !list.length)) return out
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
  const { now, before } = spans('instagram', days)
  if (days === 1) {
    const { from, to, since, until } = lately()
    const span = [since, until].map((x) => Math.floor(x / 1000))
    const last = [{ since: span[0], until: span[1] }]
    const [profile, current, follows, reached] = await Promise.all([
      ask(base + '?fields=followers_count', token),
      totals(last),
      part(split('follows_and_unfollows', 'follow_type', last), {}),
      part(split('reach', 'follow_type', last), {}),
    ])
    return {
      from,
      to,
      rolling: true,
      followers: number(profile.followers_count),
      totals: igNumbers(current, {}, follows),
      // One day has no days to compare, and the audience isn't about a period.
      daily: {},
      sources: bySize(reached),
      ages: [],
      genders: [],
      countries: [],
    }
  }
  // Only the last 30 days have new followers by day.
  const recent = days <= 30
  const latest = { from: days < 30 ? now.from : shift(now.to, -28), to: now.to }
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
    totals(windows(now)),
    // Instagram keeps 90 days, so there's nothing to compare those with.
    recent ? totals(windows(before)) : {},
    part(series('reach', now), new Map<string, number>()),
    recent
      ? part(series('follower_count', latest), new Map<string, number>())
      : new Map<string, number>(),
    part(split('follows_and_unfollows', 'follow_type', windows(now)), {}),
    recent ? part(split('reach', 'follow_type', windows(now)), {}) : {},
    part(people('age'), none),
    part(people('gender'), none),
    part(people('country'), none),
  ])
  const list = daysIn(now)
  const daily = (found: Map<string, number>) =>
    list.map((day) => found.get(day) ?? null)
  return {
    ...now,
    followers: number(profile.followers_count),
    totals: igNumbers(current, previous, follows),
    daily: {
      reach: daily(reach),
      ...(gained.size > 0 && { gained: daily(gained) }),
    },
    sources: bySize(reached),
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
  const { now } = spans('instagram', days)
  const { since, until } =
    days === 1
      ? lately()
      : {
          since: midnight(now.from),
          // Where the first day after the period begins.
          until: midnight(shift(now.to, 1)),
        }
  const list = await ask(
    graph(e) +
      '/' +
      encodeURIComponent(a.external) +
      '/media?' +
      new URLSearchParams({
        fields:
          'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count',
        since: String(Math.floor(since / 1000)),
        until: String(Math.floor(until / 1000)),
        limit: String(most + 1),
      }),
    token,
  )
  const all: any[] = list.data ?? []
  const recent = all.filter((m) => {
    const at = Date.parse(m.timestamp)
    return at >= since && at < until
  })
  let denials = 0
  const posts = await each(
    recent.slice(0, most),
    async (m): Promise<Post> => {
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
        ).then(
          (r) => r.data ?? [],
          (e) => {
            if (e.code === 'statistics') denials++
            throw e
          },
        ),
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
    },
  )
  if (denials && denials === posts.length) throw denied()
  return {
    posts,
    more:
      recent.length > most ||
      // A full page that starts after the period hides some of its posts.
      (all.length > most && recent.length < all.length &&
        Date.parse(all.at(-1).timestamp) >= since),
  }
}
// Only ever a link to a page.
const web = (x: unknown) =>
  typeof x === 'string' && x.startsWith('https://') ? x : ''

const ytTotals = {
  views: 'views',
  // Past the first moment, since a view counts as soon as a video starts.
  engagedViews: 'engaged',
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
const formatNames: Record<string, FormatName> = {
  SHORTS: 'short',
  VIDEO_ON_DEMAND: 'video',
  LIVE_STREAM: 'live',
}
const formatOf = (r: Record<string, any>) =>
  formatNames[r.creatorContentType] ?? 'other'
// What each kind of video has numbers for.
const perFormat = {
  views: 'views',
  engagedViews: 'engaged',
  estimatedMinutesWatched: 'minutes',
  averageViewDuration: 'watched',
  averageViewPercentage: 'percent',
}
async function youtube(
  _: Env,
  a: Account,
  token: string,
  days: number,
): Promise<Overview> {
  const { now, before } = spans('youtube', days)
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
  // Channels that earn nothing are refused, which isn't a problem.
  const revenue = async (span: Span) => {
    const [row] = await part(
      reports(token, span, { metrics: 'estimatedRevenue' }),
      [],
    )
    return number(row?.estimatedRevenue)
  }
  const earns = extrasOf(a).includes('revenue')
  const [
    channel,
    current,
    previous,
    byDay,
    sources,
    countries,
    ages,
    genders,
    formats,
    searches,
    subscribed,
    earned,
    earnedBefore,
  ] = await Promise.all([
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
      part(
        reports(token, now, {
          dimensions: 'creatorContentType',
          metrics: Object.keys(perFormat).join(),
          sort: '-views',
        }),
        [],
      ),
      part(
        count('insightTrafficSourceDetail', 'views', {
          filters: 'insightTrafficSourceType==YT_SEARCH',
          ...top,
        }),
        none,
      ),
      part(count('subscribedStatus', 'views', { sort: '-views' }), none),
      earns ? revenue(now) : null,
      earns ? revenue(before) : null,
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
    totals: {
      ...Object.fromEntries(
        Object.entries(ytTotals).map(([theirs, ours]) => [
          ours,
          { now: number(current[theirs]), before: number(previous[theirs]) },
        ]),
      ),
      ...(earns && { revenue: { now: earned, before: earnedBefore } }),
    },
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
    formats: formats.map((r) => ({
      key: formatOf(r),
      stats: Object.fromEntries(
        Object.entries(perFormat).map(([theirs, ours]) => [
          ours,
          number(r[theirs]),
        ]),
      ),
    })),
    searches,
    subscribed,
  }
}
async function youtubePosts(
  _: Env,
  a: Account,
  token: string,
  days: number,
): Promise<Posts> {
  const limit = 50
  const { now } = spans('youtube', days)
  const rows = await reports(token, now, {
    dimensions: 'video',
    metrics: Object.keys(ytTotals)
      .filter((m) => m !== 'subscribersLost')
      .join(),
    sort: '-views',
    maxResults: String(limit),
  })
  if (!rows.length) return { posts: [], more: false }
  const earns = extrasOf(a).includes('revenue')
  const best = { sort: '-views', maxResults: String(limit) }
  const [{ items = [] }, kinds, earned] = await Promise.all([
    ask(
      'https://www.googleapis.com/youtube/v3/videos?part=snippet&maxResults=50&id=' +
        rows.map((r) => encodeURIComponent(r.video)).join(),
      token,
    ),
    part(
      reports(token, now, {
        dimensions: 'video,creatorContentType',
        metrics: 'views',
        ...best,
      }),
      [],
    ),
    earns
      ? part(
          reports(token, now, {
            dimensions: 'video',
            metrics: 'views,estimatedRevenue',
            ...best,
          }),
          [],
        )
      : [],
  ])
  // One that was live first has two rows, and the most watched one counts.
  const formats = new Map(
    kinds.toReversed().map((r) => [r.video, formatOf(r)]),
  )
  const revenue = new Map(
    earned.map((r) => [r.video, number(r.estimatedRevenue)]),
  )
  const known = new Map<string, any>(items.map((v: any) => [v.id, v.snippet]))
  return {
    // A deleted video still has views, but nothing to show.
    posts: rows
      .filter((r) => known.has(r.video))
      .map((r) => {
        const s = known.get(r.video)
        const format = formats.get(r.video)
        return {
          id: r.video,
          title: String(s.title ?? ''),
          kind: 'video',
          format,
          at: Date.parse(s.publishedAt),
          link:
            'https://www.youtube.com/' +
            (format === 'short' ? 'shorts/' : 'watch?v=') +
            encodeURIComponent(r.video),
          image: web(s.thumbnails?.medium?.url ?? s.thumbnails?.default?.url),
          stats: {
            ...Object.fromEntries(
              Object.entries(ytTotals)
                .filter(([, ours]) => ours !== 'lost')
                .map(([theirs, ours]) => [ours, number(r[theirs])]),
            ),
            ...(earns && { revenue: revenue.get(r.video) ?? null }),
          },
        }
      }),
    more: rows.length === limit,
  }
}

// Hours, minutes and seconds, as in PT1M5S.
export function seconds(duration: unknown) {
  const [, d, h, m, s] =
    /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(
      String(duration),
    ) ?? []
  return ((+(d ?? 0) * 24 + +(h ?? 0)) * 60 + +(m ?? 0)) * 60 + +(s ?? 0)
}
const percent = (x: unknown) => {
  const n = number(x)
  return n === null ? null : n * 100
}
export const videoId = z.string().regex(/^[\w-]{1,20}$/)
async function youtubeVideo(
  e: Env,
  a: Account,
  token: string,
  days: number,
  video: string,
): Promise<VideoStats> {
  const { now } = spans('youtube', days)
  const [{ items = [] }, rows, reach] = await Promise.all([
    ask(
      'https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=' +
        encodeURIComponent(video),
      token,
    ),
    part(
      reports(token, now, {
        dimensions: 'elapsedVideoTimeRatio',
        metrics: 'audienceWatchRatio,relativeRetentionPerformance',
        filters: 'video==' + video,
        sort: 'elapsedVideoTimeRatio',
      }),
      [],
    ),
    reachOf(e, a.id, video, now.from),
  ])
  check(
    items[0]?.snippet?.channelId === a.external,
    'This video isn’t on the channel anymore.',
    404,
  )
  const length = seconds(items[0].contentDetails?.duration)
  return {
    ...now,
    moments: rows.map((r) => ({
      at: Number(r.elapsedVideoTimeRatio) * length,
      watching: percent(r.audienceWatchRatio),
      against: percent(r.relativeRetentionPerformance),
    })),
    reach,
  }
}

const fresh = 15 * 60000
export function insightRoutes(app: Hono<AppEnv>) {
  const answer = <T extends object>(
    path: string,
    kind: string,
    sample: (a: Account, days: number, video: string) => T,
    live: (
      e: Env,
      a: Account,
      token: string,
      days: number,
      video: string,
    ) => Promise<T>,
  ) =>
    app.get(path, async (c) => {
      const e = c.env
      const days = z
        .enum(['1', '7', '30', '90'])
        .safeParse(c.req.query('days') ?? '30')
      check(days.success, 'Choose 1, 7, 30 or 90 days')
      const n = Number(days.data)
      const video = c.req.param('video') ?? ''
      check(!video || videoId.safeParse(video).success, 'Choose a video')
      const db = createDb(e.DB)
      const a = await db
        .select()
        .from(connections)
        .where(
          and(
            eq(connections.id, c.req.param('id')!),
            eq(connections.owner, c.var.user.id),
            eq(connections.mode, mode(e)),
          ),
        )
        .get()
      check(a, 'This account is no longer connected.', 404)
      check(!video || a.provider === 'youtube', 'Choose a YouTube video')
      check(
        n > 1 || a.provider === 'instagram',
        'YouTube takes up to three days to count views. Choose 7, 30 or 90 days.',
      )
      if (a.mode === 'demo')
        return c.json({ ...sample(a, n, video), at: Date.now(), sample: true })
      if (!a.insights) throw denied()
      const key = kind + ':' + (video && video + ':') + n
      const kept = await db
        .select({ at: insights.at, data: insights.data })
        .from(insights)
        .where(and(eq(insights.account, a.id), eq(insights.kind, key)))
        .get()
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
        // Each of these asks YouTube's Data API once. Its reports are free.
        if (a.provider === 'youtube') await spend(e, a.owner, 1)
        const data = await live(e, a, await access(e, a), n, video)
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
        : youtube(e, a, token, days),
  )
  answer<Posts>(
    '/api/analytics/:id/posts',
    'posts',
    samplePosts,
    (e, a, token, days) =>
      a.provider === 'instagram'
        ? instagramPosts(e, a, token, days)
        : youtubePosts(e, a, token, days),
  )
  answer<VideoStats>(
    '/api/analytics/:id/videos/:video',
    'video',
    sampleVideo,
    youtubeVideo,
  )
}
