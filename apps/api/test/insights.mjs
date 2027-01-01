import test from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { database } from './d1.mjs'
import { seal } from '../src/accounts/accounts.ts'
import { insightRoutes } from '../src/insights/insights.ts'
import { seconds } from '../src/insights/youtube.ts'
import { counted, dayOf, daysIn, midnight, shift, spans } from '../src/insights/statistics.ts'
import { retain } from '../src/accounts/retention.ts'
import { track } from '../src/insights/track.ts'
import { gather } from '../src/insights/stories.ts'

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
  // Unless it says how far it got. It can't be done with a day that isn't over.
  for (const [days, last] of [
    [[], '2026-12-20'],
    [['2026-12-14', '2026-12-18'], '2026-12-20'],
    [['2026-12-21', '2026-12-20'], '2026-12-21'],
    [['2026-12-23'], '2026-12-22'],
  ])
    assert.equal(counted(days, at), last)
  assert.deepEqual(spans('youtube', 7, at, '2026-12-22').now, now)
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
    if (u.pathname.endsWith('/collaborative_media')) return w.others(u)
    calls.push(u)
    return reply(u)
  })
  const logged = []
  t.mock.method(console, 'error', (...args) => logged.push(JSON.stringify(args)))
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
  const later = (minutes) => t.mock.timers.setTime(Date.now() + minutes * 60000)
  const w = {
    db,
    env,
    calls,
    logged,
    get,
    later,
    as: (id) => (user = id),
    // Nobody's collaborator, as most accounts.
    others: () => Response.json({ data: [] }),
  }
  return w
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
  if (metric === 'views' && q.get('breakdown') === 'media_product_type')
    return Response.json({ data: [split(metric, { STORY: 10, REEL: 90, AD: 0 })] })
  if (metric === 'views' && q.get('breakdown') === 'follow_type')
    return Response.json({ data: [split(metric, { FOLLOWER: 20, NON_FOLLOWER: 80 })] })
  if (metric === 'total_interactions' && q.get('breakdown') === 'follow_type')
    return Response.json({ data: [split(metric, { FOLLOWER: 6, NON_FOLLOWER: 3 })] })
  if (metric === 'total_interactions')
    return Response.json({ data: [split(metric, { REEL: 7, POST: 2 })] })
  if (metric.startsWith('accounts_engaged'))
    return Response.json({
      data: [total('accounts_engaged', 12), total('profile_views', 5), total('viewers', 55), total('total_views', 104)],
    })
  // Saves are missing, as when the platform has no data.
  const now = dayOf(since * 1000) >= '2026-11-24'
  return Response.json({
    data: [total('views', now ? 100 : 80), total('reach', now ? 60 : 50), total('total_interactions', 9), total('likes', 0)],
  })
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
  assert.deepEqual(body.interacted[0], { key: 'REEL', value: 7 })
  assert.deepEqual(body.interactors[0], { key: 'FOLLOWER', value: 6 })
  assert.equal(body.subscribed, undefined)
  assert.deepEqual(body.totals.views, { now: 100, before: 80 })
  assert.deepEqual(body.totals.reach, { now: 60, before: 50 })
  assert.deepEqual(body.totals.likes, { now: 0, before: 0 })
  assert.deepEqual(body.totals.saves, { now: null, before: null })
  assert.deepEqual(body.totals.gained, { now: 9, before: null })
  assert.equal(body.daily.reach.length, 30)
  assert.equal(body.daily.reach[0], 5)
  assert.equal(body.daily.reach[1], null)
  assert.deepEqual(body.daily.viewers, body.daily.reach)
  assert.deepEqual(body.sources[0], { key: 'NON_FOLLOWER', value: 70 })
  assert.deepEqual(body.places, [
    { key: 'REEL', value: 90 },
    { key: 'STORY', value: 10 },
  ])
  const { engagers, visits, viewers, everywhere, clicks } = body.totals
  assert.deepEqual([engagers, visits, viewers, everywhere].map((x) => x.now), [12, 5, 55, 104])
  assert.equal(clicks.now, null)
  assert.equal(body.daily.followers.length, 30)
  assert.ok(!JSON.stringify(body).includes('token'))
})
// The 24 hours up to noon on Thursday, as both places ask for them.
const lastDay = ['2026-12-23T20:00:00.000Z', '2026-12-24T20:00:00.000Z']
const range = (u) => ['since', 'until'].map((x) => new Date(u.searchParams.get(x) * 1000).toISOString())
test('Instagram: the last 24 hours run up to now, with nothing to compare', async (t) => {
  const w = await world(t, (u) =>
    u.pathname.endsWith('/media')
      ? Response.json({
          data: ['2026-12-24T19:00:00+0000', '2026-12-23T20:00:00+0000', '2026-12-23T19:59:59+0000'].map(
            (timestamp, i) => ({ id: String(i), media_type: 'IMAGE', timestamp }),
          ),
        })
      : /\/\d\/insights/.test(u.pathname)
        ? lifetime({ views: 5 })
        : instagram(u),
  )
  const { body } = await w.get('ig?days=1')
  assert.deepEqual([body.rolling, body.from, body.to], [true, '2026-12-23', '2026-12-24'])
  const windows = w.calls.filter((u) => u.searchParams.has('since'))
  assert.equal(windows.length, 7)
  for (const u of windows) {
    assert.equal(u.searchParams.get('metric_type'), 'total_value')
    assert.deepEqual(range(u), lastDay)
  }
  const { views, reach, gained, visits } = body.totals
  assert.deepEqual([views, reach, gained, visits], [100, 60, 9, 5].map((now) => ({ now, before: null })))
  assert.deepEqual(body.sources[0], { key: 'NON_FOLLOWER', value: 70 })
  assert.deepEqual(body.interactors[0], { key: 'FOLLOWER', value: 6 })
  assert.deepEqual(body.daily, {})
  const recent = (await w.get('ig/posts?days=1')).body
  assert.deepEqual([recent.rolling, recent.posts.map((p) => p.id)], [true, ['0', '1']])
  // They move on, so they're looked at again sooner than whole days.
  w.calls.length = 0
  w.later(6)
  await w.get('ig?days=1')
  assert.ok(w.calls.length)
  // YouTube would have nothing to say, so it isn't asked.
  const n = w.calls.length
  for (const path of ['yt?days=1', 'yt/posts?days=1', 'yt/posts/v1?days=1'])
    assert.equal((await w.get(path)).status, 400, path)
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
test('the last 24 hours never have numbers of other 24 hours', async (t) => {
  let down = false
  const w = await world(t, (u) =>
    down && !/metric=views%2Creach/.test(u.search) ? new Response('', { status: 500 }) : instagram(u),
  )
  await w.get('ig?days=1')
  down = true
  w.later(60)
  const { totals, followers, places, problem, missing } = (await w.get('ig?days=1')).body
  assert.deepEqual([totals.views.now, totals.visits, places, followers], [100, undefined, [], 1200])
  assert.ok(problem && missing.includes('places'))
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
  for (const metric of ['views,', 'follows']) assert.deepEqual(asked(w.calls, metric), windows, metric)
  // Single days can be asked for in parts, so none of them is an hour short.
  assert.deepEqual(asked(w.calls, 'reach'), [
    windows[0],
    ['2026-10-25', '2026-11-09'],
    ['2026-11-09', '2026-11-24'],
    windows[2],
  ])
  assert.deepEqual(body.totals.views, { now: 260, before: null })
  for (const name of ['reach', 'viewers', 'engagers'])
    assert.deepEqual(body.totals[name], { now: null, before: null }, name)
  assert.deepEqual(body.totals.visits, { now: 15, before: null })
  assert.equal(body.daily.reach.length, 90)
  assert.equal(body.daily.gained, undefined)
  assert.deepEqual(body.sources, [])
  // People can't be added up, but their views can.
  assert.deepEqual(body.subscribed, [
    { key: 'NON_FOLLOWER', value: 240 },
    { key: 'FOLLOWER', value: 60 },
  ])
  assert.ok(w.calls.length <= 40, w.calls.length + ' calls')
})
// Instagram has nothing for some of the 90 days, which come in three windows.
const windowOf = (u) => ['2026-09-25', '2026-10-25', '2026-11-24'].findLastIndex((day) => asked([u], '')[0][0] >= day)
const nothingFor = (lacking, metric = /./, answer = () => Response.json({ data: [] })) => (u) =>
  u.searchParams.has('since') && lacking.includes(windowOf(u)) && metric.test(u.searchParams.get('metric'))
    ? answer()
    : instagram(u)
test('days Instagram has nothing for are left out of the totals, and named', async (t) => {
  let reply
  const w = await world(t, (u) => reply(u))
  const read = async (...how) => {
    reply = nothingFor(...how)
    w.db.exec('DELETE FROM account_insights')
    return (await w.get('ig?days=90')).body
  }
  const [first, second, third] = [
    { from: '2026-09-25', to: '2026-10-24' },
    { from: '2026-10-25', to: '2026-11-23' },
    { from: '2026-11-24', to: '2026-12-23' },
  ]
  // An account that became a professional one after the first of them. Instagram
  // may also refuse to say anything about those, or not say why.
  const unknown = () => Response.json({ error: { code: 1 } }, { status: 500 })
  for (const answer of [undefined, refusal, unknown]) {
    const young = await read([0], /./, answer)
    assert.deepEqual([young.without, young.problem], [[first], undefined])
    assert.equal(!!young.missing?.includes('totals'), answer === unknown)
    const { views, visits, gained, reach } = young.totals
    assert.deepEqual([views.now, visits.now, gained.now, reach.now], [180, 10, 18, null])
    assert.deepEqual(young.places[0], { key: 'REEL', value: 180 })
    assert.deepEqual([young.daily.reach[0], young.daily.reach[30]], [null, 5])
  }
  // People can be counted where there's only one.
  const younger = await read([0, 1])
  assert.deepEqual(younger.without, [{ from: first.from, to: second.to }])
  assert.deepEqual([younger.totals.views.now, younger.totals.reach.now, younger.totals.viewers.now], [100, 60, 55])
  assert.deepEqual((await read([1])).without, [second])
  const apart = await read([0, 2])
  assert.deepEqual([apart.without, apart.totals.views.now], [[first, third], 80])
  // Where only one kind of number is missing, a sum of the others would be wrong.
  const partly = await read([1], /^follows/)
  assert.deepEqual([partly.without, partly.totals.gained.now, partly.totals.views.now], [undefined, null, 260])
  assert.ok(partly.missing.includes('totals'))
  const placeless = await read([1], /^views$/)
  assert.deepEqual([placeless.places, placeless.missing], [[], ['subscribed', 'places']])
  // Unless there was none of it, which the totals tell.
  const hidden = await read([1], /^total_interactions$/)
  assert.deepEqual([hidden.interacted, hidden.missing], [[], ['interacted', 'interactors']])
  w.db.exec('DELETE FROM account_insights')
  reply = (u) =>
    u.searchParams.get('metric')?.startsWith('views,') && windowOf(u) === 1
      ? Response.json({ data: [total('views', 80)] })
      : nothingFor([1], /^total_interactions$/)(u)
  const calm = (await w.get('ig?days=90')).body
  assert.deepEqual([calm.interacted[0], calm.interactors[0], calm.missing], [
    { key: 'REEL', value: 14 },
    { key: 'FOLLOWER', value: 12 },
    undefined,
  ])
  // What is left out is left out of everything.
  const { totals, places, without } = await read([1], /^views,/)
  assert.deepEqual([without, totals.views.now, totals.visits.now, totals.gained.now], [[second], 180, 10, 18])
  assert.equal(places[0].value, 180)
  // Without any, it's an account without numbers.
  const none = await read([0, 1, 2])
  assert.deepEqual([none.without, none.totals.views.now, none.problem], [undefined, null, undefined])
})
test('a period doesn’t lose days it had before', async (t) => {
  let reply = instagram
  const w = await world(t, (u) => reply(u))
  const read = async () => {
    const { totals, places, without, daily, problem } = (await w.get('ig?days=90')).body
    const known = daily.reach?.filter((n) => n !== null).length
    return [totals.views.now, places[0]?.value, without, known, !!problem]
  }
  const all = await read()
  assert.deepEqual(all, [260, 270, undefined, 4, false])
  for (const lacking of [[0], [1], [0, 1, 2]]) {
    reply = nothingFor(lacking)
    w.later(16)
    assert.deepEqual(await read(), [...all.slice(0, 4), true], lacking.join())
  }
  // Sums of some days are never mixed with those of others.
  w.db.exec('DELETE FROM account_insights')
  for (const [lacking, how, views, reach, visits] of [
    [[0, 1], /./, 100, 60, 5],
    [[0, 1], /^(accounts|follows|views$)/, 180, null, null],
    [[0], /./, 180, null, 10],
  ]) {
    const some = nothingFor(lacking, how)
    // The first of them is never there.
    reply = (u) => (u.searchParams.has('since') && windowOf(u) === 0 ? nothingFor([0])(u) : some(u))
    w.later(16)
    const { totals } = (await w.get('ig?days=90')).body
    assert.deepEqual([totals.views, totals.reach, totals.visits].map((x) => x.now), [views, reach, visits])
  }
  reply = instagram
  w.later(16)
  await read()
  // The next day, they're others. The numbers of single days still hold.
  w.later(12 * 60)
  reply = () => Response.json({ data: [] })
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await read(), [null, undefined, undefined, 3, true])
    const { problem, missing } = (await w.get('ig?days=90')).body
    assert.match(problem, /^Instagram sent no numbers this time, although it had some before/)
    assert.deepEqual(missing, ['totals'])
    w.later(6)
  }
  // A day later that's all there is to say.
  w.later(12 * 60)
  assert.deepEqual(await read(), [null, undefined, undefined, 0, false])
  // A zero is no gap, even where the days before have nothing at all.
  reply = instagram
  await w.get('ig?days=7')
  reply = (u) =>
    Response.json({
      data: u.searchParams.get('metric')?.startsWith('views,') && u.searchParams.get('until') * 1000 > Date.now() - 2 * day
        ? [total('views', 0)]
        : [],
    })
  w.later(23 * 60)
  const { totals, problem } = (await w.get('ig?days=7')).body
  assert.deepEqual([totals.views, problem], [{ now: 0, before: null }, undefined])
})
test('a small account without an audience still gets its numbers', async (t) => {
  const refused = () => Response.json({ error: { code: 100 } }, { status: 400 })
  const w = await world(t, (u) =>
    /demographics|follower_count|follows|online/.test(u.search) ? refused() : instagram(u),
  )
  const { body } = await w.get('ig?days=7')
  assert.equal(body.totals.views.now, 100)
  assert.equal(body.totals.gained.now, null)
  assert.equal(body.daily.followers, undefined)
  const { crowds, online } = (await w.get('ig/audience')).body
  const nobody = { ages: [], genders: [], countries: [], cities: [] }
  assert.deepEqual(crowds, { followers: nobody, reached: nobody, engaged: nobody })
  assert.deepEqual(online, [])
})
test('an audience that is gone for a moment isn’t one of nobody', async (t) => {
  let empty = false
  let followers = 1200
  const w = await world(t, (u) =>
    /demographics|online/.test(u.search)
      ? Response.json({
          data: empty
            ? []
            : /online/.test(u.search)
              ? [{ values: [{ value: { 1: 5 } }] }]
              : [split('x', { F: 75, M: 25 })],
        })
      : Response.json({ followers_count: followers }),
  )
  const read = async () => {
    const { crowds, online, problem, missing } = (await w.get('ig/audience')).body
    return [crowds.followers.genders.length, online[1], !!problem, missing]
  }
  assert.deepEqual(await read(), [2, 5, false, undefined])
  empty = true
  w.later(6 * 60 + 1)
  assert.deepEqual(await read(), [2, 5, true, ['crowds', 'online']])
  // With as many followers, there's something, so it's asked for again soon.
  w.db.exec('DELETE FROM account_insights')
  assert.deepEqual(await read(), [0, null, false, ['crowds', 'online']])
  empty = false
  w.later(16)
  assert.deepEqual(await read(), [2, 5, false, undefined])
  // Below 100, that's how it is.
  empty = true
  followers = 99
  w.db.exec('DELETE FROM account_insights')
  assert.deepEqual(await read(), [0, null, false, undefined])
  w.calls.length = 0
  w.later(16)
  await read()
  assert.equal(w.calls.length, 0)
})
test('newer numbers an account doesn’t have never cost it the older ones', async (t) => {
  const w = await world(t, (u) =>
    /viewers/.test(u.search) ? Response.json({ error: { code: 100 } }, { status: 400 }) : instagram(u),
  )
  const { totals } = (await w.get('ig?days=7')).body
  assert.deepEqual([totals.views.now, totals.visits.now, totals.viewers], [100, 5, undefined])
})
test('who the audience is, and when it is there', async (t) => {
  let percentages = true
  const w = await world(t, (u) => {
    const q = u.searchParams
    const metric = q.get('metric')
    if (metric === 'online_followers') {
      assert.ok(q.get('until') - q.get('since') <= 30 * 86400)
      return Response.json({
        data: [{ values: [{ value: { 0: 10, 9: 40 } }, { value: { 0: 20 } }, { value: {} }] }],
      })
    }
    const by = q.get('breakdown')
    if (metric === 'follower_demographics_percentage') {
      // It has no timeframe, and Instagram refuses it with one.
      assert.equal(q.get('timeframe'), null)
      return percentages
        ? Response.json({ data: [split(metric, by === 'gender' ? { F: 61.5, M: 38.5 } : { b: 20, a: 30 })] })
        : Response.json({ error: { code: 100 } }, { status: 400 })
    }
    assert.equal(q.get('timeframe'), 'this_month')
    return Response.json({
      data: [
        split(
          metric,
          { age: { '25-34': 30, '18-24': 10 }, gender: { F: 3, U: 1 }, country: { IN: 5, US: 15 }, city: {} }[by],
        ),
      ],
    })
  })
  const { crowds, online } = (await w.get('ig/audience')).body
  assert.deepEqual(crowds.followers.genders, [
    { key: 'female', value: 61.5 },
    { key: 'male', value: 38.5 },
  ])
  assert.deepEqual(crowds.followers.cities, [
    { key: 'a', value: 30 },
    { key: 'b', value: 20 },
  ])
  assert.deepEqual(crowds.reached.ages, [
    { key: '18-24', value: 25 },
    { key: '25-34', value: 75 },
  ])
  assert.deepEqual(crowds.engaged.genders.map((g) => g.key), ['female', 'other'])
  assert.deepEqual(crowds.engaged.countries[0], { key: 'US', value: 75 })
  assert.deepEqual([online.length, online[0], online[9], online[1]], [24, 15, 40, null])
  // Where Instagram has no percentages, they come from how many people it counts.
  percentages = false
  w.db.exec('DELETE FROM account_insights')
  assert.deepEqual((await w.get('ig/audience')).body.crowds.followers.ages[1], { key: '25-34', value: 75 })
  assert.equal((await w.get('yt/audience')).status, 400)
})
test('a breakdown is read by the name Instagram gives it', async (t) => {
  let named = true
  const w = await world(t, (u) => {
    const q = u.searchParams
    const by = q.get('breakdown')
    if (q.get('metric') === 'online_followers') return refusal()
    if (/percentage/.test(q.get('metric'))) return refusal()
    return Response.json({
      data: [
        {
          name: q.get('metric'),
          total_value: {
            breakdowns: [
              {
                ...(named && { dimension_keys: ['timeframe', by] }),
                results: [
                  { dimension_values: ['LAST_90_DAYS', { gender: 'f', city: 'Pune' }[by] ?? 'AR'], value: 3 },
                  { dimension_values: ['LAST_90_DAYS', { gender: 'M', city: 'Goa' }[by] ?? 'US'], value: 1 },
                ],
              },
            ],
          },
        },
      ],
    })
  })
  for (named of [true, false]) {
    w.db.exec('DELETE FROM account_insights')
    const { reached } = (await w.get('ig/audience')).body.crowds
    assert.deepEqual(reached.countries, [{ key: 'AR', value: 75 }, { key: 'US', value: 25 }])
    assert.deepEqual(reached.genders.map((x) => x.key), ['female', 'male'])
    assert.deepEqual(reached.cities.map((x) => x.key), ['Pune', 'Goa'])
  }
})
const media = (id, timestamp, rest = {}) => ({ id, media_type: 'IMAGE', media_product_type: 'FEED', timestamp, ...rest })
const lifetime = (values) =>
  Response.json({ data: Object.entries(values).map(([name, value]) => ({ name, values: [{ value }] })) })
const refusal = (message = 'Unsupported') => Response.json({ error: { code: 100, message } }, { status: 400 })
test('Instagram posts: each with its own numbers or none, and the older ones after them', async (t) => {
  const start = Date.parse('2026-12-24T19:00:00Z')
  const list = Array.from({ length: 41 }, (_, i) =>
    media(String(i + 1), new Date(start - i * 3600000).toISOString().replace('.000Z', '+0000'), {
      caption: i ? 'x'.repeat(900) : undefined,
      media_type: i === 2 ? 'VIDEO' : 'IMAGE',
      media_product_type: i === 1 ? 'REELS' : 'FEED',
      media_url: 'https://cdn.example.org/' + i,
      permalink: i === 3 ? 'javascript:alert(1)' : 'https://www.instagram.com/p/' + i,
      like_count: i === 5 ? undefined : 7,
    }),
  )
  let open = 0,
    peak = 0
  const w = await world(t, async (u) => {
    if (u.pathname.endsWith('/media')) {
      const until = Number(u.searchParams.get('until') ?? Infinity) * 1000
      return Response.json({ data: list.filter((m) => Date.parse(m.timestamp) <= until).slice(0, 31) })
    }
    peak = Math.max(peak, ++open)
    await new Promise(setImmediate)
    open--
    const reel = u.pathname.includes('/2/')
    assert.equal(u.search.includes('ig_reels_avg_watch_time'), reel)
    if (u.pathname.includes('/5/')) return refusal()
    assert.equal(u.search.includes('profile_visits'), !reel)
    return lifetime({
      views: 50,
      likes: 9,
      ...(reel && { ig_reels_avg_watch_time: 8200, ig_reels_video_view_total_time: 120000, reels_skip_rate: 31.5 }),
    })
  })
  const { posts, more, older } = (await w.get('ig/posts?days=30')).body
  assert.deepEqual([posts.length, more, older], [30, true, posts[29].at])
  // The list, one for each post, and another for the one that was refused.
  assert.equal(w.calls.length, 32)
  // Workers have six connections, and the time of a call that waits runs.
  assert.equal(peak, 6)
  assert.equal(posts[0].title, '')
  assert.equal(posts[1].title.length, 300)
  assert.deepEqual([posts[1].kind, posts[1].stats.watched, posts[1].stats.minutes, posts[1].stats.skipped], ['reel', 8.2, 2, 31.5])
  assert.equal(posts[2].image, '')
  assert.equal(posts[3].link, '')
  assert.deepEqual([posts[4].stats.views, posts[4].stats.likes], [null, 7])
  // Hidden from the post, but not from its owner.
  assert.equal(posts[5].stats.likes, 9)
  const rest = (await w.get('ig/posts?days=30&older=' + older)).body
  assert.deepEqual([rest.posts.at(-1).id, rest.more, rest.older], ['41', false, undefined])
  for (const wrong of ['x', '5', '1e40', '-1'])
    assert.equal((await w.get('ig/posts?older=' + wrong)).status, 400, wrong)
})
test('posts of today are there right away, and those from before the period aren’t', async (t) => {
  const data = [
    media('1', '2026-12-24T19:59:00+0000'),
    media('2', '2026-12-24T08:00:00+0000'),
    media('3', '2026-12-17T08:00:00+0000'),
    media('4', '2026-12-17T07:59:59+0000'),
  ]
  const w = await world(t, (u) => {
    if (!u.pathname.endsWith('/media')) return Response.json({ data: [] })
    assert.equal(u.searchParams.get('since') * 1000, Date.parse('2026-12-17T08:00:00Z'))
    assert.equal(u.searchParams.get('until'), null)
    return Response.json({ data })
  })
  const { posts, more, from, to } = (await w.get('ig/posts?days=7')).body
  assert.deepEqual([posts.map((p) => p.id), more], [['1', '2', '3'], false])
  // The days its charts cover end sooner, and it says so.
  assert.deepEqual([from, to], ['2026-12-17', '2026-12-23'])
})
test('a number Instagram refuses costs a few calls, not one for each post', async (t) => {
  const data = Array.from({ length: 30 }, (_, i) => media(String(i + 1), '2026-12-20T10:00:00+0000'))
  let refused = /reposts/
  const w = await world(t, (u) =>
    u.pathname.endsWith('/media')
      ? Response.json({ data })
      : refused.test(u.search)
        ? refusal()
        : lifetime({ views: 3 }),
  )
  const read = async () => {
    w.calls.length = 0
    w.db.exec('DELETE FROM account_insights')
    return (await w.get('ig/posts')).body.posts.map((p) => p.stats.views)
  }
  assert.deepEqual(new Set(await read()), new Set([3]))
  assert.ok(w.calls.length <= 37, w.calls.length + ' calls')
  // All from before the account was a professional one.
  refused = /./
  assert.deepEqual(new Set(await read()), new Set([null]))
  assert.ok(w.calls.length <= 42, w.calls.length + ' calls')
})
test('what is new shows within minutes, with the last 24 hours', async (t) => {
  let views = 40
  let data = [media('1', '2026-12-24T19:30:00+0000'), media('2', '2025-01-01T10:00:00+0000')]
  const w = await world(t, (u) => {
    const q = u.searchParams
    if (u.pathname.endsWith('/media')) return Response.json({ data })
    if (/\/\d+\/insights/.test(u.pathname)) return lifetime({ views })
    if (!u.pathname.endsWith('/insights')) return Response.json({ followers_count: 90 })
    assert.equal(q.get('until') - q.get('since'), 86400)
    assert.equal(q.get('until') * 1000, Math.floor(Date.now() / 1000) * 1000)
    return q.get('breakdown')
      ? refusal()
      : Response.json({ data: [total('views', 210), total('reach', 150)] })
  })
  const { body } = await w.get('ig/latest')
  assert.equal(body.followers, 90)
  assert.deepEqual(body.posts.map((p) => [p.id, p.stats.views]), [['1', 40], ['2', 40]])
  assert.deepEqual([body.day.views, body.day.reach, body.day.likes, body.day.gained], [210, 150, null, null])
  views = 55
  const seen = async (path) => (await w.get(path)).body.posts[0].stats.views
  w.later(0.5)
  assert.equal(await seen('ig/latest'), 40)
  assert.equal(await seen('ig/latest?fresh=1'), 40)
  w.later(0.6)
  assert.equal(await seen('ig/latest'), 40)
  assert.equal(await seen('ig/latest?fresh=1'), 55)
  views = 70
  w.later(2)
  assert.equal(await seen('ig/latest'), 70)
  // Nothing posted yet, and nothing counted yet.
  data = []
  w.db.exec('DELETE FROM account_insights')
  assert.deepEqual((await w.get('ig/latest')).body.posts, [])
})
test('Instagram’s views by day are gathered once, and only the last ones again', async (t) => {
  let broken = false
  const w = await world(t, (u) => {
    const q = u.searchParams
    const [since, until] = ['since', 'until'].map((x) => dayOf(q.get(x) * 1000))
    assert.equal(until, shift(since, 1))
    if (broken && since < '2026-12-20') return new Response('', { status: 500 })
    if (since === '2026-12-10') return Response.json({ data: [] })
    return Response.json({ data: [total('views', Number(since.slice(-2))), total('likes', 1)] })
  })
  const read = async (path) => {
    w.calls.length = 0
    return (await w.get(path)).body
  }
  const month = await read('ig/days?days=30')
  assert.deepEqual([w.calls.length, month.left, month.daily.views.length], [30, 0, 30])
  assert.deepEqual([month.daily.views.at(-1), month.daily.views[16], month.daily.saves[0]], [23, null, null])
  // A shorter period needs none, and a longer one the rest, 30 at a time.
  const week = await read('ig/days?days=7')
  assert.deepEqual([w.calls.length, week.daily.views], [0, month.daily.views.slice(-7)])
  let long = await read('ig/days?days=90')
  assert.deepEqual([w.calls.length, long.left], [30, 30])
  // It isn't done, so asking again goes on.
  long = await read('ig/days?days=90')
  assert.deepEqual([w.calls.length, long.left], [30, 0])
  assert.equal(long.daily.views.filter((v) => v === null).length, 1)
  w.later(61)
  await read('ig/days?days=90')
  assert.deepEqual(w.calls.map((u) => dayOf(u.searchParams.get('since') * 1000)).sort(), ['2026-12-22', '2026-12-23'])
  // What arrived before an outage is kept.
  w.db.exec('DELETE FROM account_insights')
  broken = true
  const some = await read('ig/days?days=30')
  assert.deepEqual([some.daily.views.at(-1), some.daily.views[0], some.left], [23, null, 0])
  assert.equal((await w.get('yt/days')).status, 400)
})
test('a day is read again until Instagram has finished counting it', async (t) => {
  let views = 40
  const w = await world(t, () => Response.json({ data: [total('views', views)] }))
  const read = async () => {
    w.calls.length = 0
    const { daily } = (await w.get('ig/days?days=7')).body
    return daily.views
  }
  // Read right after the 23rd ended, and not again for days.
  assert.equal((await read()).at(-1), 40)
  views = 100
  w.later(5 * 24 * 60)
  const days = await read()
  // The first that is still on the page is the 22nd.
  assert.deepEqual([days[0], days[1]], [100, 100])
  assert.equal(w.calls.length, 7)
  // By then it's done.
  views = 200
  w.later(61)
  assert.deepEqual((await read()).slice(0, 5), [100, 100, 100, 100, 100])
  assert.equal(w.calls.length, 2)
})
test('a day that was read once keeps its numbers, and what it lacks is asked for again', async (t) => {
  let answer = () => Response.json({ data: [total('views', 40), total('likes', 3)] })
  const w = await world(t, () => answer())
  const read = async () => {
    w.calls.length = 0
    const { daily, problem } = (await w.get('ig/days?days=7')).body
    return [daily.views.at(-1), daily.likes.at(-1), problem]
  }
  assert.deepEqual(await read(), [40, 3, undefined])
  // Instagram also answers with nothing while it can't tell.
  for (answer of [() => Response.json({ data: [] }), refusal]) {
    w.later(61)
    assert.deepEqual(await read(), [40, 3, undefined])
    assert.ok(w.calls.length)
  }
  // A day that has been over for long, but came without its views.
  w.db.exec('DELETE FROM account_insights')
  answer = () => Response.json({ data: [total('likes', 3)] })
  await read()
  w.later(61)
  await read()
  assert.equal(w.calls.length, 2)
  answer = () => Response.json({ data: [total('views', 50), total('likes', 3)] })
  w.later(23 * 60)
  assert.deepEqual(await read(), [50, 3, undefined])
  assert.equal(w.calls.length, 7)
})
test('an empty answer doesn’t take away what was there', async (t) => {
  let empty = false
  const w = await world(t, (u) =>
    empty && u.pathname.endsWith('/insights')
      ? Response.json({ data: [] })
      : u.pathname.endsWith('/media')
        ? Response.json({ data: [media('1', '2026-12-24T10:00:00+0000')] })
        : /\/1\/insights/.test(u.pathname)
          ? lifetime({ views: 500 })
          : instagram(u),
  )
  const good = {}
  const paths = ['ig?days=7', 'ig?days=90', 'ig/posts?days=7']
  for (const path of paths) good[path] = (await w.get(path)).body
  empty = true
  w.later(16)
  for (const path of paths) {
    const { problem, ...body } = (await w.get(path)).body
    assert.ok(problem, path)
    assert.deepEqual(plain(body), plain(good[path]), path)
  }
  // Without any before, it's an account without numbers, and nothing is wrong.
  w.db.exec('DELETE FROM account_insights')
  for (const path of paths) {
    const { problem, missing } = (await w.get(path)).body
    assert.deepEqual([problem, missing], [undefined, undefined], path)
  }
  // The last 24 hours can be over without anything in them.
  empty = false
  await w.get('ig?days=1')
  empty = true
  w.later(6)
  const { totals, problem } = (await w.get('ig?days=1')).body
  assert.deepEqual([totals.views.now, problem], [null, undefined])
  // But what a post has doesn't go away.
  empty = false
  await w.get('ig/posts?days=1')
  empty = true
  w.later(6)
  const last = (await w.get('ig/posts?days=1')).body
  assert.deepEqual([last.posts[0].stats.views, !!last.problem], [500, true])
})
test('stories say who saw them, or that too few did', async (t) => {
  const list = [
    media('1', '2026-12-24T10:00:00+0000', { media_product_type: 'STORY', permalink: 'https://www.instagram.com/s/1' }),
    media('2', '2026-12-24T19:00:00+0000', { media_product_type: 'STORY' }),
  ]
  const w = await world(t, (u) => {
    if (u.pathname.endsWith('/stories')) return Response.json({ data: list })
    if (u.pathname.includes('/2/'))
      return Response.json(
        { error: { code: 10, message: '(#10) Not enough viewers for the media to show insights' } },
        { status: 400 },
      )
    if (u.searchParams.get('metric') === 'navigation')
      return Response.json({ data: [split('navigation', { TAP_FORWARD: 30, TAP_EXIT: 4 })] })
    return lifetime({ views: 60, replies: 0 })
  })
  const { status, body } = await w.get('ig/stories')
  assert.equal(status, 200)
  const [few, seen] = body.posts
  assert.deepEqual(
    [seen.kind, seen.link, seen.stats.views, seen.stats.replies, seen.stats.forward, seen.stats.exits, seen.stats.back],
    ['story', 'https://www.instagram.com/s/1', 60, 0, 30, 4, 0],
  )
  assert.deepEqual([few.stats.views, few.stats.forward], [undefined, null])
})
test('a story that few people saw has no problem, whatever came before', async (t) => {
  let answer = refusal
  const w = await world(t, (u) =>
    u.pathname.endsWith('/stories')
      ? Response.json({ data: [media('1', '2026-12-24T10:00:00+0000')] })
      : answer(),
  )
  await w.get('ig/stories')
  answer = () =>
    Response.json({ error: { code: 10, message: 'Not enough viewers for the media to show insights' } }, { status: 400 })
  w.later(5)
  const { posts, problem } = (await w.get('ig/stories')).body
  assert.deepEqual([posts[0].stats.views, problem], [undefined, undefined])
})
test('a story without numbers for another reason isn’t one that few people saw', async (t) => {
  const answers = [
    refusal,
    () => Response.json({ error: { code: 1 } }, { status: 500 }),
    () => new Response('', { status: 500 }),
  ]
  let answer
  const w = await world(t, (u) =>
    u.pathname.endsWith('/stories')
      ? Response.json({ data: [media('1', '2026-12-24T10:00:00+0000')] })
      : answer(),
  )
  for (answer of answers) {
    w.db.exec('DELETE FROM account_insights')
    assert.equal((await w.get('ig/stories')).body.posts[0].stats.views, null)
  }
})
test('how people left a story is never made up', async (t) => {
  let navigation
  const w = await world(t, (u) => {
    if (u.pathname.endsWith('/stories')) return Response.json({ data: [media('1', '2026-12-24T10:00:00+0000')] })
    return u.searchParams.get('metric') === 'navigation'
      ? Response.json({ data: [navigation] })
      : lifetime({ views: 60 })
  })
  const read = async (answer) => {
    navigation = answer
    w.db.exec('DELETE FROM account_insights')
    const { forward, back, exits, next } = (await w.get('ig/stories')).body.posts[0].stats
    return [forward, back, exits, next]
  }
  // As in Meta's table, and as in its sample answer.
  assert.deepEqual(await read(split('navigation', { TAP_FORWARD: 3, TAP_EXIT: 1 })), [3, 0, 1, 0])
  assert.deepEqual(await read(split('navigation', { tap_forward: 3, swipe_forward: 2 })), [3, 0, 0, 2])
  const unknown = [null, null, null, null]
  assert.deepEqual(await read(split('navigation', { SOMETHING_NEW: 3 })), unknown)
  assert.deepEqual(await read(total('navigation', 8)), unknown)
  assert.deepEqual(await read({ name: 'navigation' }), unknown)
  assert.deepEqual(await read(total('navigation', 0)), [0, 0, 0, 0])
})
test('stories keep their last numbers after they end', async (t) => {
  let views = 10
  let up = [media('1', '2026-12-24T10:00:00+0000'), media('2', '2026-12-24T18:00:00+0000')]
  let broken = /nothing/
  let empty = false
  const w = await world(t, (u) => {
    if (u.pathname.endsWith('/stories')) return Response.json({ data: up })
    if (broken.test(u.pathname)) return new Response('', { status: 500 })
    if (empty) return Response.json({ data: [] })
    if (u.pathname.endsWith('/media')) return Response.json({ data: [] })
    return u.searchParams.get('metric') === 'navigation' ? Response.json({ data: [] }) : lifetime({ views })
  })
  const read = async (path = 'ig/stories') => {
    const { posts, earlier, problem } = (await w.get(path)).body
    return [posts, earlier].map((list) => list.map((p) => [p.id, p.stats.views])).concat(!!problem)
  }
  assert.deepEqual(await read(), [[['2', 10], ['1', 10]], [], false])
  // One that can't be read has what is known of it, and never "too few people".
  views = 20
  broken = /\/1\//
  w.later(5)
  assert.deepEqual(await read(), [[['2', 20], ['1', 10]], [], true])
  up = [up[0], media('3', '2026-12-24T19:00:00+0000')]
  w.db.exec("DELETE FROM account_insights WHERE kind='v2:stories'")
  assert.deepEqual(await read(), [[['3', 20], ['1', 10]], [], true])
  broken = /nothing/
  // Nor does an empty answer take away what is known.
  empty = true
  w.db.exec("DELETE FROM account_insights WHERE kind='v2:stories'")
  assert.deepEqual(await read(), [[['3', 20], ['1', 10]], [], true])
  empty = false
  // The cron looks too, as long as somebody was in Analytics lately.
  const asked = async () => {
    w.calls.length = 0
    await gather(w.env)
    return w.calls.length
  }
  assert.equal(await asked(), 0)
  await w.get('ig/latest')
  views = 30
  // The list, and two for each story.
  assert.equal(await asked(), 5)
  assert.equal(await asked(), 0)
  await gather({ ...w.env, MODE: 'demo' })
  // Two days later, all of them are over.
  up = []
  w.later(2 * 24 * 60)
  assert.deepEqual(await read(), [[], [['3', 30], ['2', 20], ['1', 30]], false])
  // A few at a time, however many there are: those that end next, until all of
  // them were read once.
  up = Array.from({ length: 12 }, (_, i) => media(String(100 + i), new Date(Date.now() - i * 60000).toISOString()))
  const looked = async () => {
    const n = await asked()
    return [n, new Set(w.calls.map((u) => u.pathname.match(/(\d+)\/insights/)?.[1]).filter(Boolean))]
  }
  assert.deepEqual(await looked(), [11, new Set(['111', '110', '109', '108', '107'])])
  assert.deepEqual(await looked(), [11, new Set(['106', '105', '104', '103', '102'])])
  assert.deepEqual(await looked(), [11, new Set(['101', '100', '111', '110', '109'])])
  assert.equal(await asked(), 0)
  up = Array.from({ length: 40 }, (_, i) => media(String(100 + i), new Date(Date.now() - i * 60000).toISOString()))
  w.later(5)
  w.calls.length = 0
  const many = (await w.get('ig/stories')).body
  assert.deepEqual([many.posts.length, many.all, many.posts[0].id], [15, 40, '100'])
  assert.ok(w.calls.length <= 47, w.calls.length + ' calls')
  // A limit makes the account rest, for the cron as well.
  await w.get('ig/latest')
  w.later(181)
  globalThis.fetch.mock.mockImplementation(async () => {
    w.calls.push(0)
    return Response.json({ error: { code: 4 } }, { status: 400 })
  })
  assert.equal(await asked(), 1)
  assert.equal((await w.get('ig/audience')).body.code, 'busy')
  published(w, 'ig', '1', Date.now() - 3600000)
  await track(w.env)
  assert.equal(w.calls.length, 1)
  w.later(8 * 24 * 60)
  assert.equal(await asked(), 0)
  await retain(w.env)
  assert.equal(w.db.prepare('SELECT count(*) n FROM account_insights').get().n, 0)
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
    // How post b does is what breaks. Post a is always there.
    if (/\/a\/insights/.test(u.pathname)) return lifetime({ views: 80 })
    return instagram(u)
  })
  const older = () => w.db.prepare('UPDATE account_insights SET at=at-60000*20').run()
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
    for (const part of [/profile_views/, /follower_count/, /time_series.*metric=reach|metric=reach.*time_series/]) {
      broken = part
      older()
      const { status, body } = await w.get('ig')
      assert.equal(status, 200)
      assert.ok(body.problem, name + ' in ' + part)
      assert.deepEqual([body.totals, body.daily], [good.totals, good.daily], name + ' in ' + part)
    }
    // The page is about these, so all of it is from the last time.
    broken = /metric=views%2Creach/
    older()
    const { body } = await w.get('ig')
    assert.deepEqual([body.totals, body.old, body.code], [good.totals, true, 'unavailable'], name)
    w.db.exec("DELETE FROM account_insights WHERE kind LIKE '%posts%'")
    broken = /\/[ab]\/insights/
    const { posts, problem } = (await w.get('ig/posts')).body
    assert.deepEqual([posts.length, posts[0].stats.views, !!problem], [2, null, true], name)
    broken = /nothing/
    older()
    await w.get('ig')
  }
  w.db.exec('DELETE FROM account_insights')
  // One that fails doesn't cost the others, and the page says so.
  broken = /\/b\/insights/
  const read = async () => {
    const { body } = await w.get('ig/posts')
    return [body.posts?.map((p) => p.stats.views), !!body.problem]
  }
  // It's asked once more, except after a timeout, which already took long.
  for (const [name, times] of [['an error', 2], ['no connection', 2], ['a timeout', 1]]) {
    how = outages[name]
    w.calls.length = 0
    w.later(1.1)
    assert.deepEqual(await read(), [[80, null], true], name)
    assert.equal(w.calls.filter((u) => broken.test(u.href)).length, times, name)
  }
  // It's worth another try soon, and one that works isn't asked again.
  const works = (views) => () => Response.json({ data: [{ name: 'views', values: [{ value: views }] }] })
  how = works(3)
  assert.deepEqual(await read(), [[80, null], true])
  w.later(1.1)
  assert.deepEqual(await read(), [[80, 3], false])
  how = works(4)
  w.later(1.1)
  assert.deepEqual(await read(), [[80, 3], false])
  // What is known from the last time stands in for what is missing. One post is
  // enough to run into a limit, which asking again makes worse.
  w.later(20)
  w.calls.length = 0
  how = () => Response.json({ error: { code: 4 } }, { status: 400 })
  assert.deepEqual(await read(), [[80, 3], true])
  assert.equal(w.calls.filter((u) => broken.test(u.href)).length, 1)
  // It gets none for a while, however often somebody asks.
  const n = w.calls.length
  w.later(2)
  assert.deepEqual(await read(), [[80, 3], true])
  assert.equal((await w.get('ig/posts?days=7')).body.code, 'busy')
  assert.equal(w.calls.length, n)
  w.later(16)
  // This is about the account, not about one post.
  how = () => Response.json({ error: { code: 190 } }, { status: 400 })
  const lost = (await w.get('ig/posts')).body
  assert.match(lost.problem, /Reconnect/)
  assert.deepEqual([lost.old, lost.code], [true, 'reconnect'])
  assert.equal((await w.get('ig/posts?days=7')).body.code, 'reconnect')
  let once = 0
  how = () => (once++ ? works(5)() : outages['an error']())
  assert.deepEqual(await read(), [[80, 5], false])
})
test('after a few posts that fail, the others aren’t tried', async (t) => {
  const data = Array.from({ length: 30 }, (_, i) => media(String(i + 1), '2026-12-20T10:00:00+0000'))
  const w = await world(t, (u) =>
    u.pathname.endsWith('/media')
      ? Response.json({ data })
      : /\/1\/insights/.test(u.pathname)
        ? lifetime({ views: 3 })
        : new Response('', { status: 500 }),
  )
  const { posts, problem } = (await w.get('ig/posts')).body
  assert.deepEqual([posts.length, posts[0].stats.views, posts[1].stats.views], [30, 3, null])
  assert.match(problem, /couldn’t be read/)
  assert.ok(w.calls.length <= 20, w.calls.length + ' calls')
})
test('Instagram’s pages are followed until there are enough posts', async (t) => {
  const start = Date.parse('2026-12-24T19:00:00Z')
  const all = Array.from({ length: 60 }, (_, i) =>
    media(String(i + 1), new Date(start - i * 3600000).toISOString().replace('.000Z', '+0000')),
  )
  let stuck = false
  let size = 12
  const w = await world(t, (u) => {
    const q = u.searchParams
    if (!u.pathname.endsWith('/media')) return lifetime({ views: 1 })
    assert.equal(q.get('access_token'), null)
    const until = Number(q.get('until') ?? Infinity) * 1000
    const list = all.filter((m) => Date.parse(m.timestamp) <= until)
    const from = Number(q.get('after') ?? 0)
    const more = stuck || from + size < list.length
    return Response.json({
      // Fewer than were asked for, though there are more.
      data: stuck ? list.slice(0, 1) : list.slice(from, from + size),
      paging: {
        cursors: { after: String(from + size) },
        ...(more && { next: 'https://graph.example.org/next?access_token=secret' }),
      },
    })
  })
  const lists = () => w.calls.filter((u) => u.pathname.endsWith('/media')).length
  const first = (await w.get('ig/posts')).body
  assert.deepEqual([first.posts.length, first.more, lists()], [30, true, 3])
  w.calls.length = 0
  const second = (await w.get('ig/posts?older=' + first.older)).body
  assert.deepEqual([second.posts.at(-1).id, lists()], ['59', 3])
  // Three pages weren't enough to see all of it.
  size = 5
  w.later(16)
  const few = (await w.get('ig/posts')).body
  assert.deepEqual([few.posts.length, few.more, few.older], [15, true, few.posts[14].at])
  // Those from before are asked for less often than what is new.
  w.calls.length = 0
  await w.get('ig/posts?older=' + first.older)
  assert.equal(lists(), 0)
  // One that doesn't move on has to end.
  stuck = true
  const end = (await w.get('ig/posts?older=' + Date.parse(all[40].timestamp))).body
  assert.deepEqual([end.posts.length, end.more, end.older], [3, false, undefined])
})
test('a post that is gone says so', async (t) => {
  let there = true
  const gone = () =>
    Response.json(
      { error: { code: 100, error_subcode: 33, message: "Object with ID '17912345678901234' does not exist; id==17abc video dQw4w9WgXcQ" } },
      { status: 400 },
    )
  const w = await world(t, (u) =>
    u.pathname.endsWith('/insights')
      ? lifetime({ views: 5 })
      : there
        ? Response.json(media('1', '2026-12-20T10:00:00+0000'))
        : gone(),
  )
  await w.get('ig/posts/1')
  there = false
  const { status, body } = await w.get('ig/posts/1?days=7')
  assert.deepEqual([status, body.code], [404, 'gone'])
  assert.match(body.error, /isn’t on Instagram anymore/)
  // What was known about it still is.
  w.later(6)
  const old = (await w.get('ig/posts/1')).body
  assert.deepEqual([old.now.views, old.problem], [5, body.error])
  // The log tells what happened, but not to which post.
  const log = w.logged.join()
  assert.match(log, /does not exist/)
  assert.doesNotMatch(log, /17912345678901234|17abc|dQw4w9WgXcQ/)
})
// The same list, whatever was failing.
const plain = ({ at, problem, missing, known, old, code, ...body }) =>
  // A number that isn't there can be left out as well.
  JSON.parse(JSON.stringify(body, (_, x) => (x && !Array.isArray(x) && typeof x === 'object'
    ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null))
    : // The page puts posts in order itself.
      x?.[0]?.id ? x.toSorted((a, b) => a.id.localeCompare(b.id)) : x)))
const isBlank = (x) => x === null || x === undefined || (Array.isArray(x) && x.every((v) => v === null))
// Everything is as it was, or isn't there.
function holds(now, good, where) {
  if (isBlank(now)) return
  if (now[0]?.id) {
    for (const p of now) holds(p, good.find((x) => x.id === p.id), where + ' ' + p.id)
    return
  }
  // Days have their place, and any of them can be missing.
  if (Array.isArray(now) && now.length === good.length) good = good.map((x, i) => (now[i] === null ? null : x))
  if (typeof now !== 'object' || Array.isArray(now)) return assert.deepEqual(now, good, where)
  for (const name of Object.keys(now)) holds(now[name], good?.[name], where + ' ' + name)
}
const pages = {
  // The numbers of the period itself, but not those of the one before.
  'ig?days=7': new RegExp('metric=views%2Creach.*since=' + midnight('2026-12-17') / 1000),
  'ig?days=90': /metric=views%2Creach/,
  'ig?days=1': /metric=views%2Creach/,
  'ig/latest': /\/media\?/,
  'ig/posts': /\/media\?/,
  'ig/posts?days=1': /\/media\?/,
  'ig/posts/1': /\/1\?fields/,
  'ig/posts/1?days=1': /\/1\?fields/,
  'ig/audience': /nothing/,
  'ig/stories': /\/stories/,
  'ig/days?days=7': /nothing/,
  yt: /startDate=2026-11-22&endDate=2026-12-21&metrics=views%2C/,
  'yt/posts': /\/videos\?/,
  'yt/posts/v1': /\/videos\?/,
  'yt/latest': /./,
}
const outOfOrder = {
  'is out of order': () => new Response('', { status: 500 }),
  // Which Instagram also says when it doesn't have a number.
  'has an unknown error': () =>
    Response.json({ error: { code: 1, message: 'An unknown error has occurred.' } }, { status: 500 }),
}
for (const [how, broken] of Object.entries(outOfOrder))
test('whichever call fails, the rest of the page is there: ' + how, async (t) => {
  const clear = how === 'is out of order'
  let failing = ''
  let calls = []
  const data = [media('1', '2026-12-24T19:30:00+0000', { like_count: 3, comments_count: 1 })]
  const answers = (u) => {
    const q = u.searchParams
    if (/\/(media|stories)$/.test(u.pathname)) return Response.json({ data })
    if (q.get('metric') === 'navigation') return Response.json({ data: [split('navigation', { TAP_BACK: 3 })] })
    if (u.pathname.endsWith('/1/insights')) return lifetime({ views: 5, reach: 4, total_views: 9, facebook_views: 2 })
    if (u.pathname.endsWith('/1')) return Response.json(data[0])
    if (q.get('metric') === 'online_followers') return Response.json({ data: [{ values: [{ value: { 1: 5 } }] }] })
    // As counts or as percentages, these say the same.
    if (/demographics/.test(u.search)) return Response.json({ data: [split('x', { F: 75, M: 25 })] })
    if (u.host.startsWith('graph')) return instagram(u)
    return channel([video('v1', '2026-12-24T10:00:00Z', { snippet: { channelId: 'Xyt' } }), old])(u)
  }
  const reply = (u) => {
    calls.push(u.href)
    return u.href === failing ? broken() : answers(u)
  }
  const w = await world(t, reply)
  w.others = reply
  w.db.exec("UPDATE connected_accounts SET extras='revenue' WHERE id='yt'")
  const read = async (path) => {
    calls = []
    w.db.exec('DELETE FROM youtube_quota')
    const { status, body } = await w.get(path)
    return { status, body, plain: plain(body) }
  }
  for (const [path, essential] of Object.entries(pages)) {
    // Only Instagram has that one.
    if (!clear && path.startsWith('yt')) continue
    const forget = () => w.db.exec('DELETE FROM account_insights')
    forget()
    failing = ''
    const good = await read(path)
    assert.equal(good.status, 200, path)
    assert.equal(good.body.problem, undefined, path)
    const all = [...new Set(calls)]
    let needed = 0
    for (failing of all) {
      const where = path + ' without ' + failing
      forget()
      const first = await read(path)
      const lacking = JSON.stringify(first.plain) !== JSON.stringify(good.plain)
      // Without a reason, that can be from before Instagram had anything.
      const early = !clear && path === 'ig?days=90' && essential.test(failing) && !failing.includes('since=' + midnight('2026-11-24') / 1000)
      if (early) {
        assert.deepEqual([first.status, first.body.without.length, first.body.missing], [200, 1, ['totals']], where)
      } else if (essential.test(failing)) {
        needed++
        assert.equal(first.body.code, clear ? 'unavailable' : 'unknown', where)
      } else {
        assert.equal(first.status, 200, where)
        // Facebook never says why it has none.
        if (clear) assert.equal(!first.body.problem, /facebook_views/.test(failing), where)
        holds(first.plain, good.plain, where)
      }
      // With numbers from the last time, nothing is missing.
      const again = failing
      failing = ''
      forget()
      await read(path)
      failing = again
      w.db.prepare('UPDATE account_insights SET at=at-?').run(7 * 3600000)
      const next = await read(path)
      assert.equal(next.status, 200, where)
      // Some of it is kept for longer, and wasn't asked for again.
      if (/facebook_views/.test(failing) || !calls.includes(failing)) continue
      // Where asking in another way gave as much, nothing is wrong.
      if (clear || lacking) assert.ok(next.body.problem, where)
      // Those of the last 24 hours would be from another 24 hours.
      const { day: _, ...before } = good.plain
      const { day: now, ...rest } = next.plain
      // What a post has isn't about the last 24 hours.
      if (before.rolling && !/posts/.test(path)) holds(rest, before, where)
      else assert.deepEqual(rest, before, where)
      if (now) holds(now, good.plain.day, where)
    }
    assert.ok(needed < all.length || path === 'yt/latest', path)
  }
})
test('numbers from the last time stand in for a day at most', async (t) => {
  let down = false
  const w = await world(t, (u) =>
    down && u.pathname.endsWith('/Xig')
      ? new Response('', { status: 500 })
      : u.pathname.endsWith('/media')
        ? Response.json({ data: [] })
        : instagram(u),
  )
  const read = async () => {
    const { followers, problem } = (await w.get('ig/latest')).body
    return [followers, !!problem]
  }
  assert.deepEqual(await read(), [1200, false])
  down = true
  for (const [hours, expected] of [[10, 1200], [10, 1200], [10, null], [1, null]]) {
    w.later(hours * 60)
    assert.deepEqual(await read(), [expected, true], hours + ' more')
  }
  down = false
  w.later(3)
  assert.deepEqual(await read(), [1200, false])
})
test('what Instagram calls an unknown error can be a number it doesn’t have', async (t) => {
  let refused = /nothing/
  const unknown = () =>
    Response.json({ error: { code: 1, message: 'An unknown error has occurred.' } }, { status: 500 })
  const w = await world(t, (u) =>
    refused.test(u.href)
      ? unknown()
      : u.pathname.endsWith('/media')
        ? Response.json({ data: [media('1', '2026-12-24T19:30:00+0000')] })
        : /\/1\/insights/.test(u.pathname)
          ? lifetime({ views: 5 })
          : /demographics/.test(u.search)
            ? Response.json({ data: [split('x', { F: 3 })] })
            : /online/.test(u.search)
              ? Response.json({ data: [{ values: [{ value: { 1: 5 } }] }] })
              : instagram(u),
  )
  const read = async (path) => {
    w.db.exec('DELETE FROM account_insights')
    return (await w.get(path)).body
  }
  // It has another way to ask for these, and does without the others.
  refused = /viewers|metric=views&.*follow_type|follower_count|metric=total_interactions/
  const { totals, daily, interacted, subscribed, problem } = await read('ig?days=90')
  assert.deepEqual([totals.visits.now, totals.viewers, problem], [15, undefined, undefined])
  assert.deepEqual([daily.followers, interacted, subscribed], [undefined, [], []])
  refused = /reposts/
  const { posts, ...rest } = await read('ig/posts')
  assert.deepEqual([posts[0].stats.views, rest.problem], [5, undefined])
  // Without any numbers, it may as well be out of order.
  refused = /\/1\/insights/
  const none = await read('ig/posts')
  assert.deepEqual([none.posts[0].stats.views, !!none.problem], [null, true])
  refused = /metric=views%2Creach/
  assert.equal((await read('ig')).code, 'unknown')
  // Of what it doesn't send, some may only be missing for now. That's said where
  // it would be, and looked at again long before the rest.
  refused = /demographics/
  const audience = await read('ig/audience')
  assert.deepEqual([audience.problem, audience.missing.includes('crowds')], [undefined, true])
  refused = /nothing/
  w.later(16)
  const back = (await w.get('ig/audience')).body
  assert.ok(back.crowds.followers.genders.length)
  assert.equal(back.missing, undefined)
})
test('unclear errors leave enough calls for the rest', async (t) => {
  const w = await world(t, (u) =>
    /metric=views%2C|fields=/.test(u.search)
      ? instagram(u)
      : Response.json({ error: { code: 1 } }, { status: 500 }),
  )
  const { totals, problem } = (await w.get('ig?days=90')).body
  assert.deepEqual([totals.views.now > 0, problem], [true, undefined])
  assert.ok(w.calls.length <= 47, w.calls.length + ' calls')
})
test('a platform that never answers doesn’t keep anybody waiting', async (t) => {
  let open = 0
  let most = 0
  const w = await world(t, async (u) => {
    if (/metric=views%2Creach/.test(u.search)) return instagram(u)
    most = Math.max(most, ++open)
    await new Promise((done) => setImmediate(done))
    open--
    throw new DOMException('slow', 'TimeoutError')
  })
  const { totals, problem } = (await w.get('ig?days=90')).body
  assert.ok(totals.views.now > 0)
  assert.ok(problem)
  // Those that were on their way, and none after them.
  assert.ok(most <= 6 && w.calls.length <= 14, `${most} at once, ${w.calls.length} calls`)
})
test('Instagram’s two ways to count interactions are for all days it’s asked about', async (t) => {
  const w = await world(t, (u) =>
    u.searchParams.get('metric')?.startsWith('views,')
      ? Response.json({ data: [total('views', 4), total('total_interactions', 9)] })
      : instagram(u),
  )
  assert.deepEqual((await w.get('ig?days=7')).body.totals.interactions, { now: 9, before: 9 })
})
test('a post of somebody else that this account is part of', async (t) => {
  let counts = true
  let listed = [
    media('8', '2026-12-24T19:45:00+0000', {
      username: 'trail.notes',
      like_count: 6,
      total_views_count: 900,
      saved_count: 4,
      shares_count: 2,
    }),
    media('9', '2026-10-01T10:00:00+0000', { username: 'trail.notes' }),
  ]
  let asked = 0
  const w = await world(t, (u) => {
    if (u.pathname.endsWith('/media')) return Response.json({ data: [media('1', '2026-12-24T19:30:00+0000')] })
    if (/\/[89](\/|$)/.test(u.pathname)) assert.fail('Instagram refuses these')
    return /\/1\/insights/.test(u.pathname) ? lifetime({ views: 5 }) : instagram(u)
  })
  w.others = (u) => {
    asked++
    if (u.search.includes('saved_count')) return counts ? Response.json({ data: listed }) : refusal()
    return Response.json({
      data: listed.map(({ total_views_count, saved_count, shares_count, ...m }) => m),
    })
  }
  const { posts } = (await w.get('ig/latest')).body
  assert.deepEqual(posts.map((p) => [p.id, p.by]), [['8', 'trail.notes'], ['1', undefined], ['9', 'trail.notes']])
  const { views, likes, saves, reach } = posts[0].stats
  assert.deepEqual([views, likes, saves, reach], [900, 6, 4, null])
  // Only those of the period are in the list.
  assert.deepEqual((await w.get('ig/posts?days=7')).body.posts.map((p) => p.id), ['8', '1'])
  assert.equal(asked, 1)
  const { body } = await w.get('ig/posts/8')
  assert.deepEqual([body.post.by, body.now.views, body.readings.length], ['trail.notes', 900, 1])
  // An outage of this doesn't cost the rest, and isn't hidden.
  const others = w.others
  w.others = () => new Response('', { status: 500 })
  w.later(3)
  const out = (await w.get('ig/latest')).body
  assert.deepEqual([out.posts.length, !!out.problem], [3, true])
  // Old counts would look as if nobody had seen it since.
  w.later(60)
  const stale = (await w.get('ig/posts/8')).body
  assert.deepEqual([stale.now.views, !!stale.problem, stale.readings.length], [900, true, 1])
  // An unclear error doesn't take the counts away either.
  w.others = (u) =>
    u.search.includes('saved_count') ? Response.json({ error: { code: 1 } }, { status: 500 }) : others(u)
  w.later(3)
  const odd = (await w.get('ig/latest')).body
  assert.deepEqual([odd.posts[0].stats.views, !!odd.problem], [900, true])
  w.others = others
  // Where the counts are refused, the post is still there.
  counts = false
  w.later(3)
  assert.deepEqual((await w.get('ig/latest')).body.posts[0].stats, { ...posts[0].stats, views: null, saves: null, shares: null, reposts: null })
  counts = true
  // They come in pages, as far back as any period goes.
  const all = listed
  const pages = [0, 20, 100, 0].map((ago, n) => [
    media(String(80 + n), new Date(Date.now() - ago * day).toISOString(), { username: 'trail.notes' }),
  ])
  w.others = (u) => {
    asked++
    const n = Number(u.searchParams.get('after') ?? 0)
    return Response.json({ data: pages[n], paging: { next: 'https://x', cursors: { after: String(n + 1) } } })
  }
  asked = 0
  w.later(3)
  assert.deepEqual((await w.get('ig/latest')).body.posts.map((p) => p.id), ['80', '1', '81', '82'])
  assert.equal(asked, 3)
  w.others = others
  listed = all
  w.later(3)
  await w.get('ig/latest')
  // Where all of it is, or there's none, nobody notices, and it's asked less often.
  listed = []
  w.later(3)
  assert.deepEqual((await w.get('ig/latest')).body.posts.map((p) => p.id), ['1'])
  w.others = () => assert.fail('Asked too soon')
  w.later(3)
  await w.get('ig/latest')
  w.later(16)
  w.others = () => Response.json({ error: { code: 10 } }, { status: 403 })
  const alone = (await w.get('ig/latest')).body
  assert.deepEqual([alone.posts.length, alone.problem], [1, undefined])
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
// A video as the Data API has it, with counters as text.
const video = (id, publishedAt, rest = {}) => ({
  id,
  snippet: { title: id.toUpperCase(), publishedAt, channelId: 'Xyt', ...rest.snippet },
  contentDetails: { duration: rest.duration ?? 'PT40S' },
  status: { privacyStatus: 'public', uploadStatus: 'processed', ...rest.status },
  statistics: rest.statistics ?? { viewCount: '7', likeCount: '2', commentCount: '0' },
  player: rest.player ?? { embedWidth: '562', embedHeight: '1000' },
})
const old = video('a', '2026-01-02T03:04:05Z')
// The channel answers with these videos, all of them uploads.
const channel =
  (videos, items = { statistics: { subscriberCount: '4210', viewCount: '99' } }) =>
  (u) => {
    const ids = () => u.searchParams.get('id').split(',')
    if (u.pathname.endsWith('/channels'))
      return Response.json({
        items: [{ contentDetails: { relatedPlaylists: { uploads: 'UUyt' } }, ...items }],
      })
    if (u.pathname.endsWith('/playlistItems')) {
      assert.equal(u.searchParams.get('playlistId'), 'UUyt')
      return Response.json({
        items: videos.map((v) => ({
          contentDetails: {
            videoId: v.id,
            videoPublishedAt: v.status.privacyStatus === 'private' ? undefined : v.snippet.publishedAt,
          },
        })),
      })
    }
    if (u.pathname.endsWith('/videos')) {
      assert.ok(ids().length <= 50)
      return Response.json({ items: videos.filter((v) => ids().includes(v.id)) })
    }
    if (u.pathname.endsWith('/videos:batchGetStats'))
      return Response.json({
        items: videos.filter((v) => ids().includes(v.id)).map(({ id, statistics }) => ({ id, statistics })),
      })
    return numbers(u)
  }
function numbers(u) {
  const q = u.searchParams
  assert.equal(q.get('ids'), 'channel==MINE')
  const names = [...(q.get('dimensions')?.split(',') ?? []), ...q.get('metrics').split(',')]
  // Without these, YouTube refuses it.
  if (q.get('dimensions') === 'city')
    assert.deepEqual([q.get('sort'), q.get('maxResults') <= 250], ['-views', true])
  if (q.get('dimensions') === 'video,creatorContentType')
    return reports(['video', 'creatorContentType', 'views'], [
      ['a', 'SHORTS', 9],
      ['a', 'LIVE_STREAM', 2],
    ])
  const first = {
    // Not how the documentation spells them, which is how they arrive.
    creatorContentType: ['shorts', 'videoOnDemand', 'SOMETHING_NEW', 'UNSPECIFIED'],
    insightTrafficSourceDetail: ['night hike'],
    subscribedStatus: ['UNSUBSCRIBED', 'SUBSCRIBED'],
    sharingService: ['WHATS_APP'],
    deviceType: ['TV'],
    elapsedVideoTimeRatio: [0.01, 1],
    day: [q.get('startDate')],
    insightTrafficSourceType: ['SHORTS', 'YT_SEARCH'],
    country: ['IN'],
    city: ['Pune'],
    ageGroup: ['age65-', 'age18-24'],
    gender: ['female', 'user_specified'],
    video: ['a', 'deleted'],
  }[q.get('dimensions')] ?? [null]
  return reports(
    names,
    first.map((x) => (x === null ? [] : [x]).concat(q.get('metrics').split(',').map((_, i) => 10 + i))),
  )
}
const youtube = channel([old])
test('YouTube: its own numbers, as it reports them', async (t) => {
  const w = await world(t, youtube)
  const { body } = await w.get('yt?days=90')
  assert.equal(body.followers, 4210)
  assert.deepEqual(body.totals.views, { now: 10, before: 10 })
  assert.equal(body.totals.engaged.now, 11)
  assert.equal(body.totals.minutes.now, 12)
  assert.equal(body.totals.revenue, undefined)
  const totals = w.calls.map((u) => u.searchParams).filter((q) => q.get('metrics') && !q.get('dimensions'))
  assert.deepEqual(
    totals.map((q) => [q.get('startDate'), q.get('endDate')]),
    [
      ['2026-09-23', '2026-12-21'],
      ['2026-06-25', '2026-09-22'],
    ],
  )
  for (const list of Object.values(body.daily)) assert.equal(list.length, 90)
  assert.deepEqual([body.daily.views[0], body.daily.views[1], body.daily.minutes[0]], [10, null, 11])
  assert.deepEqual(body.ages.map((a) => a.key), ['18-24', '65+'])
  assert.deepEqual(body.genders.map((a) => a.key), ['female', 'other'])
  assert.equal(body.sources[0].key, 'SHORTS')
  // Two that PostDrop can't tell apart are one, since the page names each once.
  assert.deepEqual(body.formats.map((f) => f.key), ['short', 'video', 'other'])
  assert.deepEqual(body.formats[0].stats, { views: 10, engaged: 11, minutes: 12, watched: 13, percent: 14 })
  assert.deepEqual(body.searches, [{ key: 'night hike', value: 10 }])
  assert.deepEqual(body.cities, [{ key: 'Pune', value: 10 }])
  assert.deepEqual(body.subscribed.map((x) => x.key), ['UNSUBSCRIBED', 'SUBSCRIBED'])
  assert.deepEqual([body.devices[0].key, body.services[0].key, body.sites[0].key], ['TV', 'WHATS_APP', 'night hike'])
  const details = w.calls.filter((u) => /TrafficSourceDetail/.test(u.search)).map((u) => u.searchParams.get('filters'))
  assert.deepEqual(details.sort(), ['insightTrafficSourceType==EXT_URL', 'insightTrafficSourceType==YT_SEARCH'])
  assert.ok(w.calls.length <= 25, w.calls.length + ' calls')
  const { posts } = (await w.get('yt/posts?days=90')).body
  // A deleted video has views but nothing to show.
  assert.deepEqual(posts.map((p) => p.id), ['a'])
  assert.equal(posts[0].link, 'https://www.youtube.com/shorts/a')
  // It was live first, but most people saw it as a Short.
  assert.equal(posts[0].format, 'short')
  // Older than the period, so it has what the period has.
  assert.deepEqual([posts[0].stats.views, posts[0].live], [10, undefined])
  assert.equal('revenue' in posts[0].stats, false)
  assert.ok(!w.calls.some((u) => /[Rr]evenue/.test(u.search)))
})
test('a period ends with the last day YouTube has counted', async (t) => {
  let days = []
  const w = await world(t, (u) =>
    u.searchParams.get('dimensions') === 'day' ? reports(['day', 'views'], days) : youtube(u),
  )
  for (const [rows, last] of [
    [[], '2026-12-21'],
    [[['2026-12-22', 5]], '2026-12-22'],
    [[['2026-12-23', 5]], '2026-12-23'],
    // Not over yet, and not counted yet.
    [[['2026-12-24', 5]], '2026-12-23'],
    [[['2026-12-22', 5], ['2026-12-23', 0]], '2026-12-22'],
  ]) {
    days = rows
    w.db.exec('DELETE FROM account_insights')
    for (const path of ['yt', 'yt/posts', 'yt/posts/a']) assert.equal((await w.get(path)).body.to, last, path)
  }
})
test('a video from an hour ago is in the list, with what YouTube counts right now', async (t) => {
  const w = await world(
    t,
    channel([
      video('new', '2026-12-24T19:00:00Z', { statistics: { viewCount: '1500', commentCount: '3' } }),
      video('wide', '2026-12-23T19:00:00Z', { player: { embedWidth: '1000', embedHeight: '562' } }),
      video('long', '2026-12-23T18:00:00Z', { duration: 'PT3M1S' }),
      video('mine', '2026-12-23T17:00:00Z', { status: { privacyStatus: 'private' } }),
      video('planned', '2026-12-23T16:00:00Z', {
        status: { privacyStatus: 'private', publishAt: '2026-12-26T10:00:00Z' },
      }),
      video('broken', '2026-12-23T15:00:00Z', { status: { uploadStatus: 'rejected' } }),
      video('soon', '2026-12-23T14:00:00Z', { snippet: { liveBroadcastContent: 'upcoming' } }),
      video('onair', '2026-12-24T18:00:00Z', { snippet: { liveBroadcastContent: 'live' } }),
      // Reported days ago, and still growing.
      video('a', '2026-12-18T10:00:00Z', { statistics: { viewCount: '640' } }),
      video('ages', '2026-01-01T10:00:00Z'),
    ]),
  )
  const { posts, from, to } = (await w.get('yt/posts?days=7')).body
  assert.deepEqual([from, to], ['2026-12-15', '2026-12-21'])
  const of = (id) => posts.find((p) => p.id === id)
  assert.deepEqual(posts.map((p) => p.id), ['new', 'a', 'wide', 'long', 'mine', 'onair'])
  assert.deepEqual([of('new').stats.views, of('new').stats.comments, of('new').stats.minutes], [1500, 3, null])
  // A hidden count is no zero.
  assert.equal(of('new').stats.likes, null)
  assert.deepEqual([of('new').live, of('new').waiting, of('new').format], [true, true, undefined])
  assert.deepEqual([of('a').stats.views, of('a').stats.minutes, of('a').waiting, of('a').live], [640, 12, undefined, true])
  // What YouTube reports fills what its counters leave out.
  assert.equal(of('a').stats.likes, 15)
  const link = (id) => of(id).link.replace('https://www.youtube.com/', '')
  assert.deepEqual(['new', 'wide', 'long'].map(link), ['shorts/new', 'watch?v=wide', 'watch?v=long'])
  assert.deepEqual([of('mine').state, of('onair').state, of('new').state], ['private', 'live', undefined])
})
test('what was just posted here shows before YouTube lists it', async (t) => {
  const videos = [video('a', '2026-12-20T10:00:00Z')]
  const w = await world(t, (u) =>
    u.pathname.endsWith('/playlistItems')
      ? Response.json({ items: [{ contentDetails: { videoId: 'a', videoPublishedAt: '2026-12-20T10:00:00Z' } }] })
      : channel(videos)(u),
  )
  const ids = async (path) => (await w.get(path)).body.posts.map((p) => p.id)
  assert.deepEqual(await ids('yt/latest'), ['a'])
  videos.push(video('fresh', '2026-12-24T20:01:00Z'))
  published(w, 'yt', 'fresh', Date.now())
  // A minute is all it waits, though the rest is kept for longer.
  w.later(3)
  assert.deepEqual(await ids('yt/latest'), ['fresh', 'a'])
  assert.ok((await ids('yt/posts?days=7')).includes('fresh'))
})
test('videos that are planned never hide the ones that are out', async (t) => {
  const planned = (n) =>
    Array.from({ length: n }, (_, i) =>
      video('p' + i, '2026-12-24T19:30:00Z', {
        status: { privacyStatus: 'private', publishAt: '2026-12-30T10:00:00Z' },
      }),
    )
  let videos = [...planned(12), video('new', '2026-12-24T19:00:00Z')]
  const w = await world(t, (u) => {
    if (!u.pathname.endsWith('/playlistItems')) return channel(videos)(u)
    const from = Number(u.searchParams.get('pageToken') ?? 0)
    const size = Number(u.searchParams.get('maxResults'))
    return Response.json({
      items: videos.slice(from, from + size).map((v) => ({ contentDetails: { videoId: v.id } })),
      ...(from + size < videos.length && { nextPageToken: String(from + size) }),
    })
  })
  const read = async () => {
    w.db.exec('DELETE FROM account_insights; DELETE FROM youtube_quota')
    const ids = (await w.get('yt/latest')).body.posts.map((p) => p.id)
    return [ids, w.db.prepare('SELECT used FROM youtube_quota').get().used]
  }
  assert.deepEqual(await read(), [['new'], 3])
  videos = [...planned(60), video('new', '2026-12-24T19:00:00Z')]
  // One that was just posted here still comes first.
  published(w, 'yt', 'new', Date.now())
  assert.deepEqual(await read(), [['new'], 5])
  w.db.exec('DELETE FROM publish_jobs')
  assert.deepEqual(await read(), [['new'], 5])
  // Those that are out don't take a second look.
  videos = Array.from({ length: 80 }, (_, i) => video('v' + i, new Date(Date.now() - i * 3600000).toISOString()))
  assert.deepEqual(await read(), [['v0', 'v1', 'v2', 'v3', 'v4'], 3])
})
// One that PostDrop published on a connected account.
function published(w, account, remote, due) {
  const p = account === 'ig' ? 'instagram' : 'youtube'
  w.db.exec(`INSERT OR IGNORE INTO media_assets(id,owner,updated,name,size,upload,fingerprint,status) VALUES('m','u',1,'n',1,'','f','ready');
 INSERT OR IGNORE INTO posts(id,owner,updated,draft,original) VALUES('post-${remote}','u',1,'{}','m')`)
  w.db
    .prepare(
      `INSERT INTO publish_jobs(id,owner,updated,post,asset,provider,mode,external,label,metadata,status,remote,due)
 VALUES(?,'u',?,?,'m',?,'live',?,'L','{}','published',?,?)`,
    )
    .run('job-' + remote, due, 'post-' + remote, p, 'X' + account, remote, due)
}
test('the newest videos cost nothing to look at again', async (t) => {
  const videos = [video('a', '2026-12-24T10:00:00Z')]
  let counters = true
  const w = await world(t, (u) =>
    u.pathname.endsWith('batchGetStats') && !counters ? refusal() : channel(videos)(u),
  )
  const used = () => w.db.prepare('SELECT coalesce(sum(used),0) n FROM youtube_quota').get().n
  const first = (await w.get('yt/latest')).body
  assert.deepEqual([first.followers, first.views, first.posts[0].stats.views, first.ids], [4210, 99, 7, undefined])
  assert.equal(used(), 3)
  const look = async (count, rest = '') => {
    videos[0].statistics = { viewCount: String(count) }
    w.later(3)
    return (await w.get('yt/latest' + rest)).body.posts[0].stats
  }
  // A count that is left out stays as it was.
  assert.deepEqual(await look(20), { views: 20, likes: 2, comments: 0 })
  assert.equal(used(), 3)
  counters = false
  assert.equal((await look(30)).views, 30)
  assert.equal(used(), 4)
  counters = true
  // After ten minutes, or when somebody asks, it looks for new videos too.
  videos.push(video('b', '2026-12-24T20:05:00Z'))
  await look(40)
  assert.equal((await w.get('yt/latest')).body.posts.length, 1)
  await look(41, '?fresh=1')
  assert.equal((await w.get('yt/latest')).body.posts.length, 2)
  assert.equal(used(), 7)
})
test('a live video says how many are watching, and is looked at more often', async (t) => {
  const onair = video('onair', '2026-12-24T19:00:00Z', {
    snippet: { liveBroadcastContent: 'live', channelId: 'Xyt' },
  })
  onair.liveStreamingDetails = { concurrentViewers: '321' }
  const w = await world(t, channel([onair]))
  const read = async () => {
    const [p] = (await w.get('yt/latest')).body.posts
    return [p.state, p.stats.watching, p.stats.views]
  }
  assert.deepEqual(await read(), ['live', 321, 7])
  onair.liveStreamingDetails.concurrentViewers = '400'
  w.later(2.1)
  assert.deepEqual(await read(), ['live', 400, 7])
  assert.equal((await w.get('yt/posts/onair')).body.now.watching, 400)
  onair.snippet.liveBroadcastContent = 'none'
  w.later(2.1)
  assert.deepEqual(await read(), [undefined, undefined, 7])
})
test('what is new still shows when PostDrop’s share of YouTube’s allowance is used up', async (t) => {
  const videos = [video('a', '2026-12-24T10:00:00Z')]
  let limited = false
  let listless = false
  const w = await world(t, (u) =>
    listless && u.pathname.endsWith('/playlistItems')
      ? new Response('', { status: 500 })
      : limited && u.pathname.endsWith('batchGetStats')
      ? Response.json({ error: { code: 403, errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 })
      : channel(videos)(u),
  )
  await w.get('yt/latest')
  w.db.exec('UPDATE youtube_quota SET used=1500')
  videos[0].statistics = { viewCount: '50' }
  w.later(11)
  const { body } = await w.get('yt/latest')
  assert.equal(body.posts[0].stats.views, 50)
  assert.match(body.problem, /new videos until midnight Pacific/)
  // The counters’ own allowance says nothing about the reports.
  limited = true
  w.db.exec('UPDATE youtube_quota SET used=0')
  w.later(3)
  await w.get('yt/latest')
  w.later(3)
  const later = (await w.get('yt/latest')).body
  assert.equal(later.posts[0].stats.views, 50)
  assert.match(later.problem, /few minutes ago.*limit for today .* midnight Pacific/)
  // Counts from before don't make it look as if nobody watched since.
  const rows = () => w.db.prepare('SELECT count(*) n FROM post_readings').get().n
  const seen = rows()
  w.db.exec('UPDATE youtube_quota SET used=1500')
  w.later(40)
  assert.ok((await w.get('yt/latest')).body.problem)
  assert.equal(rows(), seen)
  w.db.exec('UPDATE youtube_quota SET used=0')
  assert.equal((await w.get('yt')).body.totals.views.now, 10)
  // Its list being out of order isn't a reason to hide the counts.
  listless = true
  videos[0].statistics = { viewCount: '60' }
  limited = false
  w.later(30)
  const { posts, problem } = (await w.get('yt/latest')).body
  assert.deepEqual([posts[0].stats.views, /New videos may be missing/.test(problem)], [60, true])
  listless = false
  // Without anything to fall back on, it says why.
  w.db.exec('DELETE FROM account_insights')
  w.db.exec('UPDATE youtube_quota SET used=1500')
  assert.equal((await w.get('yt/latest')).body.code, 'busy')
})
test('without YouTube’s list of the most watched, the newest videos are still there', async (t) => {
  let error = { code: 400, errors: [{ reason: 'badRequest' }] }
  const w = await world(t, (u) =>
    u.searchParams.get('dimensions') === 'video'
      ? Response.json({ error }, { status: error.code })
      : channel([video('new', '2026-12-24T19:00:00Z'), old])(u),
  )
  const { posts, problem } = (await w.get('yt/posts')).body
  assert.deepEqual(posts.map((p) => [p.id, p.stats.views, p.stats.minutes]), [['new', 7, null]])
  assert.match(problem, /reports couldn’t be read/)
  error = { code: 403, errors: [{ reason: 'insufficientPermissions' }] }
  w.db.exec('DELETE FROM account_insights')
  assert.equal((await w.get('yt/posts')).body.code, 'statistics')
})
test('a channel with many uploads takes a few calls, and says there are more', async (t) => {
  const page = (n) =>
    Array.from({ length: 50 }, (_, i) => video('v' + (n * 50 + i), new Date(Date.parse('2026-12-24T10:00:00Z') - (n * 50 + i) * 3 * 3600000).toISOString()))
  const all = [0, 1, 2].flatMap(page)
  const w = await world(t, (u) => {
    if (!u.pathname.endsWith('/playlistItems')) return channel(all)(u)
    const n = Number(u.searchParams.get('pageToken') ?? 0)
    return Response.json({
      items: page(n).map((v) => ({ contentDetails: { videoId: v.id, videoPublishedAt: v.snippet.publishedAt } })),
      nextPageToken: String(n + 1),
    })
  })
  const { posts, more } = (await w.get('yt/posts?days=30')).body
  assert.deepEqual([posts.length, more], [100, true])
  assert.ok(w.calls.length <= 15, w.calls.length + ' calls')
  // For a week, the second page already goes further back than it has to.
  w.db.exec('DELETE FROM account_insights')
  const { posts: week, more: rest } = (await w.get('yt/posts?days=7')).body
  assert.deepEqual([week.length, rest], [73, false])
})
test('only a Short is linked as one', async (t) => {
  let kind = 'VIDEO_ON_DEMAND'
  // Too wide for one.
  const wide = video('a', '2026-01-02T03:04:05Z', { player: { embedWidth: '1000', embedHeight: '562' } })
  const w = await world(t, (u) =>
    u.searchParams.get('dimensions') !== 'video,creatorContentType'
      ? channel([wide])(u)
      : kind
        ? reports(['video', 'creatorContentType', 'views'], [['a', kind, 9]])
        : reports([], []),
  )
  for (const [name, link] of [
    ['VIDEO_ON_DEMAND', 'watch?v='],
    ['liveStream', 'watch?v='],
    ['', 'watch?v='],
    ['shorts', 'shorts/'],
  ]) {
    kind = name
    w.db.exec('DELETE FROM account_insights')
    const { posts } = (await w.get('yt/posts')).body
    assert.equal(posts[0].link, 'https://www.youtube.com/' + link + 'a', kind)
  }
})
test('a report YouTube refuses is asked for in another way', async (t) => {
  let refused = (q) => /video,creator/.test(q.get('dimensions')) && q.get('filters')
  const w = await world(t, (u) => {
    const q = u.searchParams
    if (refused(q)) return Response.json({ error: { code: 400, errors: [{ reason: 'badRequest' }] } }, { status: 400 })
    return youtube(u)
  })
  assert.equal((await w.get('yt/posts')).body.posts[0].format, 'short')
  // What can't be had in any way is left out, and nothing else is.
  refused = (q) => /subscribedStatus|creator/.test(q)
  w.db.exec('DELETE FROM account_insights')
  const { body } = await w.get('yt')
  assert.deepEqual([body.subscribed, body.formats, body.totals.views.now], [[], [], 10])
  assert.equal((await w.get('yt/posts')).body.posts[0].format, undefined)
})
test('a channel without numbers by subscription is asked about once a week', async (t) => {
  let status = 400
  const split = (u) => u.searchParams.get('dimensions') === 'subscribedStatus'
  const w = await world(t, (u) =>
    status && split(u)
      ? Response.json({ error: { code: status, errors: [{ reason: 'badRequest' }] } }, { status })
      : youtube(u),
  )
  const asked = () => w.calls.filter(split).length
  const read = async (days) => (await w.get('yt?days=' + days)).body
  // An outage isn't an answer, so it's asked again.
  status = 500
  assert.deepEqual((await read(7)).missing, ['subscribed'])
  const before = asked()
  status = 400
  const { subscribed, missing, problem, sources } = await read(30)
  assert.deepEqual([subscribed, missing, problem], [[], undefined, undefined])
  assert.ok(sources.length)
  assert.equal(asked(), before + 1)
  // Neither another period nor one of its videos asks again.
  assert.deepEqual((await read(90)).subscribed, [])
  await w.get('yt/posts/a?days=30')
  assert.equal(asked(), before + 1)
  status = 0
  w.later(7 * 24 * 60 + 1)
  assert.equal((await read(30)).subscribed.length, 2)
  assert.equal(asked(), before + 2)
})
test('revenue is only asked for when it was allowed, and may be refused', async (t) => {
  let earning = true
  const w = await world(t, (u) =>
    /Revenue/.test(u.search) && !earning
      ? Response.json({ error: { code: 403, errors: [{ reason: 'forbidden' }] } }, { status: 403 })
      : youtube(u),
  )
  w.db.exec("UPDATE connected_accounts SET extras='manage revenue' WHERE id='yt'")
  const { revenue, ads, monetized, cpm } = (await w.get('yt')).body.totals
  assert.deepEqual(revenue, { now: 10, before: 10 })
  assert.deepEqual([ads, monetized, cpm].map((x) => x.now), [11, 12, 13])
  assert.equal((await w.get('yt/posts')).body.posts[0].stats.revenue, 11)
  // A channel outside the Partner Program still gets everything else.
  earning = false
  w.db.exec('DELETE FROM account_insights')
  const { totals } = (await w.get('yt')).body
  assert.deepEqual([totals.revenue, totals.views.now], [{ now: null, before: null }, 10])
  assert.equal(totals.cpm.now, null)
  assert.equal((await w.get('yt/posts')).body.posts[0].stats.revenue, null)
})
test('one video: every moment in seconds, and only from this channel', async (t) => {
  let owner = 'Xyt'
  const w = await world(t, (u) =>
    channel([video('v1', '2026-12-17T10:00:00Z', { duration: 'PT1M40S', snippet: { channelId: owner } })])(u),
  )
  const add = (day, video) =>
    w.db.prepare("INSERT INTO reach_days VALUES('yt',?,?,40,2.5)").run(day, video)
  add('2026-12-20', 'v1')
  add('2026-12-01', 'v1')
  add('2026-12-20', 'v2')
  const { body } = await w.get('yt/posts/v1?days=7')
  assert.deepEqual(body.moments, [
    { at: 1, watching: 1000, against: 1100 },
    { at: 100, watching: 1000, against: 1100 },
  ])
  assert.deepEqual([body.reach, body.counting], [[{ day: '2026-12-20', impressions: 40, rate: 2.5 }], false])
  // What it has now, and what the reports say about the days since it's there.
  assert.deepEqual(body.now, { views: 7, likes: 2, comments: 0 })
  assert.deepEqual([body.stats.views, body.stats.minutes], [10, 12])
  assert.deepEqual([body.from, body.to, body.daily.views.length], ['2026-12-17', '2026-12-21', 5])
  assert.deepEqual([body.searches[0].key, body.devices[0].key, body.sources.length], ['night hike', 'TV', 2])
  for (const u of w.calls.filter((u) => u.host.startsWith('youtubeanalytics')))
    assert.match(u.searchParams.get('filters'), /(^|;)video==v1$/)
  w.db.exec("INSERT INTO reach_orders VALUES('yt','job',NULL,1)")
  w.later(6)
  assert.equal((await w.get('yt/posts/v1?days=7')).body.counting, true)
  owner = 'someone'
  assert.equal((await w.get('yt/posts/v1?days=30')).status, 404)
  for (const wrong of ['yt/posts/' + encodeURIComponent('v1;country==US'), 'ig/posts/v1', 'ig/posts/' + encodeURIComponent('1/media')])
    assert.equal((await w.get(wrong)).status, 400, wrong)
  for (const [text, n] of [['PT5S', 5], ['PT3.5S', 3.5], ['PT1H1S', 3601], ['P1DT1M', 86460], [undefined, 0]])
    assert.equal(seconds(text), n)
})
test('one new video: YouTube’s counters now, and its reports when there are any', async (t) => {
  const nothing = Response.json({}).clone()
  const w = await world(t, (u) =>
    u.host.startsWith('youtubeanalytics') ? nothing.clone() : channel([video('v1', '2026-12-24T19:00:00Z')])(u),
  )
  const { body } = await w.get('yt/posts/v1')
  assert.deepEqual([body.post.waiting, body.now.views, body.stats, body.moments], [true, 7, undefined, []])
  assert.deepEqual([body.from, body.to], ['2026-12-21', '2026-12-21'])
})
test('one Instagram post: everything there is about it', async (t) => {
  const reel = media('1', '2026-12-24T19:30:00+0000', { media_product_type: 'REELS', caption: 'Hi', like_count: 4 })
  let denied = false
  let ads = true
  let odd = false
  const w = await world(t, (u) => {
    if (!u.pathname.endsWith('/insights')) return Response.json(reel)
    if (odd && /reposts/.test(u.search)) return Response.json({ error: { code: 1 } }, { status: 500 })
    if (denied) return Response.json({ error: { code: 10 } }, { status: 403 })
    // It wasn't shared to Facebook.
    if (/facebook_views/.test(u.search)) return refusal()
    if (/total_viewers/.test(u.search)) return ads ? lifetime({ total_views: 120, total_likes: 9 }) : refusal()
    if (/total_views/.test(u.search)) return lifetime({ total_views: 120 })
    return lifetime({ views: 100, ...(!odd && { reposts: 2 }) })
  })
  const { body } = await w.get('ig/posts/1')
  assert.deepEqual([body.post.title, body.post.kind], ['Hi', 'reel'])
  const { views, likes, reposts, everywhere, facebook } = body.now
  assert.deepEqual([views, likes, reposts, everywhere, facebook], [100, 4, 2, 120, undefined])
  assert.equal(body.now.liked, 9)
  assert.deepEqual(body.readings.map((r) => [r.at, r.views, r.likes]), [[Date.now(), 100, 4]])
  // An unclear error leaves out some of it, and says so.
  odd = true
  w.db.exec('DELETE FROM account_insights')
  const some = (await w.get('ig/posts/1')).body
  assert.deepEqual([some.now.views, some.now.reposts, some.missing, some.problem], [100, undefined, ['now'], undefined])
  odd = false
  // An account may only have some of those with ads.
  ads = false
  w.db.exec('DELETE FROM account_insights')
  const { now, missing } = (await w.get('ig/posts/1')).body
  assert.deepEqual([now.everywhere, now.liked, missing], [120, undefined, undefined])
  denied = true
  w.db.exec('DELETE FROM account_insights')
  assert.equal((await w.get('ig/posts/1')).body.code, 'statistics')
})
test('how a post grows is kept as often as it’s useful, for four weeks', async (t) => {
  let views = 10
  const data = [media('1', '2026-12-24T19:30:00+0000'), media('2', '2026-12-20T19:30:00+0000'), media('3', '2026-10-20T19:30:00+0000')]
  const w = await world(t, (u) => {
    if (u.pathname.endsWith('/media')) return Response.json({ data })
    if (/\/\d+\/insights/.test(u.pathname)) return u.pathname.includes('/66/') ? new Response('', { status: 500 }) : u.pathname.includes('/9/') ? refusal() : lifetime({ views })
    return u.pathname.endsWith('/insights') ? instagram(u) : Response.json(data.find((m) => u.pathname.endsWith('/' + m.id)) ?? {})
  })
  const rows = (post) =>
    w.db.prepare('SELECT views FROM post_readings WHERE post=? ORDER BY at').all(post).map((r) => r.views)
  await w.get('ig/latest')
  // Older ones hardly change anymore.
  assert.deepEqual([rows('1'), rows('2'), rows('3')], [[10], [10], []])
  for (views of [11, 12, 13]) {
    w.later(12)
    await w.get('ig/latest')
  }
  assert.deepEqual([rows('1'), rows('2')], [[10, 13], [10]])
  views = 20
  w.later(6 * 60)
  await w.get('ig/latest')
  assert.deepEqual([rows('1'), rows('2')], [[10, 13, 20], [10, 20]])
  // Nobody has to look at what was published here.
  published(w, 'ig', '1', Date.now() - 3600000)
  published(w, 'ig', '9', Date.now() - 3600000)
  published(w, 'yt', 'v1', Date.now() - 3600000)
  published(w, 'ig', '7', Date.now() - 8 * day)
  views = 30
  w.later(30)
  w.calls.length = 0
  await track(w.env)
  assert.deepEqual([rows('1').at(-1), rows('9'), rows('7')], [30, [null], []])
  // One that fails waits its turn like the others, and isn't shown.
  const n = w.calls.length
  await track(w.env)
  assert.equal(w.calls.length, n)
  assert.deepEqual((await w.get('ig/posts/1')).body.readings.map((r) => r.views), [10, 13, 20, 30])
  // Nor does it cost the others theirs.
  published(w, 'ig', '66', Date.now() - 3600000)
  views = 40
  w.later(31)
  await track(w.env)
  assert.deepEqual([rows('1').at(-1), rows('66')], [40, [null]])
  w.db.exec("DELETE FROM post_readings WHERE views=40; DELETE FROM publish_jobs WHERE remote='66'")
  const asked = w.calls.length
  w.later(31)
  w.db.exec("UPDATE connected_accounts SET problem='reconnect'")
  await track(w.env)
  assert.equal(w.calls.length, asked)
  w.db.prepare('UPDATE post_readings SET at=at-?').run(29 * day)
  w.db.exec("UPDATE connected_accounts SET problem=NULL")
  await retain(w.env)
  assert.equal(w.db.prepare('SELECT count(*) n FROM post_readings').get().n, 0)
  await w.get('ig/latest?fresh=1')
  assert.ok(rows('2').length)
  w.db.exec("DELETE FROM connected_accounts WHERE id='ig'")
  assert.deepEqual(rows('2'), [])
})
test('a post Instagram doesn’t have is asked about once a day', async (t) => {
  let there = false
  const w = await world(t, (u) =>
    there || u.pathname.includes('/1/')
      ? lifetime({ views: 5 })
      : Response.json({ error: { code: 100, error_subcode: 33 } }, { status: 400 }),
  )
  for (const id of ['1', '2']) published(w, 'ig', id, Date.now() - 3600000)
  const asked = (id) => w.calls.filter((u) => u.pathname.includes(`/${id}/`)).length
  await track(w.env)
  assert.deepEqual([asked('1'), asked('2')], [1, 1])
  w.later(60)
  await track(w.env)
  assert.deepEqual([asked('1'), asked('2')], [2, 1])
  there = true
  w.later(24 * 60)
  await track(w.env)
  assert.equal(asked('2'), 2)
  assert.equal(w.db.prepare("SELECT max(views) n FROM post_readings WHERE post='2'").get().n, 5)
})
test('YouTube’s counters are followed in one call for a whole channel', async (t) => {
  const w = await world(t, channel([video('v1', '2026-12-24T10:00:00Z'), video('v2', '2026-12-24T11:00:00Z')]))
  for (const id of ['v1', 'v2', 'gone']) published(w, 'yt', id, Date.now() - 3600000)
  await track(w.env)
  assert.deepEqual(w.calls.map((u) => u.pathname), ['/youtube/v3/videos:batchGetStats'])
  assert.deepEqual(
    w.db.prepare('SELECT post,views FROM post_readings ORDER BY post').all().map((r) => [r.post, r.views]),
    [['gone', null], ['v1', 7], ['v2', 7]],
  )
  assert.equal(w.db.prepare('SELECT count(*) n FROM youtube_quota').get().n, 0)
  // The demo has nobody to ask.
  w.later(31)
  await track({ ...w.env, MODE: 'demo' })
  assert.equal(w.calls.length, 1)
  globalThis.fetch.mock.mockImplementation(async () => new Response('', { status: 500 }))
  await track(w.env)
  assert.equal(w.db.prepare('SELECT count(*) n FROM post_readings WHERE views IS NULL').get().n, 4)
})
test('a channel that hides its subscribers still sees them', async (t) => {
  const statistics = { subscriberCount: '4210', viewCount: '99' }
  const w = await world(t, (u) => channel([old], { statistics })(u))
  const read = async () => {
    w.db.exec('DELETE FROM account_insights')
    const answers = [await w.get('yt'), await w.get('yt/latest')]
    return answers.map(({ body }) => [body.followers, body.hidden])
  }
  assert.deepEqual(await read(), [[4210, undefined], [4210, undefined]])
  statistics.hiddenSubscriberCount = true
  assert.deepEqual(await read(), [[4210, true], [4210, true]])
})
test('one video is there when PostDrop’s share of YouTube’s allowance is used up', async (t) => {
  const v1 = video('v1', '2026-12-17T10:00:00Z', { duration: 'PT1M40S' })
  let gone = false
  const w = await world(t, (u) =>
    u.pathname.endsWith('/videos:batchGetStats')
      ? Response.json({
          // This one writes a duration in seconds only.
          items: gone ? [] : [{ id: 'v1', contentDetails: { duration: '100s' }, statistics: { viewCount: '50' } }],
        })
      : channel([v1])(u),
  )
  await w.get('yt/posts')
  w.db.exec('UPDATE youtube_quota SET used=1500')
  const { body } = await w.get('yt/posts/v1')
  assert.deepEqual([body.post.title, body.post.kind, body.now.views, body.stats.views], ['V1', 'video', 50, 10])
  assert.deepEqual(body.moments.map((m) => m.at), [1, 100])
  assert.match(body.problem, /allowance for today/)
  // Its counts are from the last time if they can't be read either.
  gone = true
  w.later(6)
  const { now, problem } = (await w.get('yt/posts/v1')).body
  assert.deepEqual([now.views, !!problem], [50, true])
  gone = false
  // Neither does a list that was never read. Which videos they are is known.
  const { posts, ...list } = (await w.get('yt/posts?days=7')).body
  assert.deepEqual(posts.map((p) => [p.id, p.title, p.stats.views]), [['v1', 'V1', 50]])
  assert.match(list.problem, /allowance for today/)
  // Without knowing whose it is, nobody gets to see it.
  w.db.exec('DELETE FROM account_insights')
  assert.equal((await w.get('yt/posts/v1')).body.code, 'busy')
})
test('a long list is all there without PostDrop’s share, except for what was deleted', async (t) => {
  const videos = Array.from({ length: 80 }, (_, i) =>
    video('n' + i, new Date(Date.parse('2026-12-20T10:00:00Z') - i * 3600000).toISOString()),
  )
  const w = await world(t, (u) => {
    const ids = u.searchParams.get('id')?.split(',') ?? []
    assert.ok(ids.length <= 50)
    return u.pathname.endsWith('/videos:batchGetStats')
      ? Response.json({
          items: ids
            .filter((id) => id !== 'n3')
            .map((id) => ({ id, contentDetails: { duration: '9s' }, statistics: { viewCount: '7' } })),
        })
      : channel(videos)(u)
  })
  const read = async () => (await w.get('yt/posts?days=30')).body.posts.map((p) => p.id)
  assert.equal((await read()).length, 80)
  w.db.exec('UPDATE youtube_quota SET used=1500')
  w.later(16)
  const left = await read()
  assert.deepEqual([left.length, left.includes('n3')], [79, false])
})
test('a live stream that is over says how many watched it at once', async (t) => {
  const stream = {
    ...video('v1', '2026-10-17T10:00:00Z', { duration: 'PT1H' }),
    liveStreamingDetails: { actualStartTime: '2026-10-17T10:00:00Z', actualEndTime: '2026-10-17T11:00:00Z' },
  }
  const w = await world(t, (u) =>
    /Concurrent/.test(u.search)
      ? reports(['averageConcurrentViewers', 'peakConcurrentViewers'], [[21, 48]])
      : channel([stream])(u),
  )
  const asked = () => w.calls.filter((u) => /Concurrent/.test(u.search)).map((u) => u.searchParams.get('startDate'))
  const { stats } = (await w.get('yt/posts/v1?days=7')).body
  assert.deepEqual([stats.average, stats.peak], [21, 48])
  // That was before the period.
  assert.deepEqual(asked(), ['2026-10-17'])
  delete stream.liveStreamingDetails
  w.calls.length = 0
  w.later(6)
  assert.equal((await w.get('yt/posts/v1?days=7')).body.stats.peak, undefined)
  assert.deepEqual(asked(), [])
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
  // Nor has one that never uploaded anything, twice.
  assert.deepEqual((await w.get('yt/latest')).body.posts, [])
  w.later(3)
  assert.deepEqual((await w.get('yt/latest')).body.posts, [])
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
  assert.equal((await w.get('yt/posts')).body.code, 'busy')
  assert.ok(!w.calls.slice(-1).some((u) => u.pathname.includes('/v3/videos')))
  assert.equal(used(), 1500)
})
test('refusals say what to do, and none of them blocks publishing', async (t) => {
  let answer
  const w = await world(t, () => answer())
  const says = async (status, error, code) => {
    // Being refused for asking too much makes it rest.
    w.db.exec('DELETE FROM account_insights')
    answer = () => Response.json({ error }, { status })
    const r = await w.get('ig')
    assert.equal(r.body.code, code, JSON.stringify(error))
    assert.equal(w.db.prepare("SELECT problem FROM connected_accounts WHERE id='ig'").get().problem, null)
  }
  await says(400, { code: 190 }, 'reconnect')
  await says(403, { code: 10 }, 'statistics')
  await says(400, { code: 4 }, 'busy')
  await says(400, { code: 80002 }, 'busy')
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
      assert.equal((await w.get('ig/latest')).body.day.views, body.totals.views.now)
    }
    // What is new is in the list, and has the same numbers everywhere.
    const { body: now } = await w.get(id + '/latest')
    const [newest] = now.posts
    assert.ok(Date.now() - newest.at < 3 * day)
    assert.deepEqual(posts.find((p) => p.id === newest.id).stats, newest.stats)
    const { body: one } = await w.get(`${id}/posts/${newest.id}?days=7`)
    assert.equal(one.now.views, newest.stats.views)
    assert.ok(one.readings.every((r, i, all) => !i || r.views >= all[i - 1].views))
    const older = posts.find((p) => !p.waiting)
    const { body } = await w.get(`${id}/posts/${older.id}?days=30`)
    if (id === 'yt') {
      assert.deepEqual([body.moments.length, body.sample], [100, true])
      assert.equal(body.daily.views.length, daysIn(body).length)
      assert.equal(now.posts.filter((p) => p.waiting).length > 0, true)
    } else {
      assert.equal((await w.get('ig/audience')).body.online.length, 24)
      assert.equal((await w.get('ig/stories')).body.posts.length, 3)
      const { daily } = (await w.get('ig/days?days=30')).body
      assert.equal(daily.views.reduce((x, y) => x + y), a.body.totals.views.now)
      // Those before the first 30 follow.
      const first = (await w.get('ig/posts?days=90')).body
      const rest = (await w.get('ig/posts?days=90&older=' + first.older)).body
      assert.ok(rest.posts[0].at < first.posts.at(-1).at)
    }
  }
})
