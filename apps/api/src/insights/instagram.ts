import { graph } from '../accounts/accounts'
import type { connections } from '../db/schema'
import {
  denied,
  either,
  maybe,
  number,
  odd,
  part,
  refused,
  some,
  sum,
  web,
  type Ask,
} from './ask'
import { patched } from './kept'
import { Refusal } from '../shared'
import {
  crowds,
  began,
  dayOf,
  daysIn,
  midnight,
  period,
  shares,
  shift,
  spans,
  type Audience,
  type Count,
  type Days,
  type Detail,
  type Latest,
  type Overview,
  type People,
  type Post,
  type Posts,
  type Span,
  type Stats,
  type Total,
} from './statistics'

type Env = CloudflareBindings
type Account = typeof connections.$inferSelect

const hour = 3600000
// Instagram answers for at most 30 days at a time. In autumn, when the clocks
// change, those are an hour longer than it takes.
const longest = 30 * 86400
type Window = { since: number; until: number }
function windows({ from, to }: Span, apart = false) {
  const list: Window[] = []
  for (let start = from; start <= to; start = shift(start, 30)) {
    const end = shift(start, 29)
    const since = midnight(start) / 1000
    const until = midnight(shift(end < to ? end : to, 1)) / 1000
    const middle = midnight(shift(start, 15)) / 1000
    if (until - since <= longest) list.push({ since, until })
    // Numbers of single days can be asked for in two parts. People who were
    // reached in both would count twice, so a total goes without that hour.
    else if (apart)
      list.push({ since, until: middle }, { since: middle, until })
    else list.push({ since, until: since + longest })
  }
  return list
}
// The 24 hours up to now. Without a window Instagram looks back as far, but this
// says so.
function lastDay(): Window {
  const until = Math.floor(Date.now() / 1000)
  return { since: until - 86400, until }
}
// What Instagram calls each number, and what PostDrop calls it.
const core = {
  views: 'views',
  reach: 'reach',
  total_interactions: 'interactions',
  likes: 'likes',
  comments: 'comments',
  saves: 'saves',
  shares: 'shares',
}
const known = {
  accounts_engaged: 'engagers',
  profile_views: 'visits',
  website_clicks: 'clicks',
  profile_links_taps: 'taps',
  reposts: 'reposts',
  replies: 'replies',
}
// Newer ones, which Instagram may not have for every account.
const newer = { ...known, viewers: 'viewers', total_views: 'everywhere' }
type Names = Record<string, string>
// Each counts a person once, so two windows of them can't be added up.
const people = ['reach', 'viewers', 'engagers']
const inside = (list: any[], name: string) => {
  for (let i = 0; i < list.length; i++) {
    const m = list[i]
    if (m.name === name)
      return number(m.total_value?.value ?? m.values?.[0]?.value)
  }
  return null
}
function named(list: any[], names: Names): Stats {
  const out: Stats = {}
  for (const ours of Object.values(names)) out[ours] = null
  for (let i = 0; i < list.length; i++) {
    const m = list[i]
    const ours = names[m.name]
    if (ours) out[ours] = number(m.total_value?.value ?? m.values?.[0]?.value)
  }
  return out
}
function rowsOf(m: any, by: string): Count[] {
  const { dimension_keys, results } = m?.total_value?.breakdowns?.[0] ?? {}
  // Some answers also name the timeframe, ahead of what was asked for.
  const at = (dimension_keys ?? []).indexOf(by)
  const name = (r: any) => String(r.dimension_values?.at(at) ?? '')
  return (results ?? [])
    .map((r: any) => ({
      // Instagram writes these in capitals, but not always. Cities are names.
      key: by === 'city' ? name(r) : name(r).toUpperCase(),
      value: number(r.value) ?? 0,
    }))
    .filter((r: Count) => r.key && r.value > 0)
}

// What came for each window. Only the last one has to come, since Instagram has
// nothing from before an account was a professional one. `doubt` is told where it
// doesn't say whether that's why.
const inEach = (
  list: Window[],
  read: (w: Window) => Promise<any[]>,
  doubt: () => void,
) =>
  Promise.all(
    list.map(async (w, i) => {
      try {
        return await read(w)
      } catch (e) {
        if (i === list.length - 1 || !(refused(e) || odd(e))) throw e
        if (odd(e)) doubt()
        return []
      }
    }),
  )
// The days of some windows. Those that follow each other are one span.
const daysOfAll = (list: Window[]) =>
  list.reduce<Span[]>((out, { since, until }) => {
    const [from, to] = [dayOf(since * 1000), dayOf(until * 1000 - 1000)]
    const last = out.at(-1)
    if (last && shift(last.to, 1) === from) last.to = to
    else out.push({ from, to })
    return out
  }, [])

function reader(e: Env, a: Account, ask: Ask) {
  const base = graph(e) + '/' + encodeURIComponent(a.external)
  const read = (params: Record<string, string | number>): Promise<any[]> =>
    ask(
      base +
        '/insights?' +
        new URLSearchParams(
          Object.entries(params).map(([k, v]) => [k, String(v)]),
        ),
    ).then((r) => r.data ?? [])
  const whole = (names: Names, window: Window) =>
    read({
      metric: Object.keys(names).join(),
      period: 'day',
      metric_type: 'total_value',
      ...window,
    })
  return { base, read, whole }
}

export async function overview(
  e: Env,
  a: Account,
  ask: Ask,
  days: number,
): Promise<Overview> {
  const { base, read, whole } = reader(e, a, ask)
  const now = period('instagram', days)
  const { rolling } = now
  const within = rolling ? [lastDay()] : windows(now)
  // Instagram keeps 90 days, so there's nothing to compare those with. Nor is
  // there for the last 24 hours, which aren't all counted yet.
  const before =
    days <= 30 && !rolling ? windows(spans('instagram', days).before) : null
  const totals = async (names: Names, list: Window[]) => ({
    names,
    list: await inEach(
      list,
      (w) => whole(names, w),
      () => ask.doubts('totals'),
    ),
  })
  type Totals = Awaited<ReturnType<typeof totals>>
  const noTotals: Totals = { names: {}, list: [] }
  // The usual ones are asked for apart, so that none of these can cost them.
  const further = (list: Window[]) =>
    ask.optional(
      either(
        [() => totals(newer, list), () => totals(known, list)],
        noTotals,
        () => ask.doubts('totals'),
      ),
      noTotals,
      'totals',
    )
  const apart = async (name: string, metric: string, by: string) => ({
    metric,
    by,
    list: await inEach(
      within,
      (w) =>
        read({
          metric,
          period: 'day',
          metric_type: 'total_value',
          breakdown: by,
          ...w,
        }),
      () => ask.doubts(name),
    ),
  })
  type Split = Awaited<ReturnType<typeof apart>>
  const noSplit: Split = { metric: '', by: '', list: [] }
  // Instagram's documentation has more than one name for some of these.
  const split = (name: string, metric: string, ...dimensions: string[]) =>
    ask.optional(
      either(
        dimensions.map((by) => () => apart(name, metric, by)),
        noSplit,
        () => ask.doubts(name),
      ),
      noSplit,
      name,
    )
  const seriesWindows = rolling ? [] : windows(now, true)
  const series = async (metric: string, winList: Window[]) => {
    const found = new Map<string, number>()
    const answers = await inEach(
      winList,
      (w) => read({ metric, period: 'day', metric_type: 'time_series', ...w }),
      () => ask.doubts('daily'),
    )
    if (answers.some((list) => !list.length)) ask.empty('daily')
    for (const [m] of answers)
      for (const v of m?.values ?? [])
        // The time given is when the day ended.
        if (number(v.value) !== null)
          found.set(dayOf(Date.parse(v.end_time) - 1000), v.value)
    return found
  }
  // Only the last 30 days have new followers by day.
  const recent = days <= 30
  const latest = { from: days < 30 ? now.from : shift(now.to, -28), to: now.to }
  const nothing = new Map<string, number>()
  // The last 24 hours have no days to show.
  const daysOf = (metric: string, winList: Window[]) =>
    rolling ? nothing : ask.optional(series(metric, winList), nothing, 'daily')
  const [
    profile,
    current,
    previous,
    more,
    moreBefore,
    reach,
    viewers,
    size,
    gained,
    follows,
    reached,
    seen,
    places,
    interacted,
    interactors,
  ] = await Promise.all([
    ask.optional(ask(base + '?fields=followers_count'), {}, 'followers'),
    // The page is about these, so there's none without them.
    totals(core, within),
    before ? ask.optional(totals(core, before), noTotals, 'totals') : noTotals,
    further(within),
    before ? further(before) : noTotals,
    daysOf('reach', seriesWindows),
    daysOf('viewers', seriesWindows),
    daysOf('active_follower_count', seriesWindows),
    recent ? daysOf('follower_count', windows(latest, true)) : nothing,
    split('totals', 'follows_and_unfollows', 'follow_type'),
    // People can't be added up beyond 30 days, but views can.
    recent ? split('sources', 'reach', 'follow_type') : noSplit,
    recent ? noSplit : split('subscribed', 'views', 'follower_type', 'follow_type'),
    split('places', 'views', 'media_product_type'),
    split('interacted', 'total_interactions', 'media_product_type'),
    split('interactors', 'total_interactions', 'follow_type'),
  ])
  const list = daysIn(now)
  const daily = (found: Map<string, number>) =>
    list.map((day) => found.get(day) ?? null)
  // Those Instagram has nothing at all for are left out, and the page says so.
  // Where a window lacks only some of it, all of that is unknown.
  const bareOf = ({ list }: Totals) => list.map((x) => !x.length)
  // Unless it says elsewhere that there was `none` of it.
  const usable = (
    name: string,
    list: any[][],
    bare: boolean[],
    none: (i: number) => boolean = () => false,
  ) => {
    const left = bare.every(Boolean) ? [] : bare
    const there = list.filter((x, i) => x.length && !left[i])
    const lacking = list.flatMap((x, i) => (x.length || none(i) ? [] : [i]))
    if (lacking.length) ask.empty(name)
    if (lacking.every((i) => bare[i])) return there
    if (there.length) ask.doubts(name)
    return []
  }
  const summed = ({ names, list }: Totals, bare: boolean[]): Stats => {
    const there = usable('totals', list, bare)
    return Object.fromEntries(
      Object.entries(names).map(([theirs, ours]) => [
        ours,
        // The same person can be reached in two windows, so reach has no sum.
        // Instagram leaves a number out of an answer when it's zero.
        people.includes(ours) && there.length > 1
          ? null
          : sum(there.map((x) => inside(x, theirs))),
      ]),
    )
  }
  const bare = bareOf(current)
  const barePrev = bareOf(previous)
  const without = bare.every(Boolean)
    ? []
    : daysOfAll(within.filter((_, i) => bare[i]))
  const [here, there] = [
    { ...summed(current, bare), ...summed(more, bare) },
    {
      ...summed(previous, barePrev),
      ...summed(moreBefore, barePrev),
    },
  ]
  const totalsOf: Record<string, Total> = Object.fromEntries(
    Object.keys(here).map((name) => [
      name,
      { now: here[name], before: there[name] ?? null },
    ]),
  )
  const counts = (name: string, { metric, by, list }: Split) => {
    const found = new Map<string, number>()
    const none = (i: number) =>
      !bare[i] && metric in core && !inside(current.list[i], metric)
    for (const [m] of usable(name, list, bare, none))
      for (const { key, value } of rowsOf(m, by))
        found.set(key, (found.get(key) ?? 0) + value)
    return [...found]
      .map(([key, value]) => ({ key, value }))
      .sort((x, y) => y.value - x.value)
  }
  const moved = new Map(
    counts('totals', follows).map(({ key, value }) => [key, value]),
  )
  return {
    ...now,
    ...(without.length > 0 && { without }),
    followers: number(profile.followers_count),
    totals: {
      ...totalsOf,
      gained: { now: moved.get('FOLLOWER') ?? null, before: null },
      lost: { now: moved.get('NON_FOLLOWER') ?? null, before: null },
    },
    daily: {
      ...(!rolling && { reach: daily(reach) }),
      ...(viewers.size > 0 && { viewers: daily(viewers) }),
      ...(gained.size > 0 && { gained: daily(gained) }),
      ...(size.size > 0 && { followers: daily(size) }),
    },
    sources: counts('sources', reached),
    ...(!recent && { subscribed: counts('subscribed', seen) }),
    places: counts('places', places),
    interacted: counts('interacted', interacted),
    interactors: counts('interactors', interactors),
  }
}

const fields =
  'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count'
const usual = {
  views: 'views',
  reach: 'reach',
  saved: 'saves',
  shares: 'shares',
  total_interactions: 'interactions',
}
const extra = {
  // Hidden like counts are missing from the post itself, but not from here.
  likes: 'likes',
  comments: 'comments',
  viewers: 'viewers',
  reposts: 'reposts',
}
const perKind = {
  reel: {
    usual: { ...usual, ig_reels_avg_watch_time: 'watched' },
    all: {
      ...usual,
      ...extra,
      ig_reels_avg_watch_time: 'watched',
      ig_reels_video_view_total_time: 'minutes',
      reels_skip_rate: 'skipped',
    },
  },
  post: {
    usual,
    all: { ...usual, ...extra, follows: 'gained', profile_visits: 'visits' },
  },
}
// Instagram measures time in milliseconds.
function timed(stats: Stats): Stats {
  const out = { ...stats }
  if (typeof out.watched === 'number') out.watched /= 1000
  if (typeof out.minutes === 'number') out.minutes /= 60000
  return out
}
// Reads posts' own numbers, one call each. `part` is what they're called in the
// answer.
function measurer(e: Env, ask: Ask, part = 'numbers') {
  const numbers = (id: string, names: Names) =>
    ask(
      graph(e) +
        '/' +
        encodeURIComponent(id) +
        '/insights?metric=' +
        Object.keys(names).join(),
    ).then((r) => {
      if (!r.data?.length) ask.empty(part)
      return timed(named(r.data ?? [], names))
    })
  // Instagram refuses all numbers over one it doesn't have. What it refused for
  // one post it would refuse for the others too, which would double the calls.
  const plain = { reel: false, post: false }
  let blank = 0
  let denials = 0
  async function read(m: any): Promise<Stats> {
    const kind = m.media_product_type === 'REELS' ? 'reel' : 'post'
    const { all, usual } = perKind[kind]
    const ways = [
      ...(plain[kind] || blank > 2 ? [] : [() => numbers(m.id, all)]),
      () =>
        numbers(m.id, usual).then(
          (stats) => {
            plain[kind] = true
            return stats
          },
          (error) => {
            // Posts from before the account was a professional one have none.
            blank++
            if (error instanceof Refusal && error.code === 'statistics')
              denials++
            throw error
          },
        ),
    ]
    return either<Stats>(ways, {}, () => ask.doubts(part))
  }
  return { read, denials: () => denials }
}
const post = (m: any, stats: Stats): Post => {
  const kind = m.media_product_type === 'REELS' ? 'reel' : 'post'
  const names = Object.values(perKind[kind].usual)
  return {
    id: String(m.id),
    title: String(m.caption ?? '').slice(0, 300),
    kind,
    at: Date.parse(m.timestamp),
    ...(m.username && { by: String(m.username) }),
    link: web(m.permalink),
    // A video's own address is no picture.
    image: web(
      m.thumbnail_url ?? (m.media_type === 'VIDEO' ? '' : m.media_url),
    ),
    stats: {
      ...Object.fromEntries(names.map((name) => [name, null])),
      ...stats,
      likes: number(m.like_count) ?? stats.likes ?? null,
      comments: number(m.comments_count) ?? stats.comments ?? null,
    },
  }
}
// Posts of others that this account is a collaborator on. Instagram doesn't let
// it read their statistics, but it gives some counts.
const extraCounts = {
  total_views_count: 'views',
  saved_count: 'saves',
  shares_count: 'shares',
  reposts_count: 'reposts',
}
export async function shared(
  e: Env,
  a: Account,
  ask: Ask,
  // Whether it gave those counts before, so an unclear error must be an outage.
  counted: boolean,
): Promise<Post[]> {
  const { base } = reader(e, a, ask)
  const oldest = Date.now() - 91 * 24 * hour
  const read = (names: string[]) => async () => {
    const found: any[] = []
    let after = ''
    for (let n = 0; n < 3; n++) {
      const query = {
        fields: [fields, 'username', ...names].join(),
        limit: '50',
        ...(after && { after }),
      }
      const { data = [], paging } = await ask(
        base + '/collaborative_media?' + new URLSearchParams(query),
      )
      found.push(...data)
      after = paging?.next ? String(paging.cursors?.after ?? '') : ''
      // No period goes back further.
      if (!after || Date.parse(data.at(-1)?.timestamp) < oldest) break
    }
    return found
  }
  const list = await either(
    [read(Object.keys(extraCounts)), read([])],
    [],
    (error) => {
      if (counted) throw error
    },
  )
  return list
    .map((m) =>
      post(
        m,
        Object.fromEntries(
          Object.entries(extraCounts).map(([theirs, ours]) => [
            ours,
            number(m[theirs]),
          ]),
        ),
      ),
    )
    .sort((x, y) => y.at - x.at)
}

// Each post's numbers take a call of their own, or two, and one request can only
// make so many. The ones before these are asked for next.
const most = 30
// What was posted between two moments, the newest first. A page can have fewer
// than were asked for and still not be the last one.
async function listed(ask: Ask, url: string, since: number, until: number) {
  const found: any[] = []
  let after = ''
  for (let n = 0; n < 3 && found.length <= most; n++) {
    const { data = [], paging } = await ask(
      url + (after && '&after=' + encodeURIComponent(after)),
    )
    const time = (m: any) => Date.parse(m.timestamp)
    for (const m of data) {
      const t = time(m)
      if (t >= since && t < until) found.push(m)
    }
    // The address Instagram gives for the next page has the access in it.
    after = paging?.next ? String(paging.cursors?.after ?? '') : ''
    if (!after || time(data.at(-1) ?? {}) < since)
      return { found, more: found.length > most }
  }
  return { found, more: true }
}
export async function posts(
  e: Env,
  a: Account,
  ask: Ask,
  days: number,
  older?: number,
): Promise<Posts> {
  const { base } = reader(e, a, ask)
  const now = period('instagram', days)
  const since = began(now)
  // Up to this very moment. Only the charts have to wait for whole days.
  const until = older ? older + 1000 : Infinity
  const { found, more } = await listed(
    ask,
    base +
      '/media?' +
      new URLSearchParams({
        fields,
        since: String(Math.floor(since / 1000)),
        ...(older && { until: String(until / 1000) }),
        limit: String(most + 1),
      }),
    since,
    until,
  )
  const posts = await measured(e, ask, found.slice(0, most))
  const last = posts.at(-1)?.at
  // Going on from where it is already would never end.
  const next = more && last !== older ? last : undefined
  return { ...now, posts, more: !!next, ...(next && { older: next }) }
}
// Posts together with their numbers, or with what there is of them.
async function measured(e: Env, ask: Ask, list: any[]) {
  const measure = measurer(e, ask)
  const done = await some(ask, list, measure.read)
  if (list.length && measure.denials() === list.length) throw denied()
  return list.map((m, i) => post(m, done[i] ?? {}))
}

export async function latest(
  e: Env,
  a: Account,
  ask: Ask,
  // Those it's only a collaborator on.
  others: Post[],
): Promise<Latest> {
  const { base, read, whole } = reader(e, a, ask)
  const [profile, posts, day, follows] = await Promise.all([
    ask.optional(ask(base + '?fields=followers_count'), {}, 'followers'),
    ask(base + '/media?' + new URLSearchParams({ fields, limit: '5' })).then(
      (list) => measured(e, ask, list.data ?? []),
    ),
    ask.optional(whole(core, lastDay()), [], 'day'),
    ask.optional(
      read({
        metric: 'follows_and_unfollows',
        period: 'day',
        metric_type: 'total_value',
        breakdown: 'follow_type',
        ...lastDay(),
      }),
      [],
      'day',
    ),
  ])
  const change = new Map(
    rowsOf(follows[0], 'follow_type').map((r) => [r.key, r.value]),
  )
  return {
    followers: number(profile.followers_count),
    posts: others.length ? merged(posts, others).slice(0, 5) : posts,
    // An empty answer means that there's nothing yet, which isn't zero.
    ...(day.length > 0 && {
      day: {
        ...named(day, core),
        gained: change.get('FOLLOWER') ?? null,
      },
    }),
  }
}

// Its own posts and those of others, which Instagram lists apart.
export const merged = (posts: Post[], others: Post[]) => {
  const ids = new Set(posts.map((p) => p.id))
  return [...posts, ...others.filter((p) => !ids.has(p.id))].sort(
    (x, y) => y.at - x.at,
  )
}

const withAds = {
  total_views: 'everywhere',
  total_viewers: 'everyone',
  total_likes: 'liked',
  total_comments: 'commented',
}
// One post, with what is too much to ask for all of them.
export const mediaId = /^\d{1,30}$/
export async function detail(
  e: Env,
  a: Account,
  ask: Ask,
  days: number,
  id: string,
): Promise<Omit<Detail, 'readings'>> {
  const own = graph(e) + '/' + encodeURIComponent(id)
  const numbers = (names: Names) =>
    ask(own + '/insights?metric=' + Object.keys(names).join()).then((r) =>
      named(r.data ?? [], names),
    )
  const m = await ask(own + '?fields=' + fields).catch((error) => {
    if (error instanceof Refusal && error.code === 'gone')
      throw new Refusal(
        'gone',
        'This post isn’t on Instagram anymore, or this account can no longer see it.',
        404,
      )
    throw error
  })
  const measure = measurer(e, ask, 'now')
  const [stats, everywhere, facebook] = await Promise.all([
    // A post always has some, so there's no doubt that these are missing.
    measure.read(m).catch((error): Stats => {
      ask.lacks(error, 'now')
      return {}
    }),
    // Including ads for it, and what people did on Facebook.
    ask.optional(
      either<Stats>(
        [() => numbers(withAds), () => numbers({ total_views: 'everywhere' })],
        {},
        () => ask.doubts('now'),
      ),
      {},
      'now',
    ),
    // Fails unless it was shared there.
    ask.optional(maybe(numbers({ facebook_views: 'facebook' }), {}), {}),
  ])
  if (measure.denials()) throw denied()
  const shown = post(m, stats)
  return {
    ...period('instagram', days),
    post: shown,
    now: { ...shown.stats, ...everywhere, ...facebook },
  }
}

const genders: Record<string, string> = { F: 'female', M: 'male' }
const demographics = {
  followers: 'follower_demographics',
  reached: 'reached_audience_demographics',
  engaged: 'engaged_audience_demographics',
}
export async function audience(
  e: Env,
  a: Account,
  ask: Ask,
): Promise<Audience> {
  const { base, read } = reader(e, a, ask)
  const lifetime = (metric: string, breakdown: string, rest = {}) =>
    read({
      metric,
      period: 'lifetime',
      metric_type: 'total_value',
      breakdown,
      ...rest,
    }).then(([m]) => rowsOf(m, breakdown))
  // Of the last 30 days, whatever the name says. Instagram only counts people
  // here, so the shares are worked out from those it knows something about.
  const counted = (metric: string, by: string) =>
    lifetime(metric, by, { timeframe: 'this_month' }).then((rows) => {
      if (!rows.length) ask.empty('crowds')
      return shares(rows)
    })
  const about = async (who: keyof typeof demographics, by: string) => {
    const metric = demographics[who]
    const none: Count[] = []
    const rows = await ask.optional(
      either(
        [
          // Instagram's own percentages, which it recommends.
          ...(who === 'followers'
            ? [
                async () => {
                  const rows = await lifetime(metric + '_percentage', by)
                  return rows.length ? rows : counted(metric, by)
                },
              ]
            : []),
          () => counted(metric, by),
        ],
        none,
      ),
      none,
      'crowds',
    )
    return rows.sort((x, y) => y.value - x.value)
  }
  const of = async (who: keyof typeof demographics): Promise<People> => {
    const [ages, sexes, countries, cities] = await Promise.all(
      ['age', 'gender', 'country', 'city'].map((by) => about(who, by)),
    )
    return {
      ages: ages.sort((x, y) => x.key.localeCompare(y.key)),
      genders: sexes.map((g) => ({ ...g, key: genders[g.key] ?? 'other' })),
      countries: countries.slice(0, 8),
      cities: cities.slice(0, 8),
    }
  }
  const today = dayOf(Date.now())
  const online = async () => {
    const [m] = await read({
      metric: 'online_followers',
      period: 'lifetime',
      since: midnight(shift(today, -28)) / 1000,
      until: midnight(today) / 1000,
    })
    const days: Record<string, unknown>[] = (m?.values ?? []).map(
      (v: any) => v.value ?? {},
    )
    if (!days.some((day) => Object.keys(day).length)) ask.empty('online')
    const sums = new Float64Array(24)
    const counts = new Uint32Array(24)
    for (const day of days)
      for (let h = 0; h < 24; h++) {
        const n = number(day[h])
        if (n !== null) {
          sums[h] += n
          counts[h]++
        }
      }
    return Array.from({ length: 24 }, (_, h) =>
      counts[h] ? Math.round(sums[h] / counts[h]) : null,
    )
  }
  const [hours, ...lists] = await Promise.all([
    ask.optional(online(), [], 'online'),
    ...crowds.map(of),
  ])
  const [followers, ...others] = lists.map((x) =>
    Object.values(x).some((rows) => rows.length),
  )
  const around = hours.some((n) => n !== null)
  if (!hours.length && !followers && !others.some(Boolean)) ask.nothing()
  if (!followers || !around) {
    // Instagram has it for everyone with 100 followers.
    const { followers_count } = await ask.optional(
      ask(base + '?fields=followers_count'),
      { followers_count: 0 },
    )
    if (followers_count >= 100) {
      if (!followers) ask.doubts('crowds')
      if (!around) ask.doubts('online')
    }
  }
  return {
    online: hours,
    crowds: Object.fromEntries(
      crowds.map((who, i) => [who, lists[i]]),
    ) as Audience['crowds'],
  }
}

const story = {
  views: 'views',
  reach: 'reach',
  replies: 'replies',
  shares: 'shares',
  total_interactions: 'interactions',
}
const wholeStory = {
  ...story,
  reposts: 'reposts',
  follows: 'gained',
  profile_visits: 'visits',
  link_clicks: 'clicks',
}
const moves = {
  TAP_FORWARD: 'forward',
  TAP_BACK: 'back',
  TAP_EXIT: 'exits',
  SWIPE_FORWARD: 'next',
}
// How people left a story, or null where Instagram doesn't tell. It leaves out
// what nobody did, which is only sure if it says something else.
function stepsOf(answer: any[]): Stats {
  const rows = rowsOf(answer[0], 'story_navigation_action_type')
  const found = new Map(rows.map((r) => [r.key, r.value]))
  const sure = rows.length
    ? Object.keys(moves).some((name) => found.has(name))
    : inside(answer, 'navigation') === 0
  return Object.fromEntries(
    Object.entries(moves).map(([theirs, ours]) => [
      ours,
      sure ? (found.get(theirs) ?? 0) : null,
    ]),
  )
}
// Those of the last 24 hours, the newest first. Each takes two calls, so there
// can't be more.
const mostStories = 15
export async function stories(
  e: Env,
  a: Account,
  ask: Ask,
  pick = (up: any[]) => up.slice(0, mostStories),
) {
  const { base } = reader(e, a, ask)
  const list = await ask(
    base +
      '/stories?' +
      new URLSearchParams({
        fields: 'id,caption,media_type,permalink,thumbnail_url,media_url,timestamp',
        limit: '100',
      }),
  )
  const up: any[] = (list.data ?? [])
    .map((m: any) => ({ m, at: Date.parse(m.timestamp) }))
    .sort((x: any, y: any) => y.at - x.at)
    .map((x: any) => x.m)
  const chosen = pick(up)
  const read = (id: string, query: string) =>
    ask(graph(e) + '/' + encodeURIComponent(id) + '/insights?' + query).then(
      (r): any[] => r.data ?? [],
    )
  // No views at all means that too few people saw it, and none known that there
  // are no numbers.
  const nobody: Stats = {}
  const unknown: Stats = { views: null }
  const wholeStoryQuery = 'metric=' + Object.keys(wholeStory).join()
  const storyQuery = 'metric=' + Object.keys(story).join()
  let plain = false
  const numbers = (id: string, names: Names, query: string) => () =>
    read(id, query).then(
      (list) => named(list, names),
      (error) => {
        if (error instanceof Refusal && error.code === 'few') return nobody
        throw error
      },
    )
  const done = await some(ask, chosen, async (m): Promise<Stats> => {
    const ways = plain
      ? [numbers(m.id, story, storyQuery)]
      : [
          numbers(m.id, wholeStory, wholeStoryQuery),
          () =>
            numbers(m.id, story, storyQuery)().then((s) => {
              plain = true
              return s
            }),
        ]
    const [stats, left] = await Promise.all([
      either<Stats>(ways, unknown, () => ask.doubts('numbers')),
      ask.optional(
        read(m.id, 'metric=navigation&breakdown=story_navigation_action_type'),
        [],
        'numbers',
      ),
    ])
    return { ...stats, ...stepsOf(left) }
  })
  return {
    posts: chosen.map(
      (m, i): Post => ({
        id: String(m.id),
        title: String(m.caption ?? '').slice(0, 300),
        kind: 'story',
        at: Date.parse(m.timestamp),
        link: web(m.permalink),
        image: web(
          m.thumbnail_url ?? (m.media_type === 'VIDEO' ? '' : m.media_url),
        ),
        stats: done[i] ?? unknown,
      }),
    ),
    ...(up.length > chosen.length && { all: up.length }),
  }
}

// The total of every day, which Instagram only gives for one range at a time.
const everyDay = {
  views: 'views',
  total_interactions: 'interactions',
  likes: 'likes',
  comments: 'comments',
  saves: 'saves',
  shares: 'shares',
}
// `short` is one whose views didn't come the last time.
export type Known = Record<string, { at: number; stats: Stats; short?: true }>
const atOnce = 30
// Instagram can take up to two days to count one, so what was read before that
// isn't final, however long ago it was. It can be later still with any of them.
const due = (day: string, had?: Known[string]) => {
  if (!had) return true
  const age = Date.now() - had.at
  if (had.at < midnight(shift(day, 3))) return age > hour
  return !!had.short && age > 24 * hour
}
export async function byDay(
  e: Env,
  a: Account,
  ask: Ask,
  days: number,
  before: Known,
): Promise<{ data: Days; known: Known }> {
  const { whole } = reader(e, a, ask)
  const { now } = spans('instagram', days)
  const list = daysIn(now)
  const wanted = list.filter((day) => due(day, before[day])).reverse()
  const found = await some(ask, wanted.slice(0, atOnce), async (day) => {
    const window = {
      since: midnight(day) / 1000,
      until: midnight(shift(day, 1)) / 1000,
    }
    const answer = await part(whole(everyDay, window), [])
    const stats = named(answer, everyDay)
    return {
      day,
      at: Date.now(),
      // A number that was there once doesn't become unknown.
      stats: patched(stats, before[day]?.stats) as Stats,
      ...(stats.views === null && { short: true as const }),
    }
  })
  // Those Instagram no longer has are of no use either.
  const oldest = spans('instagram', 90).now.from
  const known: Known = Object.fromEntries([
    ...Object.entries(before).filter(([day]) => day >= oldest),
    ...found
      .filter((x) => x !== undefined)
      .map(({ day, ...rest }) => [day, rest]),
  ])
  if (!list.some((day) => known[day])) ask.nothing()
  return {
    known,
    data: {
      ...now,
      daily: Object.fromEntries(
        Object.values(everyDay).map((name) => [
          name,
          list.map((day) => known[day]?.stats[name] ?? null),
        ]),
      ),
      // Those that failed are asked for the next time this is opened.
      left: ask.gaps() ? 0 : Math.max(0, wanted.length - atOnce),
    },
  }
}

// The few numbers whose growth is kept, in a single call.
export const glance = (e: Env, ask: Ask, id: string): Promise<Stats> => {
  const names = { views: 'views', likes: 'likes', comments: 'comments' }
  return ask(
    graph(e) +
      '/' +
      encodeURIComponent(id) +
      '/insights?metric=' +
      Object.keys(names).join(),
  ).then((r) => named(r.data ?? [], names))
}
