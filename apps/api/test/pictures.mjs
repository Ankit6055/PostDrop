import test from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { database } from './d1.mjs'
import { seal } from '../src/accounts/accounts.ts'
import { pictureRoutes } from '../src/accounts/pictures.ts'

const day = 86400000
async function world(t, reply) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-24T20:00:00Z') })
  const { db, DB } = database()
  db.exec('PRAGMA foreign_keys=ON')
  const env = { DB, MODE: 'live', IG_VERSION: 'v27.0', TOKEN_KEY: btoa('t'.repeat(32)) }
  db.exec(`INSERT INTO user(id,name,email) VALUES('u','U','u@example.org'),('v','V','v@example.org')`)
  for (const [id, p, owner] of [
    ['ig', 'instagram', 'u'],
    ['yt', 'youtube', 'u'],
    ['other', 'youtube', 'v'],
  ])
    db.prepare(
      "INSERT INTO connected_accounts(id,owner,updated,provider,mode,external,label,secret,expires) VALUES(?,?,?,?,'live',?,'L',?,?)",
    ).run(id, owner, Date.now(), p, 'X' + id, await seal(env, p + 'X' + id, { access: 'token' }), Date.now() + 50 * day)
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer token')
    calls.push(String(url))
    return world.reply(String(url))
  })
  world.reply = reply
  t.mock.method(console, 'error', () => {})
  const app = new Hono()
  app.use(async (c, next) => {
    c.set('user', { id: 'u' })
    await next()
  })
  pictureRoutes(app)
  const get = async () => {
    const r = await app.request('/api/pictures', {}, env)
    assert.equal(r.status, 200)
    return r.json()
  }
  return { db, env, calls, get }
}
const both = (url) =>
  url.startsWith('https://graph.facebook.com/')
    ? Response.json({ id: 'Xig', profile_picture_url: 'https://scontent.cdninstagram.com/a.jpg' })
    : Response.json({ items: [{ snippet: { thumbnails: { default: { url: 'https://yt3.ggpht.com/b' } } } }] })
const pictures = { ig: 'https://scontent.cdninstagram.com/a.jpg', yt: 'https://yt3.ggpht.com/b' }

test('each account’s picture is asked for once a day, and only one’s own', async (t) => {
  const w = await world(t, both)
  assert.deepEqual(await w.get(), pictures)
  assert.deepEqual(await w.get(), pictures)
  assert.equal(w.calls.length, 2)
  assert.ok(w.calls.some((u) => u.endsWith('/v27.0/Xig?fields=profile_picture_url')))
  assert.ok(w.calls.some((u) => u.endsWith('/channels?part=snippet&id=Xyt')))
  t.mock.timers.tick(day + 1)
  await w.get()
  assert.equal(w.calls.length, 4)
  // It goes with the account.
  w.db.exec("DELETE FROM connected_accounts WHERE id='yt'")
  assert.equal(w.db.prepare('SELECT count(*) n FROM account_insights').get().n, 1)
})
test('a failure keeps the last picture, and an account can have none', async (t) => {
  const w = await world(t, both)
  await w.get()
  t.mock.timers.tick(day + 1)
  world.reply = (url) =>
    url.includes('googleapis') ? new Response('', { status: 500 }) : Response.json({ id: 'Xig' })
  assert.deepEqual(await w.get(), { yt: pictures.yt })
  // Only a real link is passed on, and lost access isn't asked about.
  t.mock.timers.tick(day + 1)
  w.db.exec("UPDATE connected_accounts SET problem='reconnect' WHERE id='yt'")
  w.calls.length = 0
  world.reply = () => Response.json({ profile_picture_url: 'javascript:alert(1)' })
  assert.deepEqual(await w.get(), { yt: pictures.yt })
  assert.equal(w.calls.length, 1)
  w.env.MODE = 'demo'
  assert.deepEqual(await w.get(), {})
})
test('a platform that fails is left alone for an hour, and nobody asks without limit', async (t) => {
  const w = await world(t, () => new Response('', { status: 500 }))
  assert.deepEqual(await w.get(), {})
  await w.get()
  assert.equal(w.calls.length, 2)
  world.reply = both
  t.mock.timers.tick(3600001)
  const keys = []
  let success = false
  w.env.LIMITER = { limit: async ({ key }) => (keys.push(key), { success }) }
  assert.deepEqual(await w.get(), {})
  assert.equal(w.calls.length, 2)
  success = true
  assert.deepEqual(await w.get(), pictures)
  // What is kept needs no permission.
  await w.get()
  assert.deepEqual(keys, ['insights u', 'insights u'])
  // Only YouTube's answers come out of a budget that everyone shares.
  assert.equal(w.db.prepare('SELECT sum(used) n FROM youtube_quota').get().n, 2)
})
