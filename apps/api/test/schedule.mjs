import { setup, until } from './publish.mjs'
import { api } from './media.mjs'
import { creator, request } from './session.mjs'
import { recover } from '../src/publishing/dispatch.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
test('browser-independent scheduled versions, stale edits, owner checks, cancel', async () => {
  const { cookie, job } = await setup()
  const other = await creator()
  const a = job('instagram'),
    b = job('youtube')
  const due = Date.now() + 3000
  const ig = await api('/jobs', cookie, { ...a, due })
  const yt = await api('/jobs', cookie, { ...b, due })
  const edit = {
    action: 'edit',
    version: 1,
    due: due + 4500,
    snapshot: a.snapshot,
  }
  const cancel = { action: 'cancel', version: 1 }
  const path = '/jobs/' + ig.id
  assert.equal((await request(path, other.cookie, cancel, 'PATCH')).status, 404)
  await api(path, cookie, edit, 'PATCH')
  assert.equal((await request(path, cookie, cancel, 'PATCH')).status, 409)
  await api('/jobs/' + yt.id, cookie, cancel, 'PATCH')
  await new Promise((resolve) => setTimeout(resolve, 4200))
  const waiting = await api('/jobs', cookie)
  assert.equal(waiting.find((r) => r.id === ig.id).status, 'scheduled')
  assert.equal(waiting.find((r) => r.id === yt.id).status, 'canceled')
  const rows = await until(cookie, (rows) =>
    rows.some((r) => r.status === 'published'),
  )
  assert.equal(rows.find((r) => r.id === yt.id).status, 'canceled')
  assert.equal(
    (await request(path, cookie, { ...cancel, version: 2 }, 'PATCH')).status,
    409,
  )
})
test('two different start times, no open UI', async () => {
  const { cookie, job } = await setup()
  const now = Date.now()
  for (const [p, delay] of [
    ['youtube', 1500],
    ['instagram', 4000],
  ])
    await api('/jobs', cookie, { ...job(p), due: now + delay })
  const rows = await until(
    cookie,
    (rows) => rows.length === 2 && rows.every((r) => r.status === 'published'),
  )
  assert.ok(rows.every((j) => j.updated >= j.due))
})
test('recover a missed dispatch with the same workflow id', async () => {
  const ids = []
  let ack = false
  const e = {
    DB: {
      prepare: () => ({
        bind: () => ({
          all: async () => ({ results: [{ id: 'a', version: 3, due: 123 }] }),
          run: async () => {
            ack = true
          },
        }),
      }),
    },
    PUBLISH: {
      create: async ({ id }) => {
        ids.push(id)
        if (ids.length === 1) throw Error()
      },
    },
  }
  await recover(e)
  assert.equal(ack, false)
  await recover(e)
  assert.equal(ack, true)
  assert.deepEqual(ids, ['a-v3', 'a-v3'])
})
test('restart a crashed workflow run', async () => {
  let restarts = 0
  const e = {
    DB: {
      prepare: () => ({
        bind: () => ({
          all: async () => ({ results: [{ id: 'a', version: 1, due: 1 }] }),
          run: async () => {},
        }),
      }),
    },
    PUBLISH: {
      create: async () => {
        throw Error('exists')
      },
      get: async () => ({
        status: async () => ({ status: 'errored' }),
        restart: async () => restarts++,
      }),
    },
  }
  await recover(e)
  assert.equal(restarts, 1)
})
test('schedule a canceled destination again', async () => {
  const { cookie, job } = await setup()
  const { id } = await api('/jobs', cookie, {
    ...job('youtube'),
    due: Date.now() + 3600000,
  })
  const path = '/jobs/' + id
  await api(path, cookie, { action: 'cancel', version: 1 }, 'PATCH')
  const again = {
    action: 'retry',
    version: 2,
    snapshot: job('youtube').snapshot,
    due: Date.now() + 1500,
  }
  await api(path, cookie, again, 'PATCH')
  const rows = await until(cookie, (r) => r[0].status === 'published')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].version, 3)
})
test('moving changes only the time, and still guards everything else', async () => {
  const { cookie, job, post } = await setup()
  const other = await creator()
  const hour = 3600000
  const { id } = await api('/jobs', cookie, {
    ...job('youtube'),
    due: Date.now() + hour,
  })
  const path = '/jobs/' + id
  // The draft changes meanwhile. Moving must not publish that text.
  const { snapshot } = job('youtube')
  await api('/posts/' + post, cookie, { ...snapshot, title: 'Later' }, 'PUT')
  const move = { action: 'move', version: 1, due: Date.now() + 5 * hour }
  const send = (body, who = cookie) => request(path, who, body, 'PATCH')
  assert.equal((await send(move, other.cookie)).status, 404)
  assert.equal((await send({ ...move, due: undefined })).status, 400)
  assert.equal((await send({ ...move, due: Date.now() - 1 })).status, 400)
  await api(path, cookie, move, 'PATCH')
  assert.equal((await send(move)).status, 409)
  const [row] = await api('/jobs', cookie)
  assert.deepEqual(
    [row.due, row.version, row.title, row.outdated],
    [move.due, 2, 'Test', true],
  )
  const during = (from, to) => api(`/jobs?from=${from}&to=${to}`, cookie)
  assert.equal((await during(move.due, move.due + 1)).length, 1)
  assert.equal((await during(move.due - hour, move.due)).length, 0)
  for (const query of ['from=1', 'to=1', 'from=a&to=2', 'from=2&to=1'])
    assert.equal((await request('/jobs?' + query, cookie)).status, 400, query)
  // It goes out at the new time.
  await api(path, cookie, { ...move, version: 2, due: Date.now() + 1500 }, 'PATCH')
  const rows = await until(cookie, (r) => r[0].status === 'published')
  assert.equal(rows[0].title, 'Test')
  assert.equal((await send({ ...move, version: 3 })).status, 409)
})
test('options are saved, checked, and mark a scheduled post as outdated', async () => {
  const { cookie, job, post } = await setup()
  const { snapshot } = job('instagram')
  const reel = { trial: '', feed: false, collaborators: ['a.b'], ai: true }
  const save = (body) => request('/posts/' + post, cookie, body, 'PUT')
  for (const collaborators of [['A b'], ['a', 'b', 'c', 'd']])
    assert.equal(
      (await save({ ...snapshot, reel: { ...reel, collaborators } })).status,
      400,
    )
  await api('/jobs', cookie, { ...job('instagram'), due: Date.now() + 3600000 })
  // Options that were tried and taken back change nothing.
  const usual = { trial: '', feed: true, collaborators: [], ai: false }
  assert.equal((await save({ ...snapshot, reel: usual })).status, 200)
  assert.equal((await api('/jobs', cookie))[0].outdated, false)
  const edited = { ...snapshot, reel, caption: '#x '.repeat(31) }
  assert.equal((await save(edited)).status, 200)
  assert.deepEqual((await api('/posts/' + post, cookie)).draft.reel, reel)
  const [row] = await api('/jobs', cookie)
  assert.equal(row.outdated, true)
  const edit = { action: 'edit', version: 1, due: row.due, snapshot: edited }
  const refused = await request('/jobs/' + row.id, cookie, edit, 'PATCH')
  assert.match((await refused.json()).error, /30 hashtags/)
})
