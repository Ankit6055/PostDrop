import {
  crowds,
  dayOf,
  began,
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
  type Reading,
  type Span,
  type Stats,
  type Stories,
} from './statistics'

// Made-up statistics for the demo. The same account and day always give the
// same numbers, so every period agrees with the others.
type Account = { provider: string; external: string }
function seed(text: string) {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}
// Between 0 and 1.
function chance(text: string) {
  let t = seed(text) + 0x6d2b79f5
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const dayNumber = (day: string) => Math.round(Date.parse(day) / 86400000)
// Grows slowly, does better on weekends, and has a good day now and then.
function viewsWith(external: string, base: number, day: string) {
  const n = dayNumber(day)
  // 1970-01-01 was a Thursday (4); Sunday = 0, Saturday = 6.
  const dow = (((n + 4) % 7) + 7) % 7
  const weekend = dow === 0 || dow === 6 ? 1.25 : 1
  const luck = chance(external + n)
  return Math.round(
    base *
      (1 + (n - 20800) / 900) *
      weekend *
      (0.65 + 0.6 * luck) *
      (luck > 0.93 ? 2.4 : 1),
  )
}
const views = (a: Account, day: string) =>
  viewsWith(a.external, 900 + 5200 * chance(a.external), day)
const partOfViews = (
  external: string,
  day: string,
  dayViews: number,
  name: string,
  share: number,
) =>
  Math.round(
    dayViews * share * (0.75 + 0.5 * chance(external + day + name)),
  )
const rates: Record<string, number> = {
  reach: 0.62,
  likes: 0.052,
  comments: 0.005,
  saves: 0.011,
  shares: 0.014,
  gained: 0.0062,
  lost: 0.0017,
  engaged: 0.71,
  reposts: 0.003,
  replies: 0.0012,
  engagers: 0.058,
  visits: 0.021,
  clicks: 0.0016,
  taps: 0.0007,
}
const list = (rows: [string, number][], value: (key: string, x: number) => number) =>
  rows
    .map(([key, x]) => ({ key, value: value(key, x) }))
    .sort((x, y) => y.value - x.value)
const ageGroups: [string, number][] = [
  ['13-17', 6],
  ['18-24', 31],
  ['25-34', 35],
  ['35-44', 16],
  ['45-54', 8],
  ['55-64', 3],
  ['65+', 1],
]
const sexes: [string, number][] = [
  ['female', 47],
  ['male', 50],
  ['other', 3],
]
const places: [string, number][] = [
  ['IN', 44],
  ['US', 17],
  ['GB', 8],
  ['AE', 6],
  ['CA', 5],
  ['DE', 3],
]
const towns: [string, number][] = [
  ['Mumbai, Maharashtra', 9],
  ['Delhi, Delhi', 7],
  ['Bengaluru, Karnataka', 6],
  ['London, England', 4],
  ['Dubai, Dubai', 3],
]
const byAge = (x: Count, y: Count) => x.key.localeCompare(y.key)
const sizeBase = (external: string) => 4000 + 26000 * chance(external + 'size') - 20800
const size = (a: Account, day: string) =>
  Math.round(sizeBase(a.external) + dayNumber(day))
// The last 24 hours have the numbers of yesterday.
export function overview(a: Account, days: number): Overview {
  const { now, before } = spans(a.provider, days)
  const ig = a.provider === 'instagram'
  const needBefore = !(ig && (days > 30 || days === 1))
  const ext = a.external
  const baseViews = 900 + 5200 * chance(ext)
  const nowDays = daysIn(now)
  const nowViews = nowDays.map((day) => viewsWith(ext, baseViews, day))
  const beforeDays = needBefore ? daysIn(before) : []
  const beforeViews = needBefore
    ? beforeDays.map((day) => viewsWith(ext, baseViews, day))
    : []
  const sumOf = (dayList: string[], vList: number[], name: string) => {
    let s = 0
    if (name === 'views') {
      for (let i = 0; i < vList.length; i++) s += vList[i]
      return s
    }
    const r = rates[name]
    for (let i = 0; i < dayList.length; i++)
      s += partOfViews(ext, dayList[i], vList[i], name, r)
    return s
  }
  const both = (name: string) => ({
    now: sumOf(nowDays, nowViews, name),
    before: needBefore ? sumOf(beforeDays, beforeViews, name) : 0,
  })
  const daily = (name: string) => {
    const r = rates[name]
    return nowDays.map((day, i) => partOfViews(ext, day, nowViews[i], name, r))
  }
  const lean = (name: string, x: number) =>
    x * (0.7 + 0.6 * chance(ext + name))
  const likes = both('likes'),
    comments = both('comments'),
    shared = both('shares'),
    gained = both('gained'),
    lost = both('lost')
  const all = both('views')
  const sBase = sizeBase(ext)
  const followers = Math.round(sBase + dayNumber(now.to))
  if (a.provider === 'linkedin') {
    const saves = both('saves')
    const factor = days > 7 ? 0.6 : 0.85
    const reached = (when: 'now' | 'before') => Math.round(all[when] * 0.62 * factor)
    const sum = (when: 'now' | 'before') =>
      likes[when] + comments[when] + shared[when] + saves[when]
    return {
      ...now,
      followers,
      totals: {
        views: all,
        reach: { now: reached('now'), before: reached('before') },
        interactions: { now: sum('now'), before: sum('before') },
        likes,
        comments,
        shares: shared,
        saves,
      },
      daily: {
        views: nowViews,
        likes: daily('likes'),
        comments: daily('comments'),
        shares: daily('shares'),
      },
      sources: [],
    }
  }
  if (ig) {
    const saves = both('saves')
    // People are reached more than once in a month.
    const factor = days > 7 ? 0.6 : 0.85
    const reached = Math.round(sumOf(nowDays, nowViews, 'reach') * factor)
    const earlier = needBefore
      ? Math.round(sumOf(beforeDays, beforeViews, 'reach') * factor)
      : 0
    const mine = lean('own', 0.36)
    const add = (when: 'now' | 'before') =>
      likes[when] + comments[when] + saves[when] + shared[when]
    const totals: Overview['totals'] = {
      views: all,
      reach: { now: reached, before: earlier },
      interactions: { now: add('now'), before: add('before') },
      likes,
      comments,
      saves,
      shares: shared,
      viewers: {
        now: Math.round(reached * 0.97),
        before: Math.round(earlier * 0.97),
      },
      everywhere: {
        now: Math.round(all.now * 1.08),
        before: Math.round(all.before * 1.08),
      },
      ...Object.fromEntries(
        ['engagers', 'visits', 'clicks', 'taps', 'reposts', 'replies'].map(
          (name) => [name, both(name)],
        ),
      ),
      gained: { ...gained, before: null },
      lost: { ...lost, before: null },
    }
    // As on Instagram, which counts reach for up to 30 days and keeps nothing
    // from before the last 90.
    if (days > 30)
      for (const name of ['reach', 'viewers', 'engagers'])
        totals[name].now = null
    if (!needBefore) for (const t of Object.values(totals)) t.before = null
    const reachDaily = days === 1 ? [] : daily('reach')
    return {
      ...period(a.provider, days),
      followers,
      totals,
      daily:
        days === 1
          ? {}
          : {
              reach: reachDaily,
              viewers: reachDaily.map((n) => Math.round(n * 0.97)),
              ...(days <= 30 && { gained: daily('gained') }),
              followers: nowDays.map((day) =>
                Math.round(sBase + dayNumber(day)),
              ),
            },
      sources:
        days > 30
          ? []
          : [
              {
                key: 'NON_FOLLOWER',
                value: Math.round(reached * (1 - mine)),
              },
              { key: 'FOLLOWER', value: Math.round(reached * mine) },
            ],
      places: list(
        [
          ['REEL', 0.86],
          ['STORY', 0.07],
          ['POST', 0.05],
          ['CAROUSEL_CONTAINER', 0.02],
        ],
        (_, x) => Math.round(all.now * x),
      ),
      // Here a carousel counts as a post.
      interacted: list(
        [
          ['REEL', 0.79],
          ['POST', 0.17],
          ['STORY', 0.04],
        ],
        (_, x) => Math.round(add('now') * x),
      ),
      interactors: [
        { key: 'FOLLOWER', value: Math.round(add('now') * 0.58) },
        { key: 'NON_FOLLOWER', value: Math.round(add('now') * 0.41) },
      ],
      // How many people there were is only known for up to 30 days.
      ...(days > 30 && {
        subscribed: [
          { key: 'NON_FOLLOWER', value: Math.round(all.now * (1 - mine)) },
          { key: 'FOLLOWER', value: Math.round(all.now * mine) },
        ],
      }),
    }
  }
  const seconds = (span: Span) => Math.round(lean(span.from, 24))
  const watched = { now: seconds(now), before: seconds(before) }
  return {
    ...now,
    followers,
    totals: {
      views: all,
      engaged: {
        now: Math.round(all.now * 0.71),
        before: Math.round(all.before * 0.71),
      },
      minutes: {
        now: Math.round((all.now * watched.now) / 60),
        before: Math.round((all.before * watched.before) / 60),
      },
      watched,
      percent: { now: lean('percent', 68), before: lean('percent2', 68) },
      likes,
      comments,
      shares: shared,
      gained,
      lost,
      revenue: { now: all.now * 0.00031, before: all.before * 0.00031 },
      ads: { now: all.now * 0.00026, before: all.before * 0.00026 },
      monetized: {
        now: Math.round(all.now * 0.092),
        before: Math.round(all.before * 0.092),
      },
      cpm: { now: lean('cpm', 4.1), before: lean('cpm2', 4.1) },
    },
    daily: {
      views: nowViews,
      minutes: nowViews.map((v) => Math.round((v * watched.now) / 60)),
      gained: daily('gained'),
      engaged: daily('engaged'),
      watched: nowDays.map((day) => Math.round(lean(day, 24))),
      likes: daily('likes'),
      comments: daily('comments'),
      shares: daily('shares'),
      lost: daily('lost'),
    },
    sources: [
      ['SHORTS', 0.71],
      ['YT_SEARCH', 0.1],
      ['YT_CHANNEL', 0.07],
      ['SUBSCRIBER', 0.06],
      ['EXT_URL', 0.03],
    ].map(([key, x]) => ({
      key: String(key),
      value: Math.round(all.now * lean(String(key), +x)),
    })),
    formats: (
      [
        ['short', 0.84, watched.now, 68],
        ['video', 0.16, 214, 37],
      ] as const
    ).map(([key, share, length, percent]) => {
      const seen = Math.round(all.now * share)
      return {
        key,
        stats: {
          views: seen,
          engaged: Math.round(seen * (key === 'short' ? 0.66 : 0.97)),
          minutes: Math.round((seen * length) / 60),
          watched: length,
          percent,
        },
      }
    }),
    searches: [
      ['how to edit reels faster', 0.031],
      ['drone settings for beginners', 0.022],
      ['4 day packing list', 0.013],
      ['desk setup small room', 0.009],
    ].map(([key, x]) => ({
      key: String(key),
      value: Math.round(all.now * +x),
    })),
    subscribed: [
      { key: 'UNSUBSCRIBED', value: Math.round(all.now * 0.81) },
      { key: 'SUBSCRIBED', value: Math.round(all.now * 0.19) },
    ],
    devices: list(
      [
        ['MOBILE', 0.83],
        ['TV', 0.07],
        ['DESKTOP', 0.06],
        ['TABLET', 0.04],
      ],
      (_, x) => Math.round(all.now * x),
    ),
    sites: list(
      [
        ['Google Search', 0.012],
        ['WhatsApp', 0.009],
        ['instagram.com', 0.006],
      ],
      (_, x) => Math.round(all.now * x),
    ),
    services: list(
      [
        ['WHATS_APP', 0.52],
        ['COPY_PASTE', 0.27],
        ['FACEBOOK_MESSENGER', 0.12],
      ],
      (_, x) => Math.round(shared.now * x),
    ),
    ages: shares(list(ageGroups, lean)).sort(byAge),
    genders: shares(list(sexes, lean)),
    countries: list(places, (key, x) =>
      Math.round((lean(key, x) * all.now) / 100),
    ),
    cities: list(towns, (key, x) =>
      Math.round((lean(key, x) * all.now) / 100),
    ),
  }
}
const titles = [
  'Three edits that made my Reels feel faster',
  'I filmed one trail for a year 🏔️',
  'The 10-minute breakfast I make every week',
  'What nobody tells you about drones',
  'Packing for four days in one small bag',
  'A sunrise worth the 4 a.m. alarm',
  'My whole desk setup, explained',
  'How I plan a month of videos on Sunday',
  'Trying the noodle stall everyone talks about',
  'One lens, one street, one hour',
]
// How much of its views a post has after a while. Most come early.
const grown = (age: number) => 1 - Math.exp(-age / (1.4 * 86400000))
function made(
  a: Account,
  day: string,
  nowMs = Date.now(),
  baseViews = 900 + 5200 * chance(a.external),
  ytCutoff?: string,
): { post: Post; whole: number } {
  const ig = a.provider === 'instagram'
  const linkedin = a.provider === 'linkedin'
  const r = (name: string) => chance(a.external + day + name)
  const hour = [3, 9, 12, 14, 18, 20][Math.floor(r('hour') * 6)]
  const at = midnight(day) + hour * 3600000 + Math.floor(r('m') * 4) * 900000
  const whole = Math.round(
    viewsWith(a.external, baseViews, day) *
      (0.6 + 1.6 * r('seen') ** 2) *
      (r('hit') > 0.9 ? 4 : 1),
  )
  const seen = Math.round(whole * grown(Math.max(0, nowMs - at)))
  const count = (name: string) =>
    Math.round(seen * rates[name] * (0.5 + r('n' + name)))
  const [likes, comments, saves, shared] = [
    'likes',
    'comments',
    'saves',
    'shares',
  ].map(count)
  const watched = 6 + 24 * r('watched')
  const still = r('kind') > 0.85
  // YouTube's reports are days behind, and its counters aren't.
  const waiting = !ig && !linkedin && day > (ytCutoff ?? spans(a.provider, 7, nowMs).now.to)
  const id = 'sample-' + day
  const title = titles[Math.floor(r('title') * titles.length)]
  if (linkedin)
    return {
      whole,
      post: {
        id,
        title,
        kind: 'video',
        at,
        link: '',
        image: '',
        stats: {
          views: seen,
          interactions: likes + comments + shared,
          likes,
          comments,
          shares: shared,
          plays: Math.round(seen * (0.3 + 0.3 * r('plays'))),
        },
      },
    }
  // Now and then it's somebody else's, and Instagram only gives some counts.
  if (ig && r('by') > 0.9)
    return {
      whole,
      post: {
        id,
        title,
        kind: 'reel',
        at,
        by: 'trail.notes',
        link: '',
        image: '',
        stats: {
          views: seen,
          reach: null,
          interactions: null,
          likes,
          comments,
          saves,
          shares: shared,
          reposts: count('reposts'),
          watched: null,
        },
      },
    }
  return {
    whole,
    post: {
      id,
      title,
      kind: ig ? (still ? 'post' : 'reel') : 'video',
      ...(!ig &&
        (waiting
          ? { waiting }
          : { format: r('format') > 0.8 ? 'video' : 'short' })),
      ...(!ig && { live: true }),
      at,
      link: '',
      image: '',
      stats: ig
        ? {
            views: seen,
            reach: Math.round(seen * (0.6 + 0.2 * r('reach'))),
            interactions: likes + comments + saves + shared,
            likes,
            comments,
            saves,
            shares: shared,
            reposts: count('reposts'),
            viewers: Math.round(seen * (0.58 + 0.2 * r('reach'))),
            ...(still
              ? { watched: null, gained: count('gained'), visits: count('visits') }
              : {
                  watched,
                  minutes: Math.round((seen * watched) / 60),
                  skipped: 18 + 40 * r('skipped'),
                }),
          }
        : {
            views: seen,
            likes,
            comments,
            ...(waiting
              ? {
                  engaged: null,
                  minutes: null,
                  watched: null,
                  percent: null,
                  shares: null,
                  gained: null,
                  revenue: null,
                }
              : {
                  engaged: Math.round(seen * (0.55 + 0.3 * r('engaged'))),
                  minutes: Math.round((seen * watched) / 60),
                  watched,
                  percent: 40 + 45 * r('percent'),
                  shares: shared,
                  gained: count('gained'),
                  revenue: seen * 0.00031,
                }),
          },
    },
  }
}
const today = () => dayOf(Date.now())
// Something always went out yesterday, so there's always something new.
function madeIn(a: Account, span: Span) {
  const nowMs = Date.now()
  const yesterday = shift(dayOf(nowMs), -1)
  const baseViews = 900 + 5200 * chance(a.external)
  const ytCutoff =
    a.provider !== 'youtube' ? undefined : spans(a.provider, 7, nowMs).now.to
  const out: Post[] = []
  for (const day of daysIn(span)) {
    if (chance(a.external + day + 'post') < 0.42 || day === yesterday) {
      const p = made(a, day, nowMs, baseViews, ytCutoff).post
      if (p.at < nowMs) out.push(p)
    }
  }
  return out.sort((x, y) => y.at - x.at)
}
// An older video that people still watch has what the reports say about the
// period, not all it ever had.
function partOf({ live: _, ...p }: Post, days: number): Post {
  const few = (name: string, n: number | null) =>
    ['watched', 'percent'].includes(name) || n === null
      ? n
      : (n * days) / 400
  const stats: Stats = Object.fromEntries(
    Object.entries(p.stats).map(([name, n]) => {
      const x = few(name, n)
      return [name, x === n || x === null ? x : Math.round(x)]
    }),
  )
  return { ...p, stats }
}
const page = 30
export function posts(a: Account, days: number, older?: number): Posts {
  const now = period(a.provider, days)
  const since = began(now)
  const all = madeIn(a, { from: now.from, to: today() }).filter(
    (p) => p.at >= since && (!older || p.at < older),
  )
  if (a.provider === 'youtube') {
    const old = { from: shift(now.from, -40), to: shift(now.from, -1) }
    return {
      ...now,
      posts: [...all, ...madeIn(a, old).slice(0, 4).map((p) => partOf(p, days))]
        .sort((x, y) => y.stats.views! - x.stats.views!),
      more: false,
    }
  }
  const shown = all.slice(0, page)
  const more = all.length > page
  return { ...now, posts: shown, more, ...(more && { older: shown.at(-1)!.at }) }
}
export function latest(a: Account): Latest {
  const nowDay = today()
  const yesterday = shift(nowDay, -1)
  const all = madeIn(a, { from: shift(nowDay, -30), to: nowDay })
  if (a.provider === 'youtube')
    return {
      followers: size(a, nowDay),
      posts: all.slice(0, 5),
      views: 400 * views(a, yesterday),
    }
  if (a.provider === 'linkedin')
    return { followers: size(a, nowDay), posts: all.slice(0, 5) }
  const { totals } = overview(a, 1)
  const of = (name: string) => totals[name].now
  return {
    followers: size(a, nowDay),
    posts: all.slice(0, 5),
    day: {
      views: of('views'),
      reach: of('reach'),
      interactions: of('interactions'),
      likes: of('likes'),
      comments: of('comments'),
      saves: of('saves'),
      shares: of('shares'),
      gained: of('gained'),
    },
  }
}
export function audience(a: Account): Audience {
  const people = (who: string): People => {
    const lean = (key: string, x: number) =>
      x * (0.7 + 0.6 * chance(a.external + who + key))
    return {
      ages: shares(list(ageGroups, lean)).sort(byAge),
      genders: shares(list(sexes, lean)),
      countries: list(places, lean),
      cities: list(towns, lean),
    }
  }
  const followers = size(a, today())
  return {
    crowds: Object.fromEntries(
      crowds.map((who) => [who, people(who)]),
    ) as Audience['crowds'],
    // Fewest at four in the morning in India, where most of them live.
    online: Array.from({ length: 24 }, (_, hour) =>
      Math.round(
        followers * (0.3 - 0.2 * Math.cos(((hour - 14.5) / 12) * Math.PI)),
      ),
    ),
  }
}
export function stories(a: Account): Stories {
  const now = Date.now()
  const day = shift(dayOf(now), -1)
  const dayViews = views(a, day)
  const made = (list: number[]) =>
    list.map((hours, i): Post => {
      const of = (share: number) =>
        Math.round(dayViews * share * (1 - i * 0.12))
      return {
        id: 'sample-story-' + hours,
        title: '',
        kind: 'story',
        at: now - hours * 3600000,
        link: '',
        image: '',
        // The newest one has too few viewers for Instagram to say more.
        stats: i
          ? {
              views: of(0.21),
              reach: of(0.18),
              replies: of(0.002),
              shares: of(0.001),
              interactions: of(0.006),
              gained: of(0.0004),
              visits: of(0.003),
              clicks: of(0.002),
              forward: of(0.13),
              back: of(0.012),
              exits: of(0.02),
              next: of(0.025),
            }
          : {},
      }
    })
  return {
    posts: made([2, 7, 19]),
    earlier: made([0, 31, 52, 77]).slice(1),
  }
}
export function byDay(a: Account, days: number): Days {
  const { now } = spans(a.provider, days)
  const ext = a.external
  const baseViews = 900 + 5200 * chance(ext)
  const dayList = daysIn(now)
  const vList = dayList.map((day) => viewsWith(ext, baseViews, day))
  const of = (name: string) => {
    const r = rates[name]
    return dayList.map((day, i) => partOfViews(ext, day, vList[i], name, r))
  }
  const likes = of('likes'),
    comments = of('comments'),
    saves = of('saves'),
    shared = of('shares')
  return {
    ...now,
    daily: {
      views: vList,
      interactions: likes.map(
        (n, i) => n + comments[i] + saves[i] + shared[i],
      ),
      likes,
      comments,
      saves,
      shares: shared,
    },
    left: 0,
  }
}
export function detail(a: Account, days: number, id: string): Detail {
  const { now } = spans(a.provider, days)
  const day = /^sample-(\d{4}-\d\d-\d\d)$/.exec(id)?.[1] ?? now.from
  const { post, whole } = made(a, day)
  const r = (name: string) => chance(a.external + id + name)
  const age = Date.now() - post.at
  const share = (n: number | null) => (n ?? 0) / Math.max(1, whole)
  // As if it had been looked at every hour, and less often later on.
  const readings: Reading[] = Array.from({ length: 48 }, (_, i) => {
    const at = post.at + Math.min(age, 14 * 86400000) * ((i + 1) / 48) ** 2
    const seen = whole * grown(at - post.at)
    return {
      at: Math.round(at),
      views: Math.round(seen),
      likes: Math.round(seen * share(post.stats.likes)),
      comments: Math.round(seen * share(post.stats.comments)),
    }
  })
  if (a.provider === 'instagram')
    return {
      ...now,
      post,
      now: {
        ...post.stats,
        ...(!post.by && {
          everywhere: Math.round(post.stats.views! * 1.08),
          ...(post.stats.viewers && {
            everyone: Math.round(post.stats.viewers * 1.05),
          }),
          liked: Math.round(post.stats.likes! * 1.04),
          facebook: Math.round(post.stats.views! * 0.08),
        }),
      },
      readings,
    }
  if (a.provider === 'linkedin') {
    const { stats } = post
    const saves = Math.round(stats.views! * rates.saves)
    const reached = daysIn(now).map((d) => {
      const [x, y] = [0, 86400000].map((n) =>
        grown(Math.max(0, midnight(d) + n - post.at)),
      )
      return y - x
    })
    return {
      ...now,
      post,
      now: {
        ...stats,
        interactions: stats.interactions! + saves,
        reach: Math.round(stats.views! * 0.68),
        saves,
        sends: Math.round(stats.views! * 0.002),
        viewers: Math.round(stats.plays! * 0.8),
        minutes: Math.round((stats.plays! * (6 + 24 * r('watched'))) / 60),
      },
      readings: [],
      daily: {
        plays: reached.map((x) => Math.round(whole * x * share(stats.plays))),
        likes: reached.map((x) => Math.round(whole * x * share(stats.likes))),
        comments: reached.map((x) => Math.round(whole * x * share(stats.comments))),
      },
    }
  }
  const { views: seen, likes, comments } = post.stats
  const current = { views: seen, likes, comments }
  const span = { from: day > now.from ? day : now.from, to: now.to }
  if (post.waiting)
    return {
      from: now.to,
      to: now.to,
      post,
      now: current,
      readings,
      daily: {},
      moments: [],
      reach: [],
      counting: true,
    }
  const within = daysIn(span)
  const each = (name: string) =>
    within.map((d) => {
      const [x, y] = [0, 86400000].map((n) =>
        grown(Math.max(0, midnight(d) + n - post.at)),
      )
      const seen = whole * (y - x)
      return Math.round(name === 'views' ? seen : seen * rates[name])
    })
  const length = 18 + Math.round(40 * r('length'))
  const hold = 0.35 + 0.45 * r('hold')
  const part = (rows: [string, number][]) =>
    list(rows, (_, x) => Math.round(seen! * x))
  return {
    ...span,
    post,
    now: current,
    readings,
    stats: {
      ...(day < now.from ? partOf(post, days).stats : post.stats),
      lost: 0,
    },
    daily: {
      views: each('views'),
      likes: each('likes'),
      gained: each('gained'),
    },
    sources: part([
      ['SHORTS', 0.74],
      ['YT_SEARCH', 0.11],
      ['SUBSCRIBER', 0.08],
      ['YT_CHANNEL', 0.05],
    ]),
    searches: part([
      ['how to edit reels faster', 0.05],
      ['night hike', 0.02],
    ]),
    countries: part(places.map(([key, x]) => [key, x / 100])),
    cities: part(towns.map(([key, x]) => [key, x / 100])),
    devices: part([
      ['MOBILE', 0.86],
      ['TV', 0.08],
      ['DESKTOP', 0.06],
    ]),
    subscribed: part([
      ['UNSUBSCRIBED', 0.83],
      ['SUBSCRIBED', 0.17],
    ]),
    moments: Array.from({ length: 100 }, (_, i) => {
      const x = (i + 1) / 100
      // Many leave right away, and the last moment is often seen again.
      const watching =
        100 * (hold + (1.12 - hold) * Math.exp(-9 * x) + (x > 0.97 ? 0.06 : 0))
      return {
        at: x * length,
        watching,
        against: 100 * Math.min(1, 0.3 + 0.5 * r('against') + 0.2 * x),
      }
    }),
    reach: within.slice(-28).map((day) => ({
      day,
      impressions: Math.round(views(a, day) * (0.2 + 0.3 * r(day))),
      rate: 2 + 7 * r(day + 'rate'),
    })),
    counting: true,
  }
}
