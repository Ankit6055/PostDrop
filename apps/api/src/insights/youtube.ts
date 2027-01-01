import { z } from 'zod'
import { extrasOf } from '../accounts/accounts'
import type { connections } from '../db/schema'
import { lostAccess, Refusal } from '../shared'
import { spend } from '../videos/quota'
import { either, Limited, number, part, refused, web, type Ask } from './ask'
import { published } from './history'
import { keep, recall } from './kept'
import { counting, reachOf } from './reach'
import {
  counted,
  dayOf,
  daysIn,
  midnight,
  spans,
  type Count,
  type Detail,
  type FormatName,
  type Latest,
  type Overview,
  type Post,
  type Posts,
  type Span,
  type Stats,
} from './statistics'

type Env = CloudflareBindings
type Account = typeof connections.$inferSelect
type Row = Record<string, any>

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
// In US dollars, except for how often an ad was seen.
const money = {
  estimatedRevenue: 'revenue',
  estimatedAdRevenue: 'ads',
  monetizedPlaybacks: 'monetized',
  playbackBasedCpm: 'cpm',
}
const perDay = [
  'views',
  'estimatedMinutesWatched',
  'subscribersGained',
  'engagedViews',
  'averageViewDuration',
  'likes',
  'comments',
  'shares',
  'subscribersLost',
] as const
const named = (row: Row, names: Record<string, string>): Stats =>
  Object.fromEntries(
    Object.entries(names).map(([theirs, ours]) => [ours, number(row[theirs])]),
  )
// Rows as objects, since YouTube names the columns apart from the values.
function table(r: any): Row[] {
  const headers = r.columnHeaders ?? []
  const names: string[] = []
  for (let i = 0; i < headers.length; i++) names.push(headers[i].name)
  const raw: unknown[][] = r.rows ?? []
  const out: Row[] = []
  for (let j = 0; j < raw.length; j++) {
    const row = raw[j]
    const obj: Row = {}
    for (let i = 0; i < names.length; i++) obj[names[i]] = row[i]
    out.push(obj)
  }
  return out
}
const reports = (
  ask: Ask,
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
  ).then(table)
// What is in every report about one video.
const only = (video?: string) => (video ? { filters: 'video==' + video } : null)
// Every day up to now, which also tells how far YouTube has come.
async function byDay(ask: Ask, days: number, video?: string) {
  const { from } = spans('youtube', days).now
  const rows = await ask.optional(
    reports(
      ask,
      { from, to: dayOf(Date.now()) },
      {
        dimensions: 'day',
        metrics: perDay.join(),
        sort: 'day',
        ...only(video),
      },
    ),
    [],
    'daily',
  )
  return {
    rows,
    ...spans(
      'youtube',
      days,
      Date.now(),
      // A last day without a view may just not be counted yet.
      counted(rows.filter((r) => r.views > 0).map((r) => r.day)),
    ),
  }
}
const daily = (rows: Row[], span: Span) => {
  const found = new Map(rows.map((r) => [r.day, r]))
  const dayRows = daysIn(span).map((day) => found.get(day))
  const out: Record<string, (number | null)[]> = {}
  for (const name of perDay)
    out[ytTotals[name]] = dayRows.map((row) => number(row?.[name]))
  return out
}

// YouTube has spelled these in more than one way.
const formatNames: Record<string, FormatName> = {
  shorts: 'short',
  videoondemand: 'video',
  livestream: 'live',
}
const formatOf = (r: Row) =>
  formatNames[
    String(r.creatorContentType)
      .replace(/[^a-z]/gi, '')
      .toLowerCase()
  ] ?? 'other'
// What each kind of video has numbers for.
const perFormat = {
  views: 'views',
  engagedViews: 'engaged',
  estimatedMinutesWatched: 'minutes',
  averageViewDuration: 'watched',
  averageViewPercentage: 'percent',
}

// Reports that a channel and a single video both have. Each goes by its own name
// where it couldn't be read.
const unsplit = 'no subscribed'
function counters(e: Env, a: Account, ask: Ask, span: Span, video?: string) {
  const count = async (
    dimension: string,
    metric: string,
    { filters = '', ...rest }: Record<string, string> = {},
  ): Promise<Count[]> =>
    (
      await reports(ask, span, {
        dimensions: dimension,
        metrics: metric,
        ...rest,
        ...((filters || video) && {
          filters: [filters, video && 'video==' + video]
            .filter(Boolean)
            .join(';'),
        }),
      })
    )
      .map((r) => ({ key: String(r[dimension]), value: number(r[metric]) ?? 0 }))
      .filter((r) => r.value > 0)
      .sort((x, y) => y.value - x.value)
  const none: Count[] = []
  const top = { sort: '-views', maxResults: '8' }
  const list = (name: string, answer: Promise<Count[]>) =>
    ask.optional(answer, none, name)
  const from = (name: string, source: string) =>
    list(
      name,
      count('insightTrafficSourceDetail', 'views', {
        filters: 'insightTrafficSourceType==' + source,
        ...top,
      }),
    )
  // YouTube never has this one for some channels, and says so with an error. They
  // aren't asked again for a week, whatever the period or the video.
  const subscribed = async () => {
    const no = await recall(e, a, unsplit)
    if (no && Date.now() - no.at < 7 * 86400000) return none
    try {
      return await count('subscribedStatus', 'views')
    } catch (error) {
      if (error instanceof Refusal && error.code === 'missing')
        await keep(e, a, unsplit, {})
      throw error
    }
  }
  return {
    ages: () => list('ages', count('ageGroup', 'viewerPercentage')),
    genders: () => list('genders', count('gender', 'viewerPercentage')),
    services: () =>
      list('services', count('sharingService', 'shares')).then((rows) =>
        rows.slice(0, 8),
      ),
    sources: () =>
      list('sources', count('insightTrafficSourceType', 'views')).then((rows) =>
        rows.slice(0, 8),
      ),
    countries: () => list('countries', count('country', 'views', top)),
    cities: () => list('cities', count('city', 'views', top)),
    devices: () => list('devices', count('deviceType', 'views')),
    searches: () => from('searches', 'YT_SEARCH'),
    sites: () => from('sites', 'EXT_URL'),
    subscribed: () => list('subscribed', subscribed()),
  }
}

export async function overview(
  e: Env,
  a: Account,
  ask: Ask,
  days: number,
): Promise<Overview> {
  const channel = async () => {
    await spend(e, a.owner, 1)
    return ask(data + 'channels?part=statistics&mine=true')
  }
  const [{ rows, now, before }, about] = await Promise.all([
    byDay(ask, days),
    ask.optional(channel(), null, 'followers'),
  ])
  const totals = (span: Span) =>
    reports(ask, span, { metrics: Object.keys(ytTotals).join() }).then(
      ([row]) => named(row ?? {}, ytTotals),
    )
  const of = counters(e, a, ask, now)
  // Channels that earn nothing are refused, which isn't a problem.
  const earnings = (span: Span) =>
    ask.optional(
      either<Stats>(
        [money, { estimatedRevenue: money.estimatedRevenue }].map(
          (names) => () =>
            reports(ask, span, { metrics: Object.keys(names).join() }).then(
              ([row]) => named(row ?? {}, names),
            ),
        ),
        {},
      ),
      {},
      'totals',
    )
  const earns = extrasOf(a).includes('revenue')
  const nothing: Stats = {}
  const [
    current,
    previous,
    sources,
    countries,
    cities,
    ages,
    genders,
    formats,
    searches,
    subscribed,
    devices,
    sites,
    services,
    earned,
    earnedBefore,
  ] = await Promise.all([
    // The page is about these, so there's none without them.
    totals(now),
    ask.optional(totals(before), nothing, 'totals'),
    of.sources(),
    of.countries(),
    of.cities(),
    of.ages(),
    of.genders(),
    ask.optional(
      reports(ask, now, {
        dimensions: 'creatorContentType',
        metrics: Object.keys(perFormat).join(),
      }),
      [],
      'formats',
    ),
    of.searches(),
    of.subscribed(),
    of.devices(),
    of.sites(),
    of.services(),
    earns ? earnings(now) : nothing,
    earns ? earnings(before) : nothing,
  ])
  // Stories and what YouTube can't tell are both "other". The first of them has
  // the most views, and YouTube's averages can't be put together.
  const kinds = new Map<FormatName, Stats>()
  for (const r of formats.toSorted((x, y) => y.views - x.views))
    if (!kinds.has(formatOf(r))) kinds.set(formatOf(r), named(r, perFormat))
  return {
    ...now,
    ...subscribersOf(about?.items?.[0]),
    totals: {
      ...Object.fromEntries(
        Object.values(ytTotals).map((name) => [
          name,
          { now: current[name], before: previous[name] ?? null },
        ]),
      ),
      ...(earns &&
        Object.fromEntries(
          Object.values(money).map((name) => [
            name,
            { now: earned[name] ?? null, before: earnedBefore[name] ?? null },
          ]),
        )),
    },
    daily: daily(rows, now),
    sources,
    ages: ages
      // As in age18-24 and age65-.
      .map((x) => ({
        ...x,
        key: x.key.replace(/^age/, '').replace(/-$/, '+'),
      }))
      .sort((x, y) => x.key.localeCompare(y.key)),
    genders: genders.map((x) => ({
      ...x,
      key: ['female', 'male'].includes(x.key) ? x.key : 'other',
    })),
    countries,
    cities,
    formats: [...kinds].map(([key, stats]) => ({ key, stats })),
    searches,
    subscribed,
    devices,
    sites,
    services,
  }
}

// YouTube's Data API has counters that are up to date, as text.
const counter = (x: unknown) =>
  typeof x === 'string' && /^\d+$/.test(x) ? Number(x) : null
// Hidden ones are still told to the channel itself, which is who is asking.
const subscribersOf = ({ statistics: s }: any = {}) => ({
  followers:
    s?.hiddenSubscriberCount && s.subscriberCount === '0'
      ? null
      : counter(s?.subscriberCount),
  ...(s?.hiddenSubscriberCount && { hidden: true }),
})
const live = (statistics: any): Stats => ({
  views: counter(statistics?.viewCount),
  likes: counter(statistics?.likeCount),
  comments: counter(statistics?.commentCount),
})

const data = 'https://www.googleapis.com/youtube/v3/'
const videoParts = {
  part: 'snippet,contentDetails,status,statistics,player,liveStreamingDetails',
  // Only with these does YouTube tell a video's shape.
  maxWidth: '1000',
  maxHeight: '1000',
}
// YouTube takes 50 videos at once.
const pagesOf = (ids: string[]) =>
  Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) =>
    ids.slice(i * 50, i * 50 + 50),
  )
async function videosOf(e: Env, a: Account, ask: Ask, ids: string[]) {
  const pages = pagesOf(ids)
  if (pages.length) await spend(e, a.owner, pages.length)
  const answers = await Promise.all(
    pages.map((page) =>
      ask(data + 'videos?' + new URLSearchParams({ ...videoParts, id: page.join() })),
    ),
  )
  return new Map<string, any>(
    answers.flatMap((r) => r.items ?? []).map((v: any) => [v.id, v]),
  )
}
// One that isn't out yet, or never will be, is no post.
const badUploadStatus = new Set(['failed', 'rejected', 'deleted'])
const isOut = (v: any) =>
  !(Date.parse(v.status?.publishAt) > Date.now()) &&
  !badUploadStatus.has(v.status?.uploadStatus) &&
  v.snippet?.liveBroadcastContent !== 'upcoming'
const publishedAt = (v: any) => Date.parse(v.snippet?.publishedAt)
function postOf(v: any, stats: Stats, format?: FormatName): Post {
  const { snippet: s = {}, status = {}, player = {} } = v
  const [wide, high] = [player.embedWidth, player.embedHeight].map(Number)
  // YouTube takes days to say what it counts as a Short. Until then, its shape
  // and length decide the link, which works for other videos too.
  const short =
    format === 'short' ||
    (!format && high >= wide && seconds(v.contentDetails?.duration) <= 180)
  return {
    id: String(v.id),
    title: String(s.title ?? ''),
    kind: 'video',
    ...(format && { format }),
    ...(s.liveBroadcastContent === 'live'
      ? { state: 'live' }
      : ['private', 'unlisted'].includes(status.privacyStatus) && {
          state: status.privacyStatus,
        }),
    at: publishedAt(v),
    link:
      'https://www.youtube.com/' +
      (short ? 'shorts/' : 'watch?v=') +
      encodeURIComponent(v.id),
    image: web(s.thumbnails?.medium?.url ?? s.thumbnails?.default?.url),
    stats: {
      ...stats,
      ...(s.liveBroadcastContent === 'live' && {
        watching: counter(v.liveStreamingDetails?.concurrentViewers),
      }),
    },
  }
}
// The channel with its counters, and the list that all its uploads are on.
async function channelOf(e: Env, a: Account, ask: Ask) {
  await spend(e, a.owner, 1)
  const r = await ask(
    data + 'channels?part=statistics,contentDetails&mine=true',
  )
  const about = r.items?.[0]
  return {
    ...subscribersOf(about),
    views: counter(about?.statistics?.viewCount),
    list: String(about?.contentDetails?.relatedPlaylists?.uploads ?? ''),
  }
}
async function itemsOf(
  ask: Ask,
  playlistId: string,
  rest: Record<string, string>,
): Promise<{ items?: any[]; nextPageToken?: string }> {
  if (!playlistId) return {}
  const query = { part: 'contentDetails', playlistId, ...rest }
  // A channel without any uploads may not have the list it names.
  return part(ask(data + 'playlistItems?' + new URLSearchParams(query)), {})
}
// The newest uploads, back to a moment, as far as two pages go.
async function uploads(
  e: Env,
  a: Account,
  ask: Ask,
  playlist: string,
  since: number,
) {
  const ids: string[] = []
  let page = ''
  for (let n = 0; n < 2; n++) {
    await spend(e, a.owner, 1)
    const r = await itemsOf(ask, playlist, {
      maxResults: '50',
      ...(page && { pageToken: page }),
    })
    const list: any[] = (r.items ?? []).map((x: any) => x.contentDetails)
    ids.push(
      ...list
        .filter((x) => !(Date.parse(x?.videoPublishedAt) < since))
        .map((x) => String(x?.videoId)),
    )
    page = r.nextPageToken ?? ''
    // The newest are first. Some have no date, such as private ones.
    const dates = list.map((x) => x?.videoPublishedAt).filter(Boolean)
    if (!page || Date.parse(dates.at(-1)) < since) return { ids, more: false }
  }
  return { ids, more: true }
}

const limit = 100
export async function posts(
  e: Env,
  a: Account,
  ask: Ask,
  days: number,
  listed: () => Promise<Post[]>,
): Promise<Posts> {
  const none = { ids: [] as string[], more: false }
  // Without PostDrop's share, the kept lists tell which videos there are.
  const unlessSpent = <T>(answer: Promise<T>, otherwise: T) =>
    ask.optional(
      answer.catch((error) => {
        if (!spent(error)) throw error
        ask.lacks(error)
        return otherwise
      }),
      otherwise,
      'posts',
    )
  const [{ now }, channel] = await Promise.all([
    byDay(ask, days),
    unlessSpent(channelOf(e, a, ask), null),
  ])
  const since = midnight(now.from)
  const { subscribersLost: _, ...names } = ytTotals
  let problem = ''
  // The videos come from two places, and either of them is worth showing.
  const [rows, recent, sent] = await Promise.all([
    reports(ask, now, {
      dimensions: 'video',
      metrics: Object.keys(names).join(),
      sort: '-views',
      maxResults: String(limit),
    }).catch((error) => {
      if (!refused(error)) ask.lacks(error, 'posts')
      else if (error.code === 'statistics') throw error
      else
        problem =
          'YouTube’s reports couldn’t be read, so only videos from this period are here, without watch time.'
      return [] as Row[]
    }),
    channel
      ? unlessSpent(uploads(e, a, ask, channel.list, since), none)
      : none,
    // YouTube's list can be a moment behind what was just posted here.
    published(e, a, since),
  ])
  const watched = rows.map((r) => String(r.video))
  const ids = [...new Set([...watched, ...recent.ids, ...sent])]
  if (!ids.length) ask.nothing()
  const earns = extrasOf(a).includes('revenue')
  const best = { sort: '-views', maxResults: String(limit) }
  const some = { filters: 'video==' + watched.join() }
  const kindsOf = (params: Record<string, string>) => () =>
    reports(ask, now, {
      dimensions: 'video,creatorContentType',
      metrics: 'views',
      ...params,
    })
  const nothing = new Map<string, { shown: Post }>()
  const [{ videos, had }, kinds, earned] = await Promise.all([
    videosOf(e, a, ask, ids).then(
      (videos) => ({ videos, had: nothing }),
      async (error) => {
        if (!spent(error)) throw error
        const list = await listed()
        // Those that were new then aren't in the reports yet.
        const also = list.filter((p) => p.at >= since).map((p) => p.id)
        const all = [...new Set([...also, ...ids])]
        const had = await remembered(ask, list, all, 'numbers')
        if (!had.size) throw error
        ask.lacks(error)
        return { videos: new Map<string, any>(), had }
      },
    ),
    watched.length
      ? ask.optional(
          either<Row[]>([kindsOf(some), kindsOf(best)], []),
          [],
          'numbers',
        )
      : [],
    earns && watched.length
      ? ask.optional(
          reports(ask, now, {
            dimensions: 'video',
            metrics: 'views,estimatedRevenue',
            ...best,
          }),
          [],
          'numbers',
        )
      : [],
  ])
  // One that was live first has two rows, and the most watched one counts.
  const formats = new Map(
    kinds
      .toSorted((x, y) => x.views - y.views)
      .map((r) => [r.video, formatOf(r)]),
  )
  const revenue = new Map(
    earned.map((r) => [r.video, number(r.estimatedRevenue)]),
  )
  const found = new Map(rows.map((r) => [String(r.video), r]))
  // A deleted video still has views, but nothing to show.
  const known: { shown: Post; counts: Stats }[] = [
    ...[...videos.values()].filter(isOut).map((v) => ({
      shown: postOf(v, {}, formats.get(v.id)),
      counts: live(v.statistics),
    })),
    ...[...had.values()].map(({ shown: { stats, ...rest } }) => ({
      shown: { ...rest, format: formats.get(rest.id) ?? rest.format, stats: {} },
      counts: stats,
    })),
  ]
  const end = midnight(now.to)
  return {
    ...now,
    posts: known
      .filter(({ shown }) => found.has(shown.id) || shown.at >= since)
      .map(({ shown, counts }): Post => {
        const { id, at } = shown
        const row = found.get(id)
        const reported: Stats = {
          ...named(row ?? {}, names),
          ...(earns && { revenue: revenue.get(id) ?? null }),
        }
        // All that ever happened to it is part of the period, so what YouTube
        // counts right now is right, and days ahead of its reports.
        const current = at >= since ? counts : null
        const stats: Stats = { ...reported }
        if (current) {
          for (const key in current)
            stats[key] = current[key] ?? reported[key]
        }
        Object.assign(stats, shown.stats)
        return {
          ...shown,
          stats,
          ...(current && { live: true }),
          ...(!row && at >= end && { waiting: true }),
        }
      })
      .sort((x, y) => (y.stats.views ?? -1) - (x.stats.views ?? -1)),
    more: rows.length === limit || recent.more,
    ...(problem && { problem }),
  }
}

// The channel and its newest videos. They change far less often than their
// counters, which are free to ask for, so they're kept for a few minutes.
export type Shelf = {
  followers: number | null
  hidden?: boolean
  views: number | null
  posts: Post[]
  // All that was looked at, also what isn't out yet.
  ids: string[]
}
const shown = 5
export async function shelf(
  e: Env,
  a: Account,
  ask: Ask,
  // What was posted here lately, since YouTube's list can be a moment behind.
  sent: string[],
): Promise<Shelf> {
  const { list, ...channel } = await channelOf(e, a, ask)
  const ids = new Set<string>()
  const out: any[] = []
  let page = ''
  // Those that are planned are on the list too, ahead of what is out already.
  for (let n = 0; n < 2 && out.length < shown; n++) {
    await spend(e, a.owner, 1)
    const r = await itemsOf(ask, list, {
      maxResults: '50',
      ...(page && { pageToken: page }),
    })
    const found = (r.items ?? []).map((x) => String(x.contentDetails?.videoId))
    // As many as one call takes.
    const next = [...new Set([...(n ? [] : sent), ...found])]
      .filter((id) => !ids.has(id))
      .slice(0, 50)
    for (const id of next) ids.add(id)
    const known = await videosOf(e, a, ask, next)
    out.push(...[...known.values()].filter(isOut))
    page = r.nextPageToken ?? ''
    if (!page) break
  }
  return {
    ...channel,
    ids: [...ids],
    posts: out
      .map((v) => ({ ...postOf(v, live(v.statistics)), live: true }))
      .sort((x, y) => y.at - x.at)
      .slice(0, shown),
  }
}
// Up to 50 videos at once, from an allowance of their own.
const countersOf = (ask: Ask, ids: string[]): Promise<any[]> =>
  ask(
    'https://youtube.googleapis.com/youtube/v3/videos:batchGetStats?' +
      new URLSearchParams({
        part: 'id,contentDetails,statistics',
        id: ids.join(),
      }),
  ).then((r) => r.items ?? [])
export const glance = async (ask: Ask, ids: string[]) =>
  new Map<string, Stats>(
    (await countersOf(ask, ids)).map((v) => [String(v.id), live(v.statistics)]),
  )
export async function latest(
  e: Env,
  a: Account,
  ask: Ask,
  { ids: _, ...kept }: Shelf,
): Promise<Latest> {
  if (!kept.posts.length) return kept
  const ids = kept.posts.map((p) => p.id)
  let problem = ''
  const now = await either(
    [
      () =>
        glance(ask, ids).catch((error) => {
          if (lostAccess(error) || refused(error)) throw error
          // This allowance is apart from the others, so it's no reason to rest.
          problem = 'These counts are from a few minutes ago. ' + error.message
          return new Map<string, Stats>()
        }),
      // The same numbers, from the allowance that everything else shares.
      async () =>
        new Map(
          [...(await videosOf(e, a, ask, ids))].map(([id, v]) => [
            id,
            live(v.statistics),
          ]),
        ),
    ],
    new Map<string, Stats>(),
  )
  return {
    ...kept,
    ...(problem && { problem }),
    posts: kept.posts.map((p) => {
      const stats = now.get(p.id)
      return {
        ...p,
        stats: Object.fromEntries(
          Object.entries(p.stats).map(([name, n]) => [name, stats?.[name] ?? n]),
        ),
      }
    }),
  }
}

// Hours, minutes and seconds, as in PT1M5S.
export function seconds(duration: unknown) {
  const [, d, h, m, s] =
    /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(
      String(duration),
    ) ?? []
  return ((+(d ?? 0) * 24 + +(h ?? 0)) * 60 + +(m ?? 0)) * 60 + +(s ?? 0)
}
const percent = (x: unknown) => {
  const n = number(x)
  return n === null ? null : n * 100
}
export const videoId = z.string().regex(/^[\w-]{1,20}$/)
// PostDrop's share for today is used up. YouTube's own limit is another thing.
const spent = (error: unknown) =>
  error instanceof Refusal &&
  error.code === 'busy' &&
  !(error instanceof Limited)
// Without that share, a video is as it was on one of the lists. Its counts have an
// allowance of their own.
async function remembered(
  ask: Ask,
  had: Post[],
  ids: string[],
  name: string,
): Promise<Map<string, { shown: Post; length: number }>> {
  const known = new Map<string, Post>()
  for (const p of had) if (!known.has(p.id)) known.set(p.id, p)
  const now = new Map<string, any>()
  const there: string[] = []
  await Promise.all(
    pagesOf(ids.filter((id) => known.has(id))).map(async (page) => {
      const items = await ask.optional(countersOf(ask, page), [], name)
      for (const v of items) now.set(String(v.id), v)
      // One that only the others have counts for was deleted.
      const deleted = (id: string) =>
        items.length > 0 && !now.has(id) && known.get(id)!.state !== 'private'
      there.push(...page.filter((id) => !deleted(id)))
    }),
  )
  return new Map(
    there.map((id) => {
      const { waiting: _, live: __, ...rest } = known.get(id)!
      const v = now.get(id)
      return [
        id,
        {
          shown: { ...rest, stats: live(v?.statistics) },
          // Here it's only in seconds, as in 3.5s.
          length: Number.parseFloat(v?.contentDetails?.duration) || 0,
        },
      ]
    }),
  )
}
// The video as it is now.
async function current(
  e: Env,
  a: Account,
  ask: Ask,
  id: string,
  listed: () => Promise<Post[]>,
): Promise<{ shown: Post; length: number; streamed: boolean }> {
  try {
    const v = (await videosOf(e, a, ask, [id])).get(id)
    if (v?.snippet?.channelId !== a.external)
      throw new Refusal('gone', 'This video isn’t on the channel anymore.', 404)
    return {
      shown: postOf(v, live(v.statistics)),
      length: seconds(v.contentDetails?.duration),
      streamed:
        !!v.liveStreamingDetails && v.snippet.liveBroadcastContent !== 'live',
    }
  } catch (error) {
    if (!spent(error)) throw error
    const found = (await remembered(ask, await listed(), [id], 'now')).get(id)
    if (!found) throw error
    ask.lacks(error, found.shown.stats.views === null ? 'now' : undefined)
    return { ...found, streamed: found.shown.format === 'live' }
  }
}
export async function detail(
  e: Env,
  a: Account,
  ask: Ask,
  days: number,
  video: string,
  listed: () => Promise<Post[]>,
): Promise<Omit<Detail, 'readings'>> {
  const earliestFrom = spans('youtube', days).now.from
  const [{ shown, length, streamed }, { rows, now: whole }, allReach, ordered] =
    await Promise.all([
      current(e, a, ask, video, listed),
      byDay(ask, days, video),
      reachOf(e, a.id, video, earliestFrom),
      counting(e, a.id),
    ])
  const reach = allReach.filter((r) => r.day >= whole.from)
  const { at } = shown
  // Days before it was there would look like days nobody watched.
  const born = dayOf(at)
  const span = {
    from: born > whole.from ? (born > whole.to ? whole.to : born) : whole.from,
    to: whole.to,
  }
  const of = counters(e, a, ask, whole, video)
  const earns = extrasOf(a).includes('revenue')
  const [
    totalled,
    sources,
    searches,
    countries,
    cities,
    devices,
    subscribed,
    moments,
    [earned],
    [crowd],
  ] = await Promise.all([
    ask.optional(
      reports(ask, whole, {
        metrics: Object.keys(ytTotals).join(),
        ...only(video),
      }),
      [],
      'stats',
    ),
    of.sources(),
    of.searches(),
    of.countries(),
    of.cities(),
    of.devices(),
    of.subscribed(),
    ask.optional(
      reports(ask, whole, {
        dimensions: 'elapsedVideoTimeRatio',
        metrics: 'audienceWatchRatio,relativeRetentionPerformance',
        filters: 'video==' + video,
        sort: 'elapsedVideoTimeRatio',
      }),
      [],
      'moments',
    ),
    earns
      ? ask.optional(
          reports(ask, whole, { metrics: 'estimatedRevenue', ...only(video) }),
          [],
          'stats',
        )
      : [],
    // While it was live, however long ago that is.
    streamed && born <= whole.to
      ? ask.optional(
          reports(
            ask,
            { from: born, to: whole.to },
            {
              metrics: 'averageConcurrentViewers,peakConcurrentViewers',
              ...only(video),
            },
          ),
          [],
          'stats',
        )
      : [],
  ])
  const totals: Row | undefined = totalled[0]
  const waiting =
    !totals &&
    !ask.gaps()?.missing.includes('stats') &&
    at >= midnight(whole.to)
  return {
    ...span,
    post: { ...shown, live: true, ...(waiting ? { waiting } : {}) },
    now: shown.stats,
    ...(totals && {
      stats: {
        ...named(totals, ytTotals),
        ...(earns && { revenue: number(earned?.estimatedRevenue) }),
        ...(crowd && {
          average: number(crowd.averageConcurrentViewers),
          peak: number(crowd.peakConcurrentViewers),
        }),
      },
    }),
    daily: daily(rows, span),
    sources,
    searches,
    countries,
    cities,
    devices,
    subscribed,
    moments: moments.map((r) => ({
      at: Number(r.elapsedVideoTimeRatio) * length,
      watching: percent(r.audienceWatchRatio),
      against: percent(r.relativeRetentionPerformance),
    })),
    reach,
    counting: ordered,
  }
}
