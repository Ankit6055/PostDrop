import test from 'node:test'
import assert from 'node:assert/strict'
import { setup, until } from './publish.mjs'
import { api, draft } from './media.mjs'
import { creator, request } from './session.mjs'
const remove = (post, cookie) =>
  request('/posts/' + post, cookie, undefined, 'DELETE')
async function gone(id, cookie) {
  for (let i = 0; i < 40; i++) {
    if ((await request('/media/' + id, cookie)).status === 404) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.fail('Video still available')
}
test('delete a draft with its video, for its owner only and for good', async () => {
  const { cookie, post, job } = await setup()
  const { snapshot } = job('youtube')
  assert.equal((await remove(post, (await creator()).cookie)).status, 404)
  assert.equal((await api('/posts', cookie)).length, 1)
  assert.equal((await remove(post, cookie)).status, 200)
  assert.deepEqual(await api('/posts', cookie), [])
  assert.equal((await request('/posts/' + post, cookie)).status, 404)
  await gone(snapshot.original, cookie)
  assert.equal((await remove(post, cookie)).status, 404)
  // A stale tab can neither restore nor publish it.
  const path = '/posts/' + post
  assert.ok((await request(path, cookie, snapshot, 'PUT')).status >= 400)
  assert.equal((await request('/jobs', cookie, job('youtube'))).status, 404)
})
test('scheduled posts block deletion, history survives it', async () => {
  const { cookie, post, job } = await setup()
  const due = Date.now() + 3600000
  const yt = await api('/jobs', cookie, { ...job('youtube'), due })
  await api('/jobs', cookie, job('instagram'))
  assert.equal((await remove(post, cookie)).status, 409)
  await until(cookie, (r) => r.some((j) => j.status === 'published'))
  assert.equal((await remove(post, cookie)).status, 409)
  const cancel = { action: 'cancel', version: 1 }
  await api('/jobs/' + yt.id, cookie, cancel, 'PATCH')
  assert.equal((await remove(post, cookie)).status, 200)
  const rows = await api('/jobs', cookie)
  assert.deepEqual(rows.map((j) => j.status).sort(), ['canceled', 'published'])
  assert.ok(rows.every((j) => j.gone))
  await gone(job('youtube').snapshot.original, cookie)
  const retry = { action: 'retry', version: 2, snapshot: job('youtube').snapshot }
  assert.equal(
    (await request('/jobs/' + yt.id, cookie, retry, 'PATCH')).status,
    404,
  )
})
test('a video another draft uses survives', async () => {
  const { cookie, post, job } = await setup()
  const { original } = job('youtube').snapshot
  await api('/posts/' + crypto.randomUUID(), cookie, draft(original), 'PUT')
  assert.equal((await remove(post, cookie)).status, 200)
  await new Promise((resolve) => setTimeout(resolve, 1000))
  assert.equal((await request('/media/' + original, cookie)).status, 200)
})
test('deleting and scheduling at once never leaves a job without a draft', async () => {
  const { cookie, post, job } = await setup()
  const due = Date.now() + 3600000
  const [a, b] = await Promise.all([
    remove(post, cookie),
    request('/jobs', cookie, { ...job('youtube'), due }),
  ])
  assert.notEqual(a.ok, b.ok, a.status + ' ' + b.status)
})
