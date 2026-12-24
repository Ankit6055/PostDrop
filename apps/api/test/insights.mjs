import test from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { database } from './d1.mjs'
import { seal } from '../src/accounts.ts'
import { insightRoutes } from '../src/insights.ts'
import { dayOf, daysIn, midnight, shift, spans } from '../src/statistics.ts'
import { retain } from '../src/retention.ts'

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
  const { now, before } = spans(7, Date.parse('2026-12-24T07:00:00Z'))
  assert.deepEqual(now, { from: '2026-12-16', to: '2026-12-22' })
  assert.deepEqual(before, { from: '2026-12-09', to: '2026-12-15' })
  assert.equal(daysIn(now).length, 7)
})

// One live account of each platform, answered by `reply`.
async function world(t, reply) {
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
  return Response.json({ data: [total('views', 100), total('reach', 60), total('likes', 0)] })
}
test('Instagram: totals, days, people, and nothing invented', async (t) => {
  const w = await world(t, instagram)
  const { body } = await w.get('ig?days=30')
  assert.equal(body.followers, 1200)
  assert.deepEqual(body.totals.views, { now: 100, before: 100 })
  assert.deepEqual(body.totals.reach, { now: 60, before: 60 })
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
test('Instagram: 90 days are three windows, and reach is never added up', async (t) => {
  const w = await world(t, instagram)
  const { body } = await w.get('ig?days=90')
  assert.equal(body.totals.views.now, 300)
  assert.deepEqual(body.totals.reach, { now: null, before: null })
  assert.equal(body.daily.reach.length, 90)
  assert.equal(body.daily.gained, undefined)
  assert.deepEqual(body.sources, [])
  assert.ok(w.calls.length <= 40, w.calls.length + ' calls')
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
    timestamp: new Date(Date.now() - 2 * day).toISOString().replace(/\.\d+Z/, '+0000'),
    like_count: 7,
  }))
  const w = await world(t, (u) => {
    if (u.pathname.endsWith('/media')) return Response.json({ data: media })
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
  assert.equal(posts[0].title, '')
  assert.equal(posts[1].title.length, 300)
  assert.equal(posts[1].stats.watched, 8.2)
  assert.equal(posts[1].kind, 'reel')
  assert.equal(posts[2].image, '')
  assert.equal(posts[3].link, '')
  assert.deepEqual([posts[4].stats.views, posts[4].stats.likes], [null, 7])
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
  const first = {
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
  assert.equal(body.totals.minutes.now, 11)
  assert.equal(body.daily.views.length, 90)
  assert.deepEqual([body.daily.views[0], body.daily.views[1]], [10, null])
  assert.deepEqual(body.ages.map((a) => a.key), ['18-24', '65+'])
  assert.deepEqual(body.genders.map((a) => a.key), ['female', 'other'])
  assert.equal(body.sources[0].key, 'SHORTS')
  const { posts } = (await w.get('yt/posts?days=90')).body
  // A deleted video has views but nothing to show.
  assert.deepEqual(posts.map((p) => p.id), ['a'])
  assert.equal(posts[0].link, 'https://www.youtube.com/watch?v=a')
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
  }
})
