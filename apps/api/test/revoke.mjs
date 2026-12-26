import test from 'node:test'
import assert from 'node:assert/strict'
import { day, live } from './live.mjs'
import { removeUser } from '../src/accounts/remove.ts'
import { retain } from '../src/accounts/retention.ts'
import { revoke } from '../src/accounts/revoke.ts'

const google = (reply) => (u) =>
  u.pathname === '/revoke' ? reply(u) : Response.json({})
const sent = (w) =>
  w.calls
    .filter((c) => c.path === '/revoke')
    .map(({ url, init }) => {
      assert.equal(url.href, 'https://oauth2.googleapis.com/revoke')
      assert.equal(init.method, 'POST')
      return init.body.get('token')
    })
const open = (w) => w.db.prepare('SELECT * FROM revocations').all()
const account = (w, id) =>
  w.db.prepare('SELECT * FROM connected_accounts WHERE id=?').get(id)

test('disconnecting a channel ends its access at Google, and only its', async (t) => {
  const w = live(t)
  w.user('v')
  const gone = await w.connect('u', 'youtube', 'E1')
  const sibling = await w.connect('u', 'youtube', 'E2')
  const reel = await w.connect('u', 'instagram', 'I1')
  const stranger = await w.connect('v', 'youtube', 'E3')
  const before = [reel, stranger].map((id) => account(w, id))
  w.on(google(() => new Response(null, { status: 200 })))
  const r = await w.call('/accounts/' + gone, null, 'DELETE')
  assert.deepEqual(r.body, { ok: true, access: 'ended' })
  assert.deepEqual(sent(w), ['refresh-E1'])
  assert.equal(account(w, gone), undefined)
  assert.deepEqual(open(w), [])
  assert.deepEqual([reel, stranger].map((id) => account(w, id)), before)
  // It may have used the same Google account, so it proves its access next.
  assert.equal(account(w, sibling).expires, 0)
  assert.equal(account(w, sibling).problem, null)
})
test('a channel that lost its access too asks to reconnect, others go on', async (t) => {
  for (const [lost, problem] of [[true, 'reconnect'], [false, null]]) {
    const w = live(t)
    const gone = await w.connect('u', 'youtube', 'E1')
    const sibling = await w.connect('u', 'youtube', 'E2')
    w.on((u) =>
      u.pathname === '/token'
        ? lost
          ? Response.json({ error: 'invalid_grant' }, { status: 400 })
          : Response.json({ access_token: 'new', expires_in: 3600 })
        : u.pathname.endsWith('/channels')
          ? Response.json({ items: [{ id: 'E2', snippet: { title: 'Two' } }] })
          : Response.json({}),
    )
    await w.call('/accounts/' + gone, null, 'DELETE')
    await retain(w.env)
    assert.equal(account(w, sibling).problem, problem)
  }
})
test('an outage keeps only an encrypted token, which the cron uses until it works', async (t) => {
  const w = live(t)
  const id = await w.connect('u', 'youtube', 'E1')
  for (const reply of [
    () => new Response(null, { status: 503 }),
    () => {
      throw Error('Connection lost')
    },
    () => Response.json({ error: 'invalid_request' }, { status: 400 }),
  ]) {
    w.on(google(reply))
    if (account(w, id)) {
      const r = await w.call('/accounts/' + id, null, 'DELETE')
      assert.deepEqual([r.status, r.body.access], [200, 'retrying'])
      assert.equal(account(w, id), undefined)
    } else await revoke(w.env)
    assert.equal(open(w).length, 1)
  }
  assert.doesNotMatch(JSON.stringify(open(w)) + w.logs, /refresh-E1|access-E1/)
  // A new consent now would end when the old one does.
  assert.equal((await w.call('/connect/youtube', {})).status, 503)
  assert.equal((await w.call('/connect/instagram', {})).status, 200)
  w.on(google(() => Response.json({ error: 'invalid_token' }, { status: 400 })))
  await revoke(w.env)
  assert.deepEqual(open(w), [])
  assert.equal((await w.call('/connect/youtube', {})).status, 200)
  const n = w.calls.length
  await revoke(w.env)
  assert.equal(w.calls.length, n)
})
test('a consent given while an old one is ending is never used', async (t) => {
  const w = live(t)
  const id = await w.connect('u', 'youtube', 'E1')
  const { url } = (await w.call('/connect/youtube', {})).body
  const state = new URL(url).searchParams.get('state')
  let down = true
  w.on((u) =>
    u.pathname === '/revoke'
      ? new Response(null, { status: down ? 503 : 200 })
      : u.pathname === '/token'
        ? Response.json({
            access_token: 'a',
            refresh_token: 'r',
            expires_in: 3600,
            scope:
              'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
          })
        : Response.json({ items: [{ id: 'E1', snippet: { title: 'One' } }] }),
  )
  await w.call('/accounts/' + id, null, 'DELETE')
  down = false
  const back = await w.call(`/connect/youtube/callback?code=c&state=${state}`, null, 'GET')
  assert.equal(back.to, '/?connection=unavailable#connections')
  assert.deepEqual((await w.call('/accounts', null, 'GET')).body.pending, [])
  assert.deepEqual(open(w), [])
})
test('deleting everything ends every YouTube consent, even after the user is gone', async (t) => {
  const w = live(t)
  await w.connect('u', 'youtube', 'E1')
  await w.connect('u', 'youtube', 'E2')
  await w.connect('u', 'instagram', 'I1')
  const busy = w.job({ status: 'processing' })
  await assert.rejects(removeUser(w.env, 'u'), { status: 409 })
  assert.deepEqual([open(w).length, sent(w).length], [0, 0])
  w.db.prepare("UPDATE publish_jobs SET status='published' WHERE id=?").run(busy)
  w.on(google(() => new Response(null, { status: 503 })))
  await removeUser(w.env, 'u')
  assert.equal(w.db.prepare('SELECT count(*) n FROM user').get().n, 0)
  assert.deepEqual(sent(w).sort(), ['refresh-E1', 'refresh-E2'])
  assert.equal(open(w).length, 2)
  w.on(google(() => new Response(null, { status: 200 })))
  await revoke(w.env)
  assert.deepEqual(open(w), [])
})
test('a token isn’t kept for longer than YouTube allows', async (t) => {
  const w = live(t)
  const id = await w.connect('u', 'youtube', 'E1')
  w.on(google(() => new Response(null, { status: 503 })))
  await w.call('/accounts/' + id, null, 'DELETE')
  w.db.prepare('UPDATE revocations SET created=?').run(Date.now() - 6 * day - 1000)
  await revoke(w.env)
  assert.deepEqual(open(w), [])
  assert.match(w.logs.at(-1), /Gave up/)
})
test('Instagram and demo accounts never reach Google', async (t) => {
  const w = live(t)
  await w.call('/accounts/' + (await w.connect('u', 'instagram', 'I1')), null, 'DELETE')
  w.env.MODE = 'demo'
  await w.call('/accounts/' + (await w.connect('u', 'youtube', 'E1', { mode: 'demo' })), null, 'DELETE')
  assert.deepEqual([w.calls.length, open(w).length], [0, 0])
})
test('whether statistics may be read is a yes or no', async (t) => {
  const w = live(t)
  await w.connect('u', 'youtube', 'E1')
  const insights = async () =>
    (await w.call('/accounts', null, 'GET')).body.accounts[0].insights
  for (const [stored, shown] of [['NULL', false], ['0', false], ['1', true]]) {
    w.db.exec('UPDATE connected_accounts SET insights=' + stored)
    assert.equal(await insights(), shown)
  }
})
