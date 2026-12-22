import { setup, until } from './publish.mjs'
import { api } from './media.mjs'
import { creator, request } from './session.mjs'
import { recover } from '../src/dispatch.ts'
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
