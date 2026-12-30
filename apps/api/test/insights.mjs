import test from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { database } from './d1.mjs'
import { seal } from '../src/accounts/accounts.ts'
import { insightRoutes, seconds } from '../src/insights/insights.ts'
import { dayOf, daysIn, midnight, shift, spans } from '../src/insights/statistics.ts'
import { retain } from '../src/accounts/retention.ts'

const day = 86400000
test('days follow Pacific time, whatever the season', () => {
  assert.equal(new Date(midnight('2026-01-10')).toISOString(), '2026-01-10T08:00:00.000Z')
  assert.equal(new Date(midnight('2026-07-10')).toISOString(), '2026-07-10T07:00:00.000Z')
  // The days on which the clocks change.
  assert.equal(new Date(midnight('2026-03-08')).toISOString(), '2026-03-08T08:00:00.000Z')
  assert.equal(new Date(midnight('2026-11-01')).toISOString(), '2026-11-01T07:00:00.000Z')
  for (const d of ['2026-03-08', '2026-11-01']) assert.equal(dayOf(midnight(d)), d)
  assert.equal(shift('2026-12-31', 1), '2027-01-01')
  // Seven in the morning in UTC is still yesterday there.
  const at = Date.parse('2026-12-24T07:00:00Z')
  const { now, before } = spans('instagram', 7, at)
  assert.deepEqual(now, { from: '2026-12-16', to: '2026-12-22' })
  assert.deepEqual(before, { from: '2026-12-09', to: '2026-12-15' })
  assert.equal(daysIn(now).length, 7)
  // YouTube hasn't counted the last two of those yet.
  assert.deepEqual(spans('youtube', 7, at), {
    now: { from: '2026-12-14', to: '2026-12-20' },
    before: { from: '2026-12-07', to: '2026-12-13' },
  })
})

// One live account of each platform, answered by `reply`, on a Thursday noon.
async function world(t, reply) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-24T20:00:00Z') })
  const { db, DB } = database()
  db.exec('PRAGMA foreign_keys=ON')
  const env = {
    DB,
    MODE: 'live',
    IG_VERSION: 'v27.0',
    TOKEN_KEY: btoa('t'.repeat(32)),
    BETTER_AUTH_URL: 'https://example.org',
  }
  db.exec(`INSERT INTO user(id,name,email) VALUES('u','U','u@example.org'),('v','V','v@example.org')`)
  for (const [id, p] of [
    ['ig', 'instagram'],
    ['yt', 'youtube'],
  ])
    db.prepare(
      "INSERT INTO connected_accounts(id,owner,updated,provider,mode,external,label,secret,expires,insights) VALUES(?,'u',?,?,'live',?,'L',?,?,1)",
    ).run(id, Date.now(), p, 'X' + id, await seal(env, p + 'X' + id, { access: 'token' }), Date.now() + 50 * day)
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer token')
    assert.equal(init.redirect, 'manual')
    const u = new URL(url)
    calls.push(u)
    return reply(u)
  })
  t.mock.method(console, 'error', () => {})
  const app = new Hono()
  app.onError((e, c) => c.json({ error: e.message, code: e.code }, e.status ?? 500))
  let user = 'u'
  app.use(async (c, next) => {
    c.set('user', { id: user })
    await next()
  })
  insightRoutes(app)
  const get = async (path) => {
    const r = await app.request('/api/analytics/' + path, {}, env)
    return { status: r.status, body: await r.json() }
  }
  return { db, env, calls, get, as: (id) => (user = id) }
}
const total = (name, value) => ({ name, total_value: { value } })
const split = (name, results) => ({
  name,
  total_value: {
    breakdowns: [
      { results: Object.entries(results).map(([k, value]) => ({ dimension_values: [k], value })) },
    ],
  },
})
function instagram(u) {
  const q = u.searchParams
  if (!u.pathname.endsWith('/insights')) return Response.json({ followers_count: 1200 })
  const until = Number(q.get('until')),
    since = Number(q.get('since'))
  assert.ok(until - since <= 30 * 86400, 'Instagram refuses more than 30 days')
  const metric = q.get('metric')
  if (q.get('metric_type') === 'time_series')
    return Response.json({
      data: [
        {
          values: [
            { value: 5, end_time: new Date((since + 86400) * 1000).toISOString().replace('.000Z', '+0000') },
          ],
        },
      ],
    })
  if (metric === 'follows_and_unfollows')
    return Response.json({ data: [split(metric, { FOLLOWER: 9, NON_FOLLOWER: 2 })] })
  if (metric === 'reach') return Response.json({ data: [split(metric, { FOLLOWER: 30, NON_FOLLOWER: 70 })] })
  if (metric === 'follower_demographics') {
    assert.equal(q.get('timeframe'), 'this_month')
    return Response.json({
      data: [
        split(
          metric,
          { age: { '25-34': 30, '18-24': 10 }, gender: { F: 3, M: 1 }, country: { IN: 5, US: 9 } }[q.get('breakdown')],
        ),
      ],
    })
  }
  // Saves are missing, as when the platform has no data.
  const now = dayOf(since * 1000) >= '2026-11-24'
  return Response.json({ data: [total('views', now ? 100 : 80), total('reach', now ? 60 : 50), total('likes', 0)] })
}
// The days a call asked for, leaving out the end.
const asked = (calls, metric) =>
  calls
    .map((u) => u.searchParams)
    .filter((q) => q.get('metric')?.startsWith(metric))
    .map((q) => ['since', 'until'].map((x) => dayOf(q.get(x) * 1000)))
test('Instagram: totals, days, people, and nothing invented', async (t) => {
  const w = await world(t, instagram)
  const { body } = await w.get('ig?days=30')
  assert.equal(body.followers, 1200)
  assert.deepEqual([body.from, body.to], ['2026-11-24', '2026-12-23'])
  assert.deepEqual(asked(w.calls, 'views,'), [
    ['2026-11-24', '2026-12-24'],
    // An hour short of the last day, since the clocks changed in between.
    ['2026-10-25', '2026-11-23'],
  ])
  assert.deepEqual(asked(w.calls, 'follower_count'), [['2026-11-25', '2026-12-24']])
  assert.deepEqual(body.totals.views, { now: 100, before: 80 })
  assert.deepEqual(body.totals.reach, { now: 60, before: 50 })
  assert.deepEqual(body.totals.likes, { now: 0, before: 0 })
  assert.deepEqual(body.totals.saves, { now: null, before: null })
  assert.deepEqual(body.totals.gained, { now: 9, before: null })
  assert.equal(body.daily.reach.length, 30)
  assert.equal(body.daily.reach[0], 5)
  assert.equal(body.daily.reach[1], null)
  assert.deepEqual(body.sources[0], { key: 'NON_FOLLOWER', value: 70 })
  assert.deepEqual(body.ages, [
    { key: '18-24', value: 25 },
    { key: '25-34', value: 75 },
  ])
  assert.deepEqual(body.genders.map((g) => g.key), ['female', 'male'])
  assert.equal(body.countries[0].key, 'US')
  assert.ok(!JSON.stringify(body).includes('token'))
})
test('Instagram: the last 24 hours run up to now, with nothing to compare', async (t) => {
  const w = await world(t, (u) =>
    u.pathname.endsWith('/media')
      ? Response.json({
          data: ['2026-12-24T19:00:00+0000', '2026-12-23T20:00:00+0000', '2026-12-23T19:59:59+0000'].map(
            (timestamp, i) => ({ id: 'm' + i, media_type: 'IMAGE', timestamp }),
          ),
        })
      : instagram(u),
  )
  const { body } = await w.get('ig?days=1')
  assert.equal(body.rolling, true)
  assert.deepEqual([body.from, body.to], ['2026-12-23', '2026-12-24'])
  const windows = w.calls.filter((u) => u.searchParams.has('since')).map((u) => u.searchParams)
  assert.equal(windows.length, 3)
  for (const q of windows) {
    assert.equal(q.get('metric_type'), 'total_value')
    assert.deepEqual(
      ['since', 'until'].map((x) => new Date(q.get(x) * 1000).toISOString()),
      ['2026-12-23T20:00:00.000Z', '2026-12-24T20:00:00.000Z'],
    )
  }
  assert.deepEqual(body.totals.views, { now: 100, before: null })
  assert.deepEqual(body.totals.reach, { now: 60, before: null })
  assert.deepEqual(body.totals.gained, { now: 9, before: null })
  assert.deepEqual(body.sources[0], { key: 'NON_FOLLOWER', value: 70 })
  assert.deepEqual(body.daily, {})
  const { posts } = (await w.get('ig/posts?days=1')).body
  assert.deepEqual(posts.map((p) => p.id), ['m0', 'm1'])
  // YouTube would have nothing to say, so it isn't asked.
  const n = w.calls.length
  assert.equal((await w.get('yt?days=1')).status, 400)
  assert.equal((await w.get('yt/posts?days=1')).status, 400)
  assert.equal(w.calls.length, n)
})
test('numbers Instagram hasn’t counted yet aren’t shown as zero', async (t) => {
  const w = await world(t, (u) =>
    u.pathname.endsWith('/insights') ? Response.json({ data: [] }) : instagram(u),
  )
  const { totals, sources } = (await w.get('ig?days=1')).body
  assert.ok(Object.values(totals).every((x) => x.now === null))
  assert.deepEqual(sources, [])
})
test('Instagram: 90 days are three windows, and reach is never added up', async (t) => {
  const w = await world(t, instagram)
  const { body } = await w.get('ig?days=90')
  // Only these, since Instagram forgets everything older than 90 days.
  const windows = [
    ['2026-09-25', '2026-10-25'],
    ['2026-10-25', '2026-11-23'],
    ['2026-11-24', '2026-12-24'],
  ]
  for (const metric of ['views,', 'reach', 'follows']) assert.deepEqual(asked(w.calls, metric), windows, metric)
  assert.deepEqual(body.totals.views, { now: 260, before: null })
  assert.deepEqual(body.totals.reach, { now: null, before: null })
  assert.equal(body.daily.reach.length, 90)
  assert.equal(body.daily.gained, undefined)
  assert.deepEqual(body.sources, [])
  assert.ok(w.calls.length <= 40, w.calls.length + ' calls')
})
test('a period that is partly missing has no total', async (t) => {
  const w = await world(t, (u) =>
    /^(views,|follows)/.test(u.searchParams.get('metric')) && asked([u], '')[0][0] === '2026-10-25'
      ? Response.json({ data: [] })
      : instagram(u),
  )
  const { totals } = (await w.get('ig?days=90')).body
  assert.deepEqual([totals.views, totals.gained, totals.lost].map((x) => x.now), [null, null, null])
})
test('a small account without an audience still gets its numbers', async (t) => {
  const w = await world(t, (u) =>
    /demographics|follower_count|follows/.test(u.search)
      ? Response.json({ error: { code: 100 } }, { status: 400 })
      : instagram(u),
  )
  const { body } = await w.get('ig?days=7')
  assert.equal(body.totals.views.now, 100)
  assert.deepEqual([body.ages, body.genders, body.countries], [[], [], []])
  assert.equal(body.totals.gained.now, null)
})
test('Instagram posts: 40 at most, each with its own numbers or none', async (t) => {
  const media = Array.from({ length: 41 }, (_, i) => ({
    id: 'm' + i,
    caption: i ? 'x'.repeat(900) : undefined,
    media_type: i === 2 ? 'VIDEO' : 'IMAGE',
    media_product_type: i === 1 ? 'REELS' : 'FEED',
    media_url: 'https://cdn.example.org/' + i,
    permalink: i === 3 ? 'javascript:alert(1)' : 'https://www.instagram.com/p/' + i,
    timestamp: '2026-12-22T20:00:00+0000',
    like_count: 7,
  }))
  let open = 0,
    peak = 0
  const w = await world(t, async (u) => {
    if (u.pathname.endsWith('/media')) return Response.json({ data: media })
    peak = Math.max(peak, ++open)
    await new Promise(setImmediate)
    open--
    const reel = u.pathname.includes('/m1/')
    assert.equal(u.search.includes('ig_reels_avg_watch_time'), reel)
    if (u.pathname.includes('/m4/'))
      return Response.json({ error: { code: 100 } }, { status: 400 })
    return Response.json({
      data: [
        { name: 'views', values: [{ value: 50 }] },
        { name: 'ig_reels_avg_watch_time', values: [{ value: 8200 }] },
      ],
    })
  })
  const { posts, more } = (await w.get('ig/posts?days=30')).body
  assert.equal(posts.length, 40)
  assert.equal(more, true)
  assert.equal(w.calls.length, 41)
  // Workers have six connections, and the time of a call that waits runs.
  assert.equal(peak, 6)
  assert.equal(posts[0].title, '')
  assert.equal(posts[1].title.length, 300)
  assert.equal(posts[1].stats.watched, 8.2)
  assert.equal(posts[1].kind, 'reel')
  assert.equal(posts[2].image, '')
  assert.equal(posts[3].link, '')
  assert.deepEqual([posts[4].stats.views, posts[4].stats.likes], [null, 7])
})
test('posts from after the period are left out, to the second', async (t) => {
  // December 23 ends at 8:00 UTC, and that day is the last one counted.
  const post = (id, timestamp) => ({ id, media_type: 'IMAGE', timestamp })
  let data = [
    post('today', '2026-12-24T18:00:00+0000'),
    post('after', '2026-12-24T08:00:00+0000'),
    post('last', '2026-12-24T07:59:59+0000'),
    post('first', '2026-12-17T08:00:00+0000'),
    post('before', '2026-12-17T07:59:59+0000'),
  ]
  const w = await world(t, (u) => {
    if (!u.pathname.endsWith('/media')) return Response.json({ data: [] })
    const [since, until] = ['since', 'until'].map((k) => new Date(u.searchParams.get(k) * 1000).toISOString())
    assert.deepEqual([since, until], ['2026-12-17T08:00:00.000Z', '2026-12-24T08:00:00.000Z'])
    return Response.json({ data })
  })
  const read = async () => {
    w.db.exec('DELETE FROM account_insights')
    return (await w.get('ig/posts?days=7')).body
  }
  let { posts, more } = await read()
  assert.deepEqual([posts.map((p) => p.id), more], [['last', 'first'], false])
  // A page that newer posts fill leaves some of the period's out.
  data = Array.from({ length: 41 }, (_, i) =>
    post('p' + i, i < 5 ? '2026-12-24T18:00:00+0000' : '2026-12-20T18:00:00+0000'))
  ;({ posts, more } = await read())
  assert.deepEqual([posts.length, more], [36, true])
})
test('an outage never looks like missing numbers', async (t) => {
  let broken = /nothing/,
    how
  const w = await world(t, (u) => {
    if (broken.test(u.href)) return how()
    if (u.pathname.endsWith('/media'))
      return Response.json({
        data: ['a', 'b'].map((id) => ({ id, media_type: 'IMAGE', timestamp: '2026-12-20T10:00:00+0000' })),
      })
    return instagram(u)
  })
  const older = () => w.db.prepare('UPDATE account_insights SET at=at-3600000').run()
  const good = (await w.get('ig')).body
  const outages = {
    'an error': () => new Response('', { status: 500 }),
    'a passing error': () => Response.json({ error: { code: -1 } }, { status: 400 }),
    'a transient error': () => Response.json({ error: { code: 100, is_transient: true } }, { status: 400 }),
    'a slow answer': () => new Response('', { status: 408 }),
    'no connection': () => {
      throw TypeError('fetch failed')
    },
    'a timeout': () => {
      throw new DOMException('slow', 'TimeoutError')
    },
  }
  for (const [name, fail] of Object.entries(outages)) {
    how = fail
    for (const part of [/breakdown=age/, /follower_count/, /time_series.*metric=reach|metric=reach.*time_series/]) {
      broken = part
      older()
      const { status, body } = await w.get('ig')
      assert.equal(status, 200)
      assert.ok(body.problem, name + ' in ' + part)
      assert.deepEqual([body.ages, body.daily], [good.ages, good.daily], name + ' in ' + part)
    }
    broken = /\/b\/insights/
    assert.equal((await w.get('ig/posts')).body.code, 'unavailable', name)
  }
  assert.equal(w.db.prepare("SELECT count(*) n FROM account_insights WHERE kind LIKE 'posts%'").get().n, 0)
  // It's asked once more, except after a timeout, which already took long.
  broken = /\/b\/insights/
  for (const [name, times] of [['an error', 2], ['no connection', 2], ['a timeout', 1]]) {
    how = outages[name]
    w.calls.length = 0
    await w.get('ig/posts')
    assert.equal(w.calls.filter((u) => broken.test(u.href)).length, times, name)
  }
  // One post is enough to run into a limit, which asking again makes worse.
  w.calls.length = 0
  how = () => Response.json({ error: { code: 4 } }, { status: 400 })
  assert.equal((await w.get('ig/posts')).body.code, 'busy')
  how = () => Response.json({ error: { code: 190 } }, { status: 400 })
  assert.equal((await w.get('ig/posts')).body.code, 'reconnect')
  assert.equal(w.calls.filter((u) => broken.test(u.href)).length, 2)
  let once = 0
  how = () => (once++ ? Response.json({ data: [{ name: 'views', values: [{ value: 3 }] }] }) : outages['an error']())
  assert.deepEqual((await w.get('ig/posts')).body.posts.map((p) => p.stats.views), [80, 3])
})
test('posts that may not be read say so, unless it is only some of them', async (t) => {
  let refused = /[ab]\/insights/
  const w = await world(t, (u) =>
    u.pathname.endsWith('/media')
      ? Response.json({
          data: ['a', 'b'].map((id) => ({ id, media_type: 'IMAGE', timestamp: '2026-12-20T10:00:00+0000' })),
        })
      : refused.test(u.pathname)
        ? Response.json({ error: { code: 10 } }, { status: 403 })
        : Response.json({ data: [{ name: 'views', values: [{ value: 3 }] }] }),
  )
  assert.equal((await w.get('ig/posts')).body.code, 'statistics')
  refused = /a\/insights/
  assert.deepEqual((await w.get('ig/posts')).body.posts.map((p) => p.stats.views), [null, 3])
})
const reports = (names, rows) =>
  Response.json({ columnHeaders: names.map((name) => ({ name })), rows })
function youtube(u) {
  const q = u.searchParams
  if (u.pathname.endsWith('/channels'))
    return Response.json({ items: [{ statistics: { subscriberCount: '4210' } }] })
  if (u.pathname.endsWith('/videos'))
    return Response.json({
      items: [{ id: 'a', snippet: { title: 'A', publishedAt: '2026-01-02T03:04:05Z' } }],
    })
  assert.equal(q.get('ids'), 'channel==MINE')
  const names = [q.get('dimensions'), ...q.get('metrics').split(',')].filter(Boolean)
  if (q.get('dimensions') === 'video,creatorContentType')
    return reports(['video', 'creatorContentType', 'views'], [
      ['a', 'SHORTS', 9],
      ['a', 'LIVE_STREAM', 2],
    ])
  const first = {
    creatorContentType: ['SHORTS', 'VIDEO_ON_DEMAND', 'SOMETHING_NEW'],
    insightTrafficSourceDetail: ['night hike'],
    subscribedStatus: ['UNSUBSCRIBED', 'SUBSCRIBED'],
    elapsedVideoTimeRatio: [0.01, 1],
    day: [q.get('startDate')],
    insightTrafficSourceType: ['SHORTS', 'YT_SEARCH'],
    country: ['IN'],
    ageGroup: ['age18-24', 'age65-'],
    gender: ['female', 'user_specified'],
    video: ['a', 'deleted'],
  }[q.get('dimensions')] ?? [null]
  return reports(
    names,
    first.map((x) => (x === null ? [] : [x]).concat(q.get('metrics').split(',').map((_, i) => 10 + i))),
  )
}
test('YouTube: its own numbers, as it reports them', async (t) => {
  const w = await world(t, youtube)
  const { body } = await w.get('yt?days=90')
  assert.equal(body.followers, 4210)
  assert.deepEqual(body.totals.views, { now: 10, before: 10 })
  assert.equal(body.totals.engaged.now, 11)
  assert.equal(body.totals.minutes.now, 12)
  assert.equal(body.totals.revenue, undefined)
  assert.equal(body.daily.views.length, 90)
  const totals = w.calls.map((u) => u.searchParams).filter((q) => q.get('metrics') && !q.get('dimensions'))
  assert.deepEqual(
    totals.map((q) => [q.get('startDate'), q.get('endDate')]),
    [
      ['2026-09-23', '2026-12-21'],
      ['2026-06-25', '2026-09-22'],
    ],
  )
  assert.deepEqual([body.daily.views[0], body.daily.views[1]], [10, null])
  assert.deepEqual(body.ages.map((a) => a.key), ['18-24', '65+'])
  assert.deepEqual(body.genders.map((a) => a.key), ['female', 'other'])
  assert.equal(body.sources[0].key, 'SHORTS')
  assert.deepEqual(body.formats.map((f) => f.key), ['short', 'video', 'other'])
  assert.deepEqual(body.formats[0].stats, { views: 10, engaged: 11, minutes: 12, watched: 13, percent: 14 })
  assert.deepEqual(body.searches, [{ key: 'night hike', value: 10 }])
  assert.deepEqual(body.subscribed.map((x) => x.key), ['UNSUBSCRIBED', 'SUBSCRIBED'])
  const searched = w.calls.find((u) => /TrafficSourceDetail/.test(u.search)).searchParams
  assert.equal(searched.get('filters'), 'insightTrafficSourceType==YT_SEARCH')
  const { posts } = (await w.get('yt/posts?days=90')).body
  // A deleted video has views but nothing to show.
  assert.deepEqual(posts.map((p) => p.id), ['a'])
  assert.equal(posts[0].link, 'https://www.youtube.com/shorts/a')
  // It was live first, but most people saw it as a Short.
  assert.equal(posts[0].format, 'short')
  assert.equal('revenue' in posts[0].stats, false)
  assert.ok(!w.calls.some((u) => /[Rr]evenue/.test(u.search)))
})
test('only a Short is linked as one', async (t) => {
  let kind = 'VIDEO_ON_DEMAND'
  const w = await world(t, (u) =>
    u.searchParams.get('dimensions') !== 'video,creatorContentType'
      ? youtube(u)
      : kind
        ? reports(['video', 'creatorContentType', 'views'], [['a', kind, 9]])
        : reports([], []),
  )
  for (kind of ['VIDEO_ON_DEMAND', 'LIVE_STREAM', '']) {
    w.db.exec('DELETE FROM account_insights')
    const { posts } = (await w.get('yt/posts')).body
    assert.equal(posts[0].link, 'https://www.youtube.com/watch?v=a', kind)
  }
})
test('revenue is only asked for when it was allowed, and may be refused', async (t) => {
  let earning = true
  const w = await world(t, (u) =>
    /Revenue/.test(u.search) && !earning
      ? Response.json({ error: { code: 403, errors: [{ reason: 'forbidden' }] } }, { status: 403 })
      : youtube(u),
  )
  w.db.exec("UPDATE connected_accounts SET extras='manage revenue' WHERE id='yt'")
  assert.deepEqual((await w.get('yt')).body.totals.revenue, { now: 10, before: 10 })
  assert.equal((await w.get('yt/posts')).body.posts[0].stats.revenue, 11)
  // A channel outside the Partner Program still gets everything else.
  earning = false
  w.db.exec('DELETE FROM account_insights')
  const { totals } = (await w.get('yt')).body
  assert.deepEqual([totals.revenue, totals.views.now], [{ now: null, before: null }, 10])
  assert.equal((await w.get('yt/posts')).body.posts[0].stats.revenue, null)
})
test('one video: every moment in seconds, and only from this channel', async (t) => {
  let owner = 'Xyt'
  const w = await world(t, (u) =>
    u.pathname.endsWith('/videos')
      ? Response.json({ items: [{ snippet: { channelId: owner }, contentDetails: { duration: 'PT1M40S' } }] })
      : youtube(u),
  )
  const add = (day, video) =>
    w.db.prepare("INSERT INTO reach_days VALUES('yt',?,?,40,2.5)").run(day, video)
  add('2026-12-20', 'v1')
  add('2026-12-01', 'v1')
  add('2026-12-20', 'v2')
  const { body } = await w.get('yt/videos/v1?days=7')
  assert.deepEqual(body.moments, [
    { at: 1, watching: 1000, against: 1100 },
    { at: 100, watching: 1000, against: 1100 },
  ])
  assert.deepEqual(body.reach, [{ day: '2026-12-20', impressions: 40, rate: 2.5 }])
  const q = w.calls.find((u) => /elapsed/.test(u.search)).searchParams
  assert.equal(q.get('filters'), 'video==v1')
  owner = 'someone'
  assert.equal((await w.get('yt/videos/v2?days=7')).status, 404)
  assert.equal((await w.get('yt/videos/' + encodeURIComponent('v1;country==US') + '?days=7')).status, 400)
  assert.equal((await w.get('ig/videos/v1?days=7')).status, 400)
  for (const [text, n] of [['PT5S', 5], ['PT1H1S', 3601], ['P1DT1M', 86460], [undefined, 0]])
    assert.equal(seconds(text), n)
})
test('a channel without any views has no numbers, not an error', async (t) => {
  const w = await world(t, (u) =>
    u.pathname.endsWith('/channels')
      ? Response.json({ items: [{ statistics: { hiddenSubscriberCount: true, subscriberCount: '0' } }] })
      : Response.json({ columnHeaders: [] }),
  )
  const { status, body } = await w.get('yt?days=7')
  assert.equal(status, 200)
  assert.equal(body.followers, null)
  assert.equal(body.totals.views.now, null)
  assert.deepEqual((await w.get('yt/posts?days=7')).body.posts, [])
})
test('answers are kept for a while, and outlive a failing platform', async (t) => {
  let down = false
  const w = await world(t, (u) => (down ? new Response('', { status: 503 }) : youtube(u)))
  const first = (await w.get('yt')).body
  const n = w.calls.length
  assert.deepEqual((await w.get('yt?days=30')).body, first)
  assert.equal(w.calls.length, n)
  // Another period is another question.
  await w.get('yt?days=7')
  assert.ok(w.calls.length > n)
  w.db.prepare('UPDATE account_insights SET at=?').run(Date.now() - 3600000)
  down = true
  const { status, body } = await w.get('yt')
  assert.equal(status, 200)
  assert.equal(body.totals.views.now, 10)
  assert.match(body.problem, /isn’t|didn’t/)
  assert.equal((await w.get('yt/posts')).status, 503)
  // Access that is gone isn't even tried.
  down = false
  w.db.exec("UPDATE connected_accounts SET problem='reconnect' WHERE id='yt'")
  const before = w.calls.length
  assert.match((await w.get('yt')).body.problem, /Reconnect/)
  assert.equal((await w.get('yt/posts')).body.code, 'reconnect')
  assert.equal(w.calls.length, before)
})
test('reading statistics never undoes a reconnection', async (t) => {
  const w = await world(t, () => assert.fail('Not asked'))
  const { access } = await import('../src/accounts/accounts.ts')
  const old = await seal(w.env, 'youtubeXyt', { access: 'token', refresh: 'old' })
  w.db.prepare("UPDATE connected_accounts SET secret=?,expires=0 WHERE id='yt'").run(old)
  Object.assign(w.env, { YT_CLIENT_ID: 'id', YT_CLIENT_SECRET: 'secret' })
  const account = w.db.prepare("SELECT * FROM connected_accounts WHERE id='yt'").get()
  let meanwhile = () => {}
  globalThis.fetch.mock.mockImplementation(async () => {
    meanwhile()
    return Response.json({ access_token: 'renewed', expires_in: 3600 })
  })
  const now = () => w.db.prepare("SELECT secret,expires FROM connected_accounts WHERE id='yt'").get()
  meanwhile = () => w.db.exec("UPDATE connected_accounts SET secret='newer',expires=9 WHERE id='yt'")
  assert.equal(await access(w.env, account), 'renewed')
  assert.deepEqual({ ...now() }, { secret: 'newer', expires: 9 })
  // Without one, the renewed access is kept.
  meanwhile = () => {}
  w.db.prepare("UPDATE connected_accounts SET secret=?,expires=0 WHERE id='yt'").run(old)
  await access(w.env, account)
  assert.equal(now().expires, Date.now() + 3600000)
})
test('one creator can’t use up the platform’s limit', async (t) => {
  const w = await world(t, youtube)
  const keys = []
  w.env.LIMITER = { limit: async ({ key }) => ({ success: keys.push(key) < 2 }) }
  assert.equal((await w.get('yt')).status, 200)
  assert.equal((await w.get('yt/posts')).body.code, 'busy')
  assert.deepEqual(keys, ['insights u', 'insights u'])
  // What is kept needs no permission.
  assert.equal((await w.get('yt')).body.problem, undefined)
  const used = () => w.db.prepare('SELECT coalesce(sum(used),0) n FROM youtube_quota').get().n
  assert.equal(used(), 1)
  // Nor may they use up what publishing needs from YouTube.
  delete w.env.LIMITER
  w.db.exec('UPDATE youtube_quota SET used=1500')
  const before = w.calls.length
  assert.equal((await w.get('yt/posts')).body.code, 'busy')
  assert.equal(w.calls.length, before)
  assert.equal(used(), 1500)
})
test('refusals say what to do, and none of them blocks publishing', async (t) => {
  let answer
  const w = await world(t, () => answer())
  const says = async (status, error, code) => {
    answer = () => Response.json({ error }, { status })
    const r = await w.get('ig')
    assert.equal(r.body.code, code, JSON.stringify(error))
    assert.equal(w.db.prepare("SELECT problem FROM connected_accounts WHERE id='ig'").get().problem, null)
  }
  await says(400, { code: 190 }, 'reconnect')
  await says(403, { code: 10 }, 'statistics')
  await says(400, { code: 4 }, 'busy')
  await says(403, { code: 403, errors: [{ reason: 'quotaExceeded' }] }, 'busy')
  await says(403, { code: 403, errors: [{ reason: 'insufficientPermissions' }] }, 'statistics')
  await says(500, null, 'unavailable')
  answer = () => {
    throw Error('network')
  }
  assert.equal((await w.get('ig')).body.code, 'unavailable')
  // Accounts from before statistics existed never granted them.
  const n = w.calls.length
  w.db.exec("UPDATE connected_accounts SET insights=NULL WHERE id='ig'")
  assert.equal((await w.get('ig')).body.code, 'statistics')
  assert.equal(w.calls.length, n)
})
test('only the owner reads them, and they go with the account', async (t) => {
  const w = await world(t, youtube)
  assert.equal((await w.get('yt?days=30')).status, 200)
  assert.equal((await w.get('yt?days=5000')).status, 400)
  w.as('v')
  assert.equal((await w.get('yt')).status, 404)
  w.as('u')
  const kept = () => w.db.prepare('SELECT count(*) n FROM account_insights').get().n
  assert.equal(kept(), 1)
  w.db.prepare('UPDATE account_insights SET at=?').run(Date.now() - 8 * day)
  await retain(w.env)
  assert.equal(kept(), 0)
  await w.get('yt')
  w.db.exec("DELETE FROM connected_accounts WHERE id='yt'")
  assert.equal(kept(), 0)
})
test('demo numbers are the same every time and agree with each other', async (t) => {
  const w = await world(t, () => assert.fail('The demo asks no platform'))
  w.env.MODE = 'demo'
  w.db.exec("UPDATE connected_accounts SET mode='demo'")
  for (const id of ['ig', 'yt']) {
    const [a, b, long] = await Promise.all(['?days=30', '?days=30', '?days=90'].map((q) => w.get(id + q)))
    assert.equal(a.body.sample, true)
    assert.deepEqual({ ...a.body, at: 0 }, { ...b.body, at: 0 })
    const name = id === 'ig' ? 'reach' : 'views'
    assert.deepEqual(a.body.daily[name], long.body.daily[name].slice(-30))
    assert.ok(Object.values(a.body.totals).every((x) => x.now === null || x.now >= 0))
    const { posts } = (await w.get(id + '/posts?days=30')).body
    assert.ok(posts.length > 3)
    assert.ok(posts.every((p) => p.at < Date.now()))
    if (id === 'ig') {
      const { body } = await w.get('ig?days=1')
      assert.deepEqual([body.rolling, body.sample, body.totals.views.before], [true, true, null])
      const last = (await w.get('ig/posts?days=1')).body.posts
      assert.ok(last.every((p) => p.at >= Date.now() - day && p.at < Date.now()))
    }
    if (id === 'yt') {
      const { body } = await w.get('yt/videos/v1?days=7')
      assert.deepEqual([body.moments.length, body.reach.length, body.sample], [100, 7, true])
    }
  }
})
