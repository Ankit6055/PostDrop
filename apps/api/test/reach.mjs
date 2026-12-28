// The files that say how often thumbnails were seen, from the order for them to
// the numbers in them.
import test from 'node:test'
import assert from 'node:assert/strict'
import { live } from './live.mjs'
import { collect, parse, reachOf } from '../src/insights/reach.ts'
import { dayOf, shift } from '../src/insights/statistics.ts'

const head = 'date,channel_id,video_id,video_thumbnail_impressions,video_thumbnail_impressions_ctr'
const host = 'https://youtubereporting.googleapis.com/v1/'
const today = dayOf(Date.now())
const csv = (date, ...rows) =>
  [head, ...rows.map((r) => [date.replaceAll('-', ''), 'E1', ...r].join())].join('\n') + '\n'
async function world(t) {
  const w = live(t)
  const id = await w.connect('u', 'youtube', 'E1')
  w.db.exec('UPDATE connected_accounts SET insights=1')
  const google = { jobs: [], reports: [], files: {}, posted: [] }
  w.on((u, init) => {
    assert.equal(u.host, 'youtubereporting.googleapis.com')
    assert.equal(init.headers.Authorization, 'Bearer access-E1')
    assert.equal(init.redirect, 'manual')
    if (u.pathname === '/v1/jobs') {
      if (init.method === 'POST') {
        google.posted.push(JSON.parse(init.body))
        google.jobs.push({ id: 'job1', ...JSON.parse(init.body) })
        return Response.json(google.jobs.at(-1))
      }
      return Response.json(google.jobs.length ? { jobs: google.jobs } : {})
    }
    if (u.pathname.endsWith('/reports')) {
      if (!google.jobs.length) return Response.json({}, { status: 404 })
      const after = u.searchParams.get('createdAfter') ?? ''
      const list = google.reports.filter((r) => r.createTime > after)
      const page = Number(u.searchParams.get('pageToken') ?? 0)
      return Response.json({
        reports: list.slice(page, page + 5),
        ...(list.length > page + 5 && { nextPageToken: String(page + 5) }),
      })
    }
    return new Response(google.files[u.pathname.split('/').at(-1)])
  })
  const add = (createTime, text, url) => {
    const name = 'f' + google.reports.length
    google.files[name] = text
    // The newest come first.
    google.reports.unshift({ createTime, downloadUrl: url ?? host + 'media/' + name })
  }
  const run = async () => {
    w.db.exec('UPDATE reach_orders SET attempted=0')
    w.calls.length = 0
    await collect(w.env)
  }
  const rows = () => w.db.prepare('SELECT day,video,impressions,rate FROM reach_days ORDER BY day,video').all().map((r) => ({ ...r }))
  return { ...w, id, google, add, run, rows }
}
test('the numbers are read by name, whichever way Google writes a percentage', () => {
  const file = parse(csv('2026-12-01', ['a', 200, 0.05], ['b', 10, ''], ['', 5, 0.1], ['c', 0, 0]))
  assert.equal(file.day, '2026-12-01')
  assert.deepEqual(file.rows, [
    { video: 'a', impressions: 200, rate: 5 },
    { video: 'b', impressions: 10, rate: null },
  ])
  assert.deepEqual(
    parse(csv('2026-12-01', ['a', 200, 5], ['b', 10, 0.5])).rows.map((r) => r.rate),
    [5, 0.5],
  )
  for (const text of ['', head, 'a,b\n1,2', head + '\nnonsense']) assert.equal(parse(text), null)
})
test('files are ordered once, read once, and corrected', async (t) => {
  const w = await world(t)
  await w.run()
  assert.deepEqual(w.google.posted, [{ reportTypeId: 'channel_reach_basic_a1', name: 'PostDrop' }])
  const [one, two] = [shift(today, -3), shift(today, -2)]
  w.add('2026-01-01T00:00:00Z', csv(one, ['a', 100, 0.02], ['b', 7, 0]))
  w.add('2026-01-02T00:00:00Z', csv(two, ['a', 50, 0.04]))
  await w.run()
  assert.equal(w.google.posted.length, 1)
  assert.deepEqual(w.rows(), [
    { day: one, video: 'a', impressions: 100, rate: 2 },
    { day: one, video: 'b', impressions: 7, rate: 0 },
    { day: two, video: 'a', impressions: 50, rate: 4 },
  ])
  await w.run()
  assert.ok(!w.calls.some((c) => c.path.includes('/media/')))
  // A day that YouTube sends again replaces what it said before.
  w.add('2026-01-03T00:00:00Z', csv(one, ['a', 120, 0.03]))
  await w.run()
  assert.deepEqual(w.rows().map((r) => r.impressions), [120, 50])
  assert.deepEqual((await reachOf(w.env, w.id, 'a', two)).map((r) => r.impressions), [50])
  // They go with the account.
  w.db.exec('DELETE FROM connected_accounts')
  assert.deepEqual(w.rows(), [])
})
test('many files take several runs, and the rest isn’t lost', async (t) => {
  const w = await world(t)
  await w.run()
  for (let i = 0; i < 13; i++)
    w.add(`2026-01-01T00:00:${10 + i}Z`, csv(shift(today, i - 20), ['a', i + 1, 0.1]))
  await w.run()
  assert.equal(w.rows().length, 10)
  await w.run()
  assert.equal(w.rows().length, 13)
})
test('an order that is gone is placed again, and one that exists is kept', async (t) => {
  const w = await world(t)
  w.google.jobs = [{ id: 'old', reportTypeId: 'channel_reach_basic_a1' }]
  await w.run()
  assert.equal(w.google.posted.length, 0)
  assert.equal(w.db.prepare('SELECT job FROM reach_orders').get().job, 'old')
  w.google.jobs = []
  await w.run()
  await w.run()
  assert.equal(w.google.posted.length, 1)
})
test('the token never leaves for another address', async (t) => {
  const w = await world(t)
  await w.run()
  w.add('2026-01-01T00:00:00Z', '', 'https://youtubereporting.googleapis.com.evil.example/v1/x')
  await w.run()
  assert.ok(!w.calls.some((c) => c.url.host.includes('evil')))
  assert.match(w.logs.join(), /Unexpected address/)
})
test('channels are asked now and then, and only when statistics are allowed', async (t) => {
  const w = await world(t)
  await collect(w.env)
  w.calls.length = 0
  await collect(w.env)
  assert.equal(w.calls.length, 0)
  w.db.exec('DELETE FROM reach_orders')
  for (const change of ['insights=0', "insights=1,problem='reconnect'"]) {
    w.db.exec('UPDATE connected_accounts SET ' + change)
    await collect(w.env)
    assert.equal(w.calls.length, 0, change)
  }
  // An outage flags nothing.
  w.db.exec('UPDATE connected_accounts SET problem=NULL')
  w.on(() => new Response('', { status: 503 }))
  await collect(w.env)
  assert.match(w.logs.join(), /HTTP 503/)
  assert.equal(w.db.prepare('SELECT problem FROM connected_accounts').get().problem, null)
  await collect({ ...w.env, MODE: 'demo' })
})
