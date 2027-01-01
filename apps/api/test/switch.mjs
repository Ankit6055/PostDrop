// A scheduled post that moves to another account.
import test from 'node:test'
import assert from 'node:assert/strict'
import { day, live } from './live.mjs'
import { begin, daily } from '../src/publishing/jobs.ts'

const due = Date.now() + 2 * day
// A post that was scheduled for one channel, and whose draft now names another.
async function swapped(t, extra) {
  const w = live(t)
  const wrong = await w.connect('u', 'youtube', 'wrong')
  const right = await w.connect('u', 'youtube', 'right')
  const reel = await w.connect('u', 'instagram', 'reel')
  const post = w.post([['youtube', wrong]], extra)
  const sent = await w.send(post, 'youtube', 'wrong', { due })
  assert.equal(sent.status, 200, sent.body.error)
  const goTo = (...channels) => {
    post.draft.channels = channels.map(([provider, id]) => ({ provider, id, custom: null }))
    w.db.prepare('UPDATE posts SET draft=? WHERE id=?').run(JSON.stringify(post.draft), post.id)
  }
  goTo(['youtube', right])
  const all = () =>
    w.db.prepare('SELECT * FROM publish_jobs ORDER BY external').all()
  const at = (external) => all().find((j) => j.external === external)
  const change = (from, to, more = {}) =>
    w.call(
      '/jobs/' + at(from).id,
      {
        action: 'switch',
        version: at(from).version,
        to: { provider: 'youtube', external: to },
        snapshot: post.draft,
        due: at(from).due,
        ...more,
      },
      'PATCH',
    )
  return { ...w, ids: { wrong, right, reel }, post, goTo, all, at, change }
}

test('a scheduled post moves to another account with its time, and back', async (t) => {
  const w = await swapped(t)
  const [before] = (await w.call('/jobs', undefined, 'GET')).body
  assert.equal(before.dropped, true)
  assert.equal((await w.change('wrong', 'right')).status, 200)
  assert.deepEqual(
    w.all().map((j) => [j.external, j.status, j.due, j.version]),
    [
      ['right', 'scheduled', due, 1],
      ['wrong', 'canceled', due, 2],
    ],
  )
  assert.equal(w.at('wrong').reason, 'Moved to another account.')
  const jobs = (await w.call('/jobs', undefined, 'GET')).body
  assert.equal(jobs.find((j) => j.external === 'right').dropped, false)
  // What was waiting for the wrong account finds nothing to do.
  assert.equal(await begin(w.env, w.at('wrong').id, 1), false)
  // The canceled one is taken up again, rather than being in the way.
  w.goTo(['youtube', w.ids.wrong])
  assert.equal((await w.change('right', 'wrong')).status, 200)
  assert.deepEqual(
    w.all().map((j) => [j.external, j.status, j.version, j.reason]),
    [
      ['right', 'canceled', 2, 'Moved to another account.'],
      ['wrong', 'scheduled', 3, null],
    ],
  )
})
test('it can move to the other platform, now or at another time', async (t) => {
  const w = await swapped(t)
  w.goTo(['instagram', w.ids.reel])
  const to = { provider: 'instagram', external: 'reel' }
  assert.equal((await w.change('wrong', '', { to, due: due + day })).status, 200)
  assert.deepEqual([w.at('reel').status, w.at('reel').due], ['scheduled', due + day])
  w.goTo(['youtube', w.ids.right])
  assert.equal((await w.change('reel', 'right', { due: undefined })).status, 200)
  assert.ok(w.at('right').due <= Date.now())
})
test('a move that isn’t possible leaves everything as it was', async (t) => {
  const w = await swapped(t)
  const before = w.all()
  const refused = async (status, message, ...args) => {
    const r = await w.change(...args)
    assert.equal(r.status, status, r.body.error)
    assert.match(r.body.error, message)
    assert.deepEqual(w.all(), before)
  }
  await refused(409, /changed meanwhile/, 'wrong', 'right', { version: 7 })
  await refused(400, /already scheduled for that account/, 'wrong', 'wrong')
  await refused(400, /takes over/, 'wrong', 'right', { to: undefined })
  await refused(400, /future start time/, 'wrong', 'right', { due: Date.now() - 1 })
  await refused(409, /another tab/, 'wrong', 'right', { snapshot: { ...w.post.draft, title: 'Other' } })
  const to = { provider: 'instagram', external: 'reel' }
  await refused(400, /Select this account/, 'wrong', '', { to })
  w.env.ALLOW_PUBLISH = 'false'
  await refused(409, /switched off/, 'wrong', 'right')
})
test('it never replaces a post that the other account already has', async (t) => {
  for (const [status, checkpoint] of [
    ['scheduled', '{}'],
    ['published', '{}'],
    ['attention', '{}'],
    ['failed', '{}'],
    ['canceled', '{"video":"v"}'],
  ]) {
    const w = await swapped(t)
    w.job({ post: w.post.id, external: 'right', status, checkpoint: JSON.parse(checkpoint) })
    const before = w.all()
    const r = await w.change('wrong', 'right')
    assert.equal(r.status, 409, status)
    assert.match(r.body.error, /already sent to that account/)
    assert.deepEqual(w.all(), before)
    t.mock.reset()
  }
})
test('a move counts as the same post of the day, and obeys the limits of a new one', async (t) => {
  const w = await swapped(t)
  for (let i = 1; i < daily.youtube; i++) w.job({ due: due + i, external: 'E' + i })
  // The day is full, and this post is one of them.
  assert.equal((await w.change('wrong', 'right')).status, 200)
  for (let i = 0; i < daily.youtube; i++) w.job({ due: due + 9 * day + i, external: 'E' + i })
  w.goTo(['youtube', w.ids.wrong])
  const r = await w.change('right', 'wrong', { due: due + 9 * day })
  assert.equal(r.status, 409)
  assert.match(r.body.error, /posts a day/)
  assert.deepEqual([w.at('right').status, w.at('wrong').status], ['scheduled', 'canceled'])
})
test('a post whose time just came still moves or updates, but not once it started', async (t) => {
  const w = await swapped(t)
  const passed = Date.now() - 500
  w.db.prepare('UPDATE publish_jobs SET due=?').run(passed)
  assert.equal((await w.change('wrong', 'right')).status, 200)
  const { id, version } = w.at('right')
  const edit = { action: 'edit', version, due: passed, snapshot: w.post.draft }
  assert.equal((await w.call('/jobs/' + id, edit, 'PATCH')).status, 200)
  assert.equal(await begin(w.env, id, version + 1), true)
  w.goTo(['youtube', w.ids.wrong])
  assert.equal((await w.change('right', 'wrong')).status, 409)
  assert.deepEqual([w.at('right').status, w.at('wrong').status], ['uploading', 'canceled'])
})
test('of two moves at once, one wins', async (t) => {
  const w = await swapped(t)
  const more = await w.connect('u', 'youtube', 'third')
  w.goTo(['youtube', w.ids.right], ['youtube', more])
  const both = await Promise.all([w.change('wrong', 'right'), w.change('wrong', 'third')])
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409])
  assert.equal(w.all().filter((j) => j.status === 'scheduled').length, 1)
})
