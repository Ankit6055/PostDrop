import {
  daysIn,
  lately,
  midnight,
  shares,
  spans,
  type Overview,
  type Post,
  type Posts,
  type Span,
  type VideoStats,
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
}
const total = (a: Account, span: Span, name: string) =>
  daysIn(span).reduce(
    (sum, day) =>
      sum +
      (name === 'views' ? views(a, day) : part(a, day, name, rates[name])),
    0,
  )
export function sampleOverview(a: Account, days: number): Overview {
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
  const followers = Math.round(
    4000 + 26000 * chance(a.external + 'size') + dayNumber(now.to) - 20800,
  )
  const ages = shares(
    [
      ['13-17', 6],
      ['18-24', 31],
      ['25-34', 35],
      ['35-44', 16],
      ['45-54', 8],
      ['55-64', 3],
      ['65+', 1],
    ].map(([key, x]) => ({ key: String(key), value: lean(String(key), +x) })),
  )
  const genders = shares(
    [
      ['female', 47],
      ['male', 50],
      ['other', 3],
    ].map(([key, x]) => ({ key: String(key), value: lean(String(key), +x) })),
  )
  const countries = [
    ['IN', 0.44],
    ['US', 0.17],
    ['GB', 0.08],
    ['AE', 0.06],
    ['CA', 0.05],
    ['DE', 0.03],
  ]
    .map(([key, x]) => ({
      key: String(key),
      value: Math.round(lean(String(key), +x) * (ig ? followers : all.now)),
    }))
    .sort((x, y) => y.value - x.value)
  const people = { ages, genders, countries }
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
      gained: { ...gained, before: null },
      lost: { ...lost, before: null },
    }
    // As on Instagram, which counts reach for up to 30 days and keeps nothing
    // from before the last 90.
    if (days > 30) {
      totals.reach.now = null
      for (const t of Object.values(totals)) t.before = null
    }
    if (days === 1) {
      const { from, to } = lately()
      for (const t of Object.values(totals)) t.before = null
      return {
        from,
        to,
        rolling: true,
        followers,
        totals,
        daily: {},
        sources: [
          { key: 'NON_FOLLOWER', value: Math.round(reached * (1 - mine)) },
          { key: 'FOLLOWER', value: Math.round(reached * mine) },
        ],
        ages: [],
        genders: [],
        countries: [],
      }
    }
    return {
      ...now,
      followers,
      totals,
      daily: {
        reach: daily('reach'),
        ...(days <= 30 && { gained: daily('gained') }),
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
      ...people,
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
    },
    daily: {
      views: daysIn(now).map((day) => views(a, day)),
      minutes: daysIn(now).map((day) =>
        Math.round((views(a, day) * watched.now) / 60),
      ),
      gained: daily('gained'),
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
    ...people,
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
export function samplePosts(a: Account, days: number): Posts {
  const last = days === 1 ? lately() : undefined
  const now = last ?? spans(a.provider, days).now
  const ig = a.provider === 'instagram'
  const every: Post[] = daysIn(now)
    .filter((day) => chance(a.external + day + 'post') < 0.42)
    .map((day): Post => {
      const r = (name: string) => chance(a.external + day + name)
      const seen = Math.round(
        views(a, day) * (0.6 + 1.6 * r('seen') ** 2) * (r('hit') > 0.9 ? 4 : 1),
      )
      const count = (name: string) =>
        Math.round(seen * rates[name] * (0.5 + r('n' + name)))
      const likes = count('likes'),
        comments = count('comments'),
        saves = count('saves'),
        shared = count('shares'),
        watched = 6 + 24 * r('watched')
      const hour = [3, 9, 12, 14, 18, 20][Math.floor(r('hour') * 6)]
      return {
        id: 'sample-' + day,
        title: titles[Math.floor(r('title') * titles.length)],
        kind: ig ? (r('kind') > 0.85 ? 'post' : 'reel') : 'video',
        ...(!ig && { format: r('format') > 0.8 ? 'video' : 'short' }),
        at: midnight(day) + hour * 3600000 + Math.floor(r('m') * 4) * 900000,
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
              watched: r('kind') > 0.85 ? null : watched,
            }
          : {
              views: seen,
              engaged: Math.round(seen * (0.55 + 0.3 * r('engaged'))),
              minutes: Math.round((seen * watched) / 60),
              watched,
              percent: 40 + 45 * r('percent'),
              likes,
              comments,
              shares: shared,
              gained: count('gained'),
              revenue: seen * 0.00031,
            },
      }
    })
  const posts = every.filter(
    (p) => !last || (p.at >= last.since && p.at < last.until),
  )
  return {
    posts: ig
      ? posts.sort((x, y) => y.at - x.at).slice(0, 40)
      : posts.sort((x, y) => y.stats.views! - x.stats.views!),
    more: ig && posts.length > 40,
  }
}
export function sampleVideo(a: Account, days: number, video: string): VideoStats {
  const { now } = spans(a.provider, days)
  const r = (name: string) => chance(a.external + video + name)
  const length = 18 + Math.round(40 * r('length'))
  const hold = 0.35 + 0.45 * r('hold')
  return {
    ...now,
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
    reach: daysIn(now)
      .slice(-28)
      .map((day) => ({
        day,
        impressions: Math.round(views(a, day) * (0.2 + 0.3 * r(day))),
        rate: 2 + 7 * r(day + 'rate'),
      })),
  }
}
