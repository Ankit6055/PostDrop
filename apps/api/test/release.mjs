import test from 'node:test'
import assert from 'node:assert/strict'
import { day, facts, live, text } from './live.mjs'
import { claim, daily, failures, perAccount, rechecks, tick, uploads } from '../src/publishing/jobs.ts'
import { retain } from '../src/accounts/retention.ts'
import { run } from '../src/publishing/run.ts'
import { dayOf, midnight } from '../src/insights/statistics.ts'

// Runs a job to its end as the workflow does, and returns its waits.
async function finish(w, id) {
  const waits = []
  const step = {
    do: async (name, fn) => fn(),
    sleep: async (name, ms) => waits.push(ms),
    sleepUntil: async () => {},
  }
  const { version } = w.read(id)
  await run(w.env, { payload: { id, version, due: 0 }, timestamp: new Date() }, step)
  return waits
}
const due = { due: Date.now() - 1000 }
const seen = (privacyStatus, uploadStatus = 'processed') =>
  Response.json({ items: [{ status: { uploadStatus, privacyStatus } }] })

test('a video YouTube shows to others than asked is flagged, and never sent again', async (t) => {
  const w = live(t)
  await w.connect('u', 'youtube', 'E1')
  let actual = 'private'
  w.on(() => seen(actual))
  const id = w.job({ ...due, checkpoint: { video: 'v' } })
  await finish(w, id)
  let j = w.read(id)
  assert.deepEqual([j.status, j.fix, j.remote], ['attention', 'resume', 'v'])
  assert.match(j.reason, /private instead of public/)
  assert.match(j.link, /\/shorts\/v$/)
  const patch = (action) =>
    w.call('/jobs/' + id, { action, version: w.read(id).version, snapshot: text }, 'PATCH')
  for (const action of ['retry', 'edit']) assert.equal((await patch(action)).status, 409)
  // Checking again only looks. It ends once the creator changed it.
  for (const [now, status] of [['unlisted', 'attention'], ['public', 'published']]) {
    actual = now
    assert.equal((await patch('resume')).status, 200)
    await finish(w, id)
    assert.equal(w.read(id).status, status)
  }
  j = w.read(id)
  assert.deepEqual([j.reason, j.remote, j.checkpoint], [null, 'v', {}])
  assert.ok(w.calls.every((c) => c.path === '/youtube/v3/videos' && !c.init.method))
})
test('a wrong visibility shows with a thumbnail too, which is sent once', async (t) => {
  const w = live(t)
  await w.connect('u', 'youtube', 'E1')
  w.env.MEDIA.get = async () => ({ arrayBuffer: async () => new ArrayBuffer(1) })
  let actual = 'private'
  w.on(() => seen(actual))
  const metadata = { ...text, thumbnail: { id: 'still', frame: null } }
  const id = w.job({ ...due, metadata, checkpoint: { video: 'v' } })
  await finish(w, id)
  assert.equal(w.read(id).status, 'attention')
  assert.match(w.read(id).reason, /private instead of public/)
  actual = 'public'
  await w.call('/jobs/' + id, { action: 'resume', version: 1 }, 'PATCH')
  await finish(w, id)
  assert.equal(w.read(id).status, 'published')
  assert.equal(w.calls.filter((c) => c.path.endsWith('/thumbnails/set')).length, 1)
})

// The start of a day in California, some days from now.
const pacific = (days) => midnight(new Date(Date.now() + days * day).toISOString().slice(0, 10))
const fill = (w, n, extra) => {
  for (let i = 0; i < n; i++) w.job({ ...extra, due: extra.due + i })
}
const count = (w, where) =>
  w.db.prepare(`SELECT count(*) n FROM publish_jobs WHERE status!='canceled' AND ${where}`).get().n
const statuses = (list) => list.map((r) => r.status).sort()

test('two requests at once can’t both take a creator’s last place', async (t) => {
  const w = live(t)
  const account = await w.connect('u', 'youtube', 'E1')
  const start = pacific(3)
  const inDay = `due>=${start} AND due<${start + day}`
  fill(w, daily.youtube - 1, { due: start })
  const post = () => w.post([['youtube', account]])
  const at = { due: start + 5000 }
  const both = await Promise.all([post(), post()].map((p) => w.send(p, 'youtube', 'E1', at)))
  assert.deepEqual(statuses(both), [200, 409])
  assert.match(both.find((r) => r.status === 409).body.error, /up to 20 YouTube posts a day/)
  assert.equal(count(w, inDay), daily.youtube)
  // Moves and edits into that day compete for a place like new posts do.
  const later = start + 2 * day
  const waiting = [post(), post(), post()]
  const ids = waiting.map((p) => w.job({ post: p.id, due: later }))
  w.db.prepare(`UPDATE publish_jobs SET status='canceled' WHERE id=(SELECT id FROM publish_jobs WHERE due=?)`).run(start)
  const patch = (i, action) =>
    w.call('/jobs/' + ids[i], { action, version: 1, snapshot: waiting[i].draft, due: start + 9000 + i }, 'PATCH')
  const moved = await Promise.all([patch(0, 'move'), patch(1, 'edit'), patch(2, 'move')])
  assert.deepEqual(statuses(moved), [200, 409, 409])
  assert.equal(count(w, inDay), daily.youtube)
  assert.equal(count(w, 'due=' + later), 2)
  // One that has its place can still be edited, and moved within the day.
  const i = moved.findIndex((r) => r.status === 200)
  for (const [version, action, more] of [[2, 'edit', 0], [3, 'move', 60000]])
    assert.equal(
      (await w.call('/jobs/' + ids[i], { action, version, snapshot: waiting[i].draft, due: w.read(ids[i]).due + more }, 'PATCH')).status,
      200,
    )
})
test('posts that wait for a day don’t take what YouTube allows the app', async (t) => {
  for (const limit of [undefined, '30']) {
    const w = live(t)
    if (limit) w.env.YT_DAILY_UPLOADS = limit
    const all = Number(limit ?? uploads)
    const account = await w.connect('u', 'youtube', 'E1')
    const start = pacific(3)
    // More creators than it takes to fill the day, each with a channel of their own.
    for (let i = 0; i < all + daily.youtube; i++) {
      const owner = 'o' + Math.floor(i / daily.youtube)
      if (i % daily.youtube === 0) w.user(owner)
      w.job({ owner, external: 'C' + owner, due: start + i })
    }
    const mine = await w.send(w.post([['youtube', account]]), 'youtube', 'E1', { due: start + 5000 })
    assert.equal(mine.status, 200)
    // Only uploads that started do.
    w.db.prepare('INSERT INTO youtube_uploads(day,used) VALUES(?,?)').run(dayOf(Date.now()), all)
    const now = await w.send(w.post([['youtube', account]]), 'youtube', 'E1')
    assert.equal(now.status, 409)
    assert.match(now.body.error, /for all creators together/)
  }
})
test('a channel connected to many creators gets one creator’s posts a day', async (t) => {
  const w = live(t)
  const start = pacific(3)
  const inDay = `due>=${start} AND due<${start + day}`
  for (let i = 0; i < 5; i++) w.user('m' + i)
  fill(w, daily.youtube - 1, { owner: 'm0', external: 'E1', due: start })
  const account = await w.connect('u', 'youtube', 'E1')
  const post = () => w.post([['youtube', account]])
  const both = await Promise.all(
    [0, 1].map((i) => w.send(post(), 'youtube', 'E1', { due: start + 5000 + i })),
  )
  assert.deepEqual(statuses(both), [200, 409])
  assert.match(both.find((r) => r.status === 409).body.error, /This YouTube channel can get up to 20 posts a day/)
  assert.equal(count(w, `external='E1' AND ` + inDay), daily.youtube)
  // Moving into that day competes for the channel’s places too.
  const id = w.job({ owner: 'u', post: post().id, due: start + 2 * day })
  const moved = await w.call('/jobs/' + id, { action: 'move', version: 1, due: start + 9000 }, 'PATCH')
  assert.equal(moved.status, 409)
  assert.match(moved.body.error, /This YouTube channel/)
  // Another channel of the same creator still has its own.
  const other = await w.connect('u', 'youtube', 'E2')
  assert.equal((await w.send(w.post([['youtube', other]]), 'youtube', 'E2', { due: start + 7000 })).status, 200)
})
test('Instagram’s limit counts any 24 hours, for each account', async (t) => {
  const w = live(t)
  w.user('v')
  const account = await w.connect('u', 'instagram', 'I1')
  const other = await w.connect('u', 'instagram', 'I2')
  // Around midnight in UTC, so that no single day is full.
  const noon = Math.ceil(Date.now() / day) * day + 3 * day
  fill(w, perAccount / 2, { provider: 'instagram', external: 'I1', owner: 'v', due: noon - 3600000 })
  fill(w, perAccount / 2, { provider: 'instagram', external: 'I1', due: noon + 3600000 })
  const send = (id, external, at) =>
    w.send(w.post([['instagram', id]]), 'instagram', external, { due: at })
  for (const at of [noon, noon - 20 * 3600000, noon + 20 * 3600000]) {
    const r = await send(account, 'I1', at)
    assert.equal(r.status, 409)
    assert.match(r.body.error, /50 posts in 24 hours/)
  }
  assert.equal((await send(other, 'I2', noon)).status, 200)
  assert.equal((await send(account, 'I1', noon + 26 * 3600000)).status, 200)
})

test('a Reel that isn’t ready is looked at five times, a minute apart', async (t) => {
  const w = live(t)
  await w.connect('u', 'instagram', 'I1')
  let state = 'IN_PROGRESS'
  w.on((u) =>
    u.pathname.endsWith('/media')
      ? Response.json({ id: 'c' })
      : u.pathname.endsWith('/media_publish')
        ? Response.json({ id: 'reel' })
        : Response.json({ status_code: state }),
  )
  const id = w.job({ ...due, provider: 'instagram', external: 'I1' })
  const waits = await finish(w, id)
  const looked = () => w.calls.filter((c) => c.path.endsWith('/c')).length
  assert.equal(looked(), 5)
  assert.deepEqual(waits, Array(5).fill(60000))
  const j = w.read(id)
  assert.deepEqual([j.status, j.fix, j.checkpoint], ['attention', 'resume', { container: 'c' }])
  assert.match(j.reason, /nothing is published yet/)
  // Continuing uses what Instagram already has.
  state = 'FINISHED'
  await w.call('/jobs/' + id, { action: 'resume', version: 1 }, 'PATCH')
  await finish(w, id)
  assert.equal(w.read(id).status, 'published')
  assert.equal(looked(), 6)
  for (const path of ['/media', '/media_publish'])
    assert.equal(w.calls.filter((c) => c.path.endsWith(path)).length, 1)
})
test('a publish call without an answer stays uncertain and is never repeated', async (t) => {
  const w = live(t)
  await w.connect('u', 'instagram', 'I1')
  w.on((u) => {
    if (u.pathname.endsWith('/media_publish')) throw Error('Connection lost')
    return Response.json({ status_code: 'FINISHED' })
  })
  const id = w.job({ ...due, provider: 'instagram', external: 'I1', checkpoint: { container: 'c' } })
  await finish(w, id)
  const j = w.read(id)
  assert.deepEqual([j.status, j.fix], ['attention', 'resume'])
  assert.match(j.reason, /isn’t clear yet/)
  assert.ok(j.checkpoint.sending)
  assert.equal(w.calls.filter((c) => c.path.endsWith('/media_publish')).length, 1)
  assert.equal(w.calls.length, 7)
})
test('a provider that asks for a pause gets it', async (t) => {
  for (const [headers, ms] of [[{}, 60000], [{ 'retry-after': '600' }, 600000], [{ 'retry-after': '999999' }, 3600000]]) {
    const w = live(t)
    await w.connect('u', 'youtube', 'E1')
    const id = w.job({ status: 'processing', checkpoint: { video: 'v' } })
    w.on(() => Response.json({}, { status: 429, headers }))
    assert.equal(await tick(w.env, id, 1), ms)
  }
})

test('what recovery needs is cleared once it is over, and kept until then', async (t) => {
  const w = live(t)
  const id = await w.connect('u', 'youtube', 'E1')
  w.db.prepare('UPDATE connected_accounts SET checked=? WHERE id=?').run(Date.now() - 8 * day, id)
  const old = Date.now() - 29 * day
  const jobs = {
    done: { status: 'published', remote: 'kept', checkpoint: { video: 'kept', session: 's' } },
    // Its video was found missing by an older version.
    stale: { status: 'published', checkpoint: { video: 'lost', session: 's' } },
    lost: { status: 'published', remote: 'lost', checkpoint: { video: 'lost', session: 's' } },
    failed: { status: 'failed', checkpoint: { session: 's', last: false } },
    canceled: { status: 'canceled', remote: 'kept', checkpoint: { video: 'kept' } },
    flagged: { status: 'attention', remote: 'kept', checkpoint: { video: 'kept', session: 's', at: 4 } },
    missing: { status: 'attention', checkpoint: { video: 'lost', session: 's' } },
    unsure: { status: 'attention', checkpoint: { session: 's', last: true } },
    expired: { status: 'attention', updated: old, checkpoint: { session: 's', last: true } },
    uploading: { status: 'uploading', updated: old, checkpoint: { session: 's', at: 4 } },
    processing: { status: 'processing', updated: old, checkpoint: { video: 'lost', session: 's' } },
    resumed: { status: 'scheduled', updated: old, checkpoint: { session: 's' } },
  }
  const ids = Object.fromEntries(Object.entries(jobs).map(([k, j]) => [k, w.job(j)]))
  w.db.exec("UPDATE publish_jobs SET fix='resume' WHERE status='attention'")
  w.on((u) =>
    Response.json({
      items: u.pathname.endsWith('/channels')
        ? [{ id: 'E1', snippet: { title: 'One' } }]
        : u.searchParams.get('id').split(',').filter((v) => v !== 'lost').map((id) => ({ id })),
    }),
  )
  await retain(w.env)
  await retain(w.env)
  const erased = { erased: true }
  for (const [k, checkpoint, remote, fix] of [
    ['done', {}, 'kept', null],
    ['stale', {}, null, null],
    ['lost', {}, null, null],
    ['failed', {}, null, null],
    ['canceled', erased, 'kept', null],
    ['flagged', { video: 'kept' }, 'kept', 'resume'],
    ['missing', erased, null, null],
    ['unsure', jobs.unsure.checkpoint, null, 'resume'],
    ['expired', erased, null, null],
    ['uploading', jobs.uploading.checkpoint, null, null],
    ['processing', jobs.processing.checkpoint, null, null],
    ['resumed', jobs.resumed.checkpoint, null, null],
  ]) {
    const j = w.read(ids[k])
    assert.deepEqual([j.checkpoint, j.remote, j.fix], [checkpoint, remote, fix], k)
    assert.equal(j.status, jobs[k].status, k)
  }
  assert.match(w.read(ids.missing).reason, /no longer on YouTube/)
  assert.match(w.read(ids.expired).reason, /Check YouTube/)
})

test('a video that no longer qualifies is stopped, even if it was confirmed before', async (t) => {
  const w = live(t)
  const reel = await w.connect('u', 'instagram', 'I1')
  const short = await w.connect('u', 'youtube', 'E1')
  const post = w.post([['instagram', reel], ['youtube', short]])
  // An older version stored its verdict, and knew nothing about the sound.
  w.db.prepare('UPDATE media_assets SET size=320000000,info=?').run(
    JSON.stringify({ ...facts, instagram: '', youtube: '' }),
  )
  const refused = await w.send(post, 'instagram', 'I1')
  assert.equal(refused.status, 400)
  assert.match(refused.body.error, /up to 300 MB/)
  assert.equal((await w.send(post, 'youtube', 'E1')).status, 200)
  const id = w.job({ ...due, provider: 'instagram', external: 'I1' })
  assert.ok(await claim(w.env, id, 1))
  assert.equal(await tick(w.env, id, 1), false)
  assert.equal(w.read(id).status, 'failed')
  assert.match(w.read(id).reason, /up to 300 MB/)
  assert.equal(w.calls.length, 0)
})

// Starts uploads that YouTube answers in a chosen way, in a project with a
// given number of them a day.
async function uploading(t, limit, now = '2026-07-10T19:00:00Z') {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(now) })
  const w = live(t)
  w.env.YT_DAILY_UPLOADS = String(limit)
  const account = await w.connect('u', 'youtube', 'E1')
  return {
    ...w,
    account,
    started: () => w.calls.filter((c) => c.path === '/upload/youtube/v3/videos').length,
    used: () =>
      Object.fromEntries(w.db.prepare('SELECT day,used FROM youtube_uploads').all().map((r) => [r.day, r.used])),
    // One step, as an upload that is due.
    step: async (id) => {
      const { version } = w.read(id)
      await claim(w.env, id, version)
      return tick(w.env, id, version)
    },
  }
}
const session = () =>
  new Response(null, { headers: { location: 'https://www.googleapis.com/upload/session' } })
const past = () => ({ due: Date.now() - 1000 })

test('a refused upload counts, so a retry waits for the next Pacific day', async (t) => {
  // 23:30 in California, when it's the next day in UTC already.
  const w = await uploading(t, 1, '2026-07-11T06:30:00Z')
  const post = w.post([['youtube', w.account]])
  w.on(() => Response.json({ error: { code: 400 } }, { status: 400 }))
  const { id } = (await w.send(post, 'youtube', 'E1')).body
  await w.step(id)
  assert.equal(w.read(id).status, 'failed')
  assert.equal(w.started(), 1)
  assert.deepEqual(w.used(), { '2026-07-10': 1 })
  const retry = (due) =>
    w.call('/jobs/' + id, { action: 'retry', version: w.read(id).version, snapshot: post.draft, due }, 'PATCH')
  const now = await retry()
  assert.equal(now.status, 409)
  assert.match(now.body.error, /after midnight Pacific/)
  assert.equal(w.read(id).status, 'failed')
  // Half an hour later it's another day there, with uploads of its own.
  assert.equal((await retry(Date.now() + 1800000)).status, 200)
  t.mock.timers.tick(1800000)
  w.on(session)
  await w.step(id)
  assert.equal(w.read(id).status, 'uploading')
  assert.ok(w.read(id).checkpoint.session)
  assert.equal(w.started(), 2)
  assert.deepEqual(w.used(), { '2026-07-10': 1, '2026-07-11': 1 })
})
test('a creator who retries what YouTube refuses leaves uploads for the others', async (t) => {
  const w = await uploading(t, uploads)
  const post = w.post([['youtube', w.account]])
  w.on(() => Response.json({ error: { code: 400 } }, { status: 400 }))
  const { id } = (await w.send(post, 'youtube', 'E1')).body
  const retry = (due) =>
    w.call('/jobs/' + id, { action: 'retry', version: w.read(id).version, snapshot: post.draft, due }, 'PATCH')
  for (let i = 1; i < failures; i++) {
    await w.step(id)
    assert.equal((await retry()).status, 200, 'Retry ' + i)
  }
  await w.step(id)
  const over = await retry()
  assert.equal(over.status, 409)
  assert.match(over.body.error, /failed today/)
  assert.equal(w.started(), failures)
  assert.ok(failures + daily.youtube < uploads)
  // Tomorrow has failures of its own.
  assert.equal((await retry(Date.now() + day)).status, 200)
})
test('checking a post again can’t use up what everyone may read', async (t) => {
  const w = await uploading(t, uploads)
  w.on(() => seen('private'))
  const id = w.job({ ...past(), checkpoint: { video: 'v' } })
  const again = () => w.call('/jobs/' + id, { action: 'resume', version: w.read(id).version }, 'PATCH')
  for (let i = 1; i < rechecks; i++) {
    await w.step(id)
    assert.equal((await again()).status, 200, 'Check ' + i)
  }
  await w.step(id)
  const over = await again()
  assert.equal(over.status, 409)
  assert.match(over.body.error, /too often today/)
  assert.equal(w.read(id).status, 'attention')
  assert.equal(w.calls.length, rechecks)
  t.mock.timers.tick(day)
  assert.equal((await again()).status, 200)
})
test('two uploads at once can’t both take the project’s last one', async (t) => {
  const w = await uploading(t, 3)
  w.user('v')
  await w.connect('v', 'youtube', 'E2')
  w.db.exec("INSERT INTO youtube_uploads VALUES('2026-07-10',2)")
  w.on(session)
  const ids = [w.job(past()), w.job({ ...past(), owner: 'v', external: 'E2' })]
  await Promise.all(ids.map(w.step))
  const jobs = ids.map(w.read)
  assert.deepEqual(jobs.map((j) => j.status).sort(), ['failed', 'uploading'])
  const lost = jobs.find((j) => j.status === 'failed')
  assert.match(lost.reason, /all creators together\. Nothing was uploaded\. Retry after midnight Pacific/)
  assert.deepEqual(lost.checkpoint, {})
  assert.equal(w.started(), 1)
  assert.deepEqual(w.used(), { '2026-07-10': 3 })
})
const outages = {
  503: () => Response.json({}, { status: 503 }),
  'a lost connection': () => {
    throw Error('Connection lost')
  },
}
const minute = 60000
// Runs a job to its end like finish, with the clock moving as it waits.
async function through(t, w, id) {
  const waits = []
  const step = {
    do: async (name, fn) => fn(),
    sleep: async (name, ms) => {
      waits.push(ms)
      t.mock.timers.tick(ms)
    },
    sleepUntil: async () => {},
  }
  const { version } = w.read(id)
  await run(w.env, { payload: { id, version, due: 0 }, timestamp: new Date() }, step)
  return waits
}
test('an outage takes three of the project’s 100 uploads from a post, not all', async (t) => {
  for (const [name, outage] of Object.entries(outages)) {
    const w = await uploading(t, 100)
    const post = w.post([['youtube', w.account]])
    w.on(outage)
    const { id } = (await w.send(post, 'youtube', 'E1')).body
    assert.deepEqual(await through(t, w, id), [2 * minute, 10 * minute], name)
    const j = w.read(id)
    assert.deepEqual([j.status, j.fix, j.checkpoint], ['failed', null, {}], name)
    assert.match(j.reason, /Nothing was posted, so it’s safe to retry\. Wait at least an hour/)
    assert.equal(w.started(), 3)
    assert.deepEqual(w.used(), { '2026-07-10': 3 })
    // Its creator can retry once YouTube is back, which counts too.
    w.on((u) => (u.pathname === '/upload/youtube/v3/videos' ? session() : Response.json({ id: 'v' })))
    const retry = { action: 'retry', version: j.version, snapshot: post.draft }
    assert.equal((await w.call('/jobs/' + id, retry, 'PATCH')).status, 200)
    await w.step(id)
    assert.deepEqual(Object.keys(w.read(id).checkpoint), ['starts', 'session'])
    await w.step(id)
    assert.equal(w.read(id).checkpoint.video, 'v')
    assert.equal(w.started(), 4)
    assert.deepEqual(w.used(), { '2026-07-10': 4 })
    t.mock.timers.reset()
  }
})
test('an outage on a nearly full day ends with the project’s limit', async (t) => {
  const w = await uploading(t, 2)
  w.on(outages[503])
  const id = w.job(past())
  await through(t, w, id)
  assert.match(w.read(id).reason, /used all the uploads/)
  assert.equal(w.started(), 2)
  assert.deepEqual(w.used(), { '2026-07-10': 2 })
})
test('YouTube’s Retry-After is kept when it is longer, and never cut short', async (t) => {
  const date = (ms) => new Date(Date.parse('2026-07-10T19:00:00Z') + ms).toUTCString()
  for (const [status, after, waits, starts] of [
    [503, '30', [2 * minute, 10 * minute], 3],
    [503, '1800', [30 * minute, 30 * minute], 3],
    [429, '1800', [30 * minute, 30 * minute], 3],
    [503, date(5 * minute), [5 * minute, 10 * minute], 3],
    [503, '7200', [], 1],
    [429, '7200', [], 1],
  ]) {
    const w = await uploading(t, 100)
    w.on(() => Response.json({}, { status, headers: { 'retry-after': after } }))
    const id = w.job(past())
    assert.deepEqual(await through(t, w, id), waits, status + ' ' + after)
    assert.equal(w.read(id).status, 'failed')
    assert.match(w.read(id).reason, /safe to retry/)
    assert.equal(w.started(), starts)
    assert.deepEqual(w.used(), { '2026-07-10': starts })
    t.mock.timers.reset()
  }
})
test('a restarted run keeps the waits and the count of an earlier one', async (t) => {
  const w = await uploading(t, 100)
  w.on(outages[503])
  const id = w.job(past())
  assert.equal(await w.step(id), 2 * minute)
  t.mock.timers.tick(minute)
  assert.equal(await w.step(id), minute)
  assert.equal(w.started(), 1)
  t.mock.timers.tick(minute)
  // Two runs at once send one request.
  await Promise.all([w.step(id), w.step(id)])
  assert.equal(w.started(), 2)
  assert.deepEqual(w.used(), { '2026-07-10': 2 })
  // A crash during the last try, so nothing is known about its answer.
  const crashed = w.job({ ...past(), status: 'uploading', checkpoint: { starts: 3, again: 0 } })
  assert.equal(await w.step(crashed), false)
  assert.equal(w.read(crashed).status, 'failed')
  assert.equal(w.started(), 2)
  assert.deepEqual(w.used(), { '2026-07-10': 2 })
})
test('a lost grant while starting an upload gets new tries after reconnecting', async (t) => {
  const w = await uploading(t, 100)
  w.on(() => Response.json({}, { status: 401 }))
  const id = w.job({ ...past(), status: 'uploading', checkpoint: { starts: 2, again: 0 } })
  await w.step(id)
  const j = w.read(id)
  assert.deepEqual([j.status, j.fix, j.checkpoint], ['attention', 'reconnect', {}])
  assert.deepEqual(w.used(), { '2026-07-10': 1 })
})
test('an upload that has started takes one place, and finishes on a full day', async (t) => {
  const w = await uploading(t, 1)
  let probes = 0
  w.env.MEDIA.get = async () => ({ arrayBuffer: async () => new ArrayBuffer(4) })
  w.on((u, init) => {
    if (u.pathname === '/upload/youtube/v3/videos') return session()
    if (u.pathname === '/youtube/v3/videos') return seen('public')
    // The first look is lost, the next asks for the bytes.
    if (init.headers['Content-Range'] !== 'bytes */4') return Response.json({ id: 'v' })
    return new Response(null, { status: probes++ ? 308 : 503 })
  })
  const id = w.job(past())
  await finish(w, id)
  assert.equal(w.read(id).status, 'published')
  assert.equal(probes, 2)
  assert.equal(w.started(), 1)
  assert.deepEqual(w.used(), { '2026-07-10': 1 })
})
test('demo posts and switched-off publishing take none of the project’s uploads', async (t) => {
  const w = await uploading(t, 1)
  w.env.ALLOW_PUBLISH = 'false'
  const off = w.job(past())
  await finish(w, off)
  assert.equal(w.read(off).status, 'failed')
  w.env.MODE = 'demo'
  const demo = await w.connect('u', 'youtube', 'D1', { mode: 'demo' })
  // A full day in live mode doesn't stop the demo either.
  w.db.exec("INSERT INTO youtube_uploads VALUES('2026-07-10',1)")
  const sent = await w.send(w.post([['youtube', demo]]), 'youtube', 'D1')
  assert.equal(sent.status, 200)
  await finish(w, sent.body.id)
  assert.equal(w.read(sent.body.id).status, 'published')
  assert.deepEqual(w.used(), { '2026-07-10': 1 })
  assert.equal(w.calls.length, 0)
})
test('old upload counts are deleted, and today’s is kept', async (t) => {
  const w = await uploading(t, 5)
  for (const d of ['2026-06-01', '2026-07-02', '2026-07-03', '2026-07-10'])
    w.db.prepare('INSERT INTO youtube_uploads VALUES(?,5)').run(d)
  await retain(w.env)
  assert.deepEqual(w.used(), { '2026-07-03': 5, '2026-07-10': 5 })
})
