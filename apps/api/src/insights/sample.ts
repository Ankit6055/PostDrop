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
function views(a: Account, day: string) {
  const size = 900 + 5200 * chance(a.external)
  const n = dayNumber(day)
  const weekend = [0, 6].includes(new Date(day).getUTCDay()) ? 1.25 : 1
  const luck = chance(a.external + n)
  return Math.round(
    size *
      (1 + (n - 20800) / 900) *
      weekend *
      (0.65 + 0.6 * luck) *
      (luck > 0.93 ? 2.4 : 1),
  )
}
const part = (a: Account, day: string, name: string, share: number) =>
  Math.round(
    views(a, day) * share * (0.75 + 0.5 * chance(a.external + day + name)),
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
const total = (a: Account, span: Span, name: string) =>
  daysIn(span).reduce(
    (sum, day) =>
      sum +
      (name === 'views' ? views(a, day) : part(a, day, name, rates[name])),
    0,
  )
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
const size = (a: Account, day: string) =>
  Math.round(4000 + 26000 * chance(a.external + 'size') + dayNumber(day) - 20800)
// The last 24 hours have the numbers of yesterday.
export function overview(a: Account, days: number): Overview {
  const { now, before } = spans(a.provider, days)
  const ig = a.provider === 'instagram'
  const both = (name: string) => ({
    now: total(a, now, name),
    before: total(a, before, name),
  })
  const daily = (name: string) =>
    daysIn(now).map((day) => part(a, day, name, rates[name]))
  const lean = (name: string, x: number) =>
    x * (0.7 + 0.6 * chance(a.external + name))
  const [likes, comments, shared, gained, lost] = [
    'likes',
    'comments',
    'shares',
    'gained',
    'lost',
  ].map(both)
  const all = both('views')
  const followers = size(a, now.to)
  if (ig) {
    const saves = both('saves')
    // People are reached more than once in a month.
    const reached = Math.round(total(a, now, 'reach') * (days > 7 ? 0.6 : 0.85))
    const earlier = Math.round(
      total(a, before, 'reach') * (days > 7 ? 0.6 : 0.85),
    )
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
    if (days > 30 || days === 1)
      for (const t of Object.values(totals)) t.before = null
    return {
      ...period(a.provider, days),
      followers,
      totals,
      daily:
        days === 1
          ? {}
          : {
              reach: daily('reach'),
              viewers: daily('reach').map((n) => Math.round(n * 0.97)),
              ...(days <= 30 && { gained: daily('gained') }),
              followers: daysIn(now).map((day) => size(a, day)),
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
      views: daysIn(now).map((day) => views(a, day)),
      minutes: daysIn(now).map((day) =>
        Math.round((views(a, day) * watched.now) / 60),
      ),
      gained: daily('gained'),
      engaged: daily('engaged'),
      watched: daysIn(now).map((day) => Math.round(lean(day, 24))),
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
function made(a: Account, day: string): { post: Post; whole: number } {
  const ig = a.provider === 'instagram'
  const r = (name: string) => chance(a.external + day + name)
  const hour = [3, 9, 12, 14, 18, 20][Math.floor(r('hour') * 6)]
  const at = midnight(day) + hour * 3600000 + Math.floor(r('m') * 4) * 900000
  const whole = Math.round(
    views(a, day) * (0.6 + 1.6 * r('seen') ** 2) * (r('hit') > 0.9 ? 4 : 1),
  )
  const seen = Math.round(whole * grown(Math.max(0, Date.now() - at)))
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
  const waiting = !ig && day > spans(a.provider, 7).now.to
  const id = 'sample-' + day
  const title = titles[Math.floor(r('title') * titles.length)]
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
const madeIn = (a: Account, span: Span) =>
  daysIn(span)
    .filter(
      (day) =>
        chance(a.external + day + 'post') < 0.42 || day === shift(today(), -1),
    )
    .map((day) => made(a, day).post)
    .filter((p) => p.at < Date.now())
    .sort((x, y) => y.at - x.at)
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
const month = () => ({ from: shift(today(), -30), to: today() })
export function latest(a: Account): Latest {
  const all = madeIn(a, month())
  const { totals } = overview(a, 1)
  const of = (name: string) => totals[name].now
  return {
    followers: size(a, today()),
    posts: all.slice(0, 5),
    ...(a.provider === 'youtube'
      ? { views: 400 * views(a, shift(today(), -1)) }
      : {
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
        }),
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
  const made = (list: number[]) =>
    list.map((hours, i): Post => {
      const day = shift(today(), -1)
      const of = (share: number) =>
        Math.round(views(a, day) * share * (1 - i * 0.12))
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
  const of = (name: string) =>
    daysIn(now).map((day) => total(a, { from: day, to: day }, name))
  const parts = ['likes', 'comments', 'saves', 'shares']
  const [likes, comments, saves, shared] = parts.map(of)
  return {
    ...now,
    daily: {
      views: of('views'),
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
