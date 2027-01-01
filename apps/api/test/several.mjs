import test from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { database } from './d1.mjs'
import { accountRoutes } from '../src/accounts/accounts.ts'
import { api } from './media.mjs'
import { setup, until } from './publish.mjs'
import { connect, disconnect } from './accounts.mjs'
import { request } from './session.mjs'

const hour = 3600000
// Two YouTube channels, the second with its own title.
async function pair() {
  const s = await setup()
  const second = await connect(s.cookie, 'youtube')
  const { snapshot } = s.job('youtube')
  snapshot.channels.push({
    provider: 'youtube',
    id: second.id,
    custom: {
      title: 'Second title',
      description: '',
      privacy: 'unlisted',
      audience: 'kids',
    },
  })
  const save = () => api('/posts/' + s.post, s.cookie, snapshot, 'PUT')
  await save()
  const to = (account, extra) => ({
    ...s.job('youtube'),
    external: account.external,
    snapshot,
    ...extra,
  })
  return { ...s, first: s.accounts[1], second, snapshot, save, to }
}
test('one post reaches several channels, each once, with its own text and outcome', async () => {
  const { cookie, first, second, to } = await pair()
  const send = (body) => api('/jobs', cookie, body)
  const failing = to(first, { simulateFailure: true })
  const [a, b, again] = await Promise.all([
    send(failing),
    send(to(second)),
    send(to(second)),
  ])
  assert.notEqual(a.id, b.id)
  assert.equal(b.id, again.id)
  const rows = await until(
    cookie,
    (r) =>
      r.some((j) => j.status === 'failed') &&
      r.some((j) => j.status === 'published'),
  )
  assert.equal(rows.length, 2)
  const by = (id) => rows.find((j) => j.id === id)
  assert.equal(by(a.id).title, 'Test')
  assert.equal(by(a.id).status, 'failed')
  assert.equal(by(b.id).title, 'Second title')
  assert.equal(by(b.id).label, second.label)
  await api(
    '/jobs/' + a.id,
    cookie,
    { action: 'retry', version: 1, snapshot: to(first).snapshot },
    'PATCH',
  )
  await until(cookie, (r) => r.every((j) => j.status === 'published'))
})
test('posts can be asked for by platform and by account', async () => {
  const { cookie, first, second, job, accounts, to } = await pair()
  const due = Date.now() + hour
  const other = await setup()
  for (const body of [{ ...job('instagram'), snapshot: to(first).snapshot }, to(first), to(second)])
    await api('/jobs', cookie, { ...body, due })
  const shown = async (query, who = cookie) =>
    (await api('/jobs?' + query, who)).map((j) => j.label).sort()
  const [ig, a, b] = [accounts[0], first, second].map((x) => x.label)
  assert.deepEqual(await shown(''), [ig, a, b].sort())
  assert.deepEqual(await shown('in='), [ig, a, b].sort())
  assert.deepEqual(await shown('in=youtube'), [a, b].sort())
  assert.deepEqual(await shown('in=' + second.id), [b])
  assert.deepEqual(await shown('in=instagram,' + first.id), [ig, a].sort())
  assert.deepEqual(await shown(`in=youtube&from=${due}&to=${due + 1}`), [a, b].sort())
  assert.deepEqual(await shown(`in=youtube&from=${due + 1}&to=${due + 2}`), [])
  assert.deepEqual(await shown("in=nobody,'),"), [])
  assert.deepEqual(await shown('in=' + second.id, other.cookie), [])
  // What it posted before still counts as the platform's, but as nobody's.
  await disconnect(cookie, second)
  assert.deepEqual(await shown('in=youtube'), [a, b].sort())
  assert.deepEqual(await shown('in=' + second.id), [])
})
test('a channel must be selected, complete and connected', async () => {
  const { cookie, first, second, snapshot, save, to } = await pair()
  const post = (account) => request('/jobs', cookie, to(account))
  snapshot.channels.at(-1).custom.title = ' '
  await save()
  assert.equal((await post(second)).status, 400)
  snapshot.channels = snapshot.channels.filter((c) => c.id !== first.id)
  await save()
  assert.equal((await post(first)).status, 400)
  await disconnect(cookie, second)
  assert.equal((await post(second)).status, 409)
  assert.deepEqual(await api('/jobs', cookie), [])
})
test('drafts refuse repeated channels and text for the wrong platform', async () => {
  const { cookie, post, first, snapshot } = await pair()
  const put = (channels) =>
    request('/posts/' + post, cookie, { ...snapshot, channels }, 'PUT')
  const c = { provider: 'youtube', id: first.id, custom: null }
  assert.equal((await put([c, c])).status, 400)
  assert.equal((await put([{ ...c, custom: { caption: 'x' } }])).status, 400)
  const { channels, ...old } = snapshot
  assert.equal(
    (await request('/posts/' + post, cookie, old, 'PUT')).status,
    200,
  )
  assert.deepEqual((await api('/posts/' + post, cookie)).draft.channels, [])
})
test('disconnecting one channel leaves the other’s schedule alone', async () => {
  const { cookie, first, second, to } = await pair()
  const due = Date.now() + 2500
  const a = await api('/jobs', cookie, to(first, { due }))
  const b = await api('/jobs', cookie, to(second, { due }))
  await disconnect(cookie, first)
  const rows = await until(cookie, (r) =>
    r.every((j) => ['attention', 'published'].includes(j.status)),
  )
  assert.equal(rows.find((j) => j.id === a.id).status, 'attention')
  assert.equal(rows.find((j) => j.id === b.id).status, 'published')
})
test('edits mark only the scheduled channels they change', async () => {
  const { cookie, first, second, snapshot, save, to } = await pair()
  const due = Date.now() + hour
  const a = await api('/jobs', cookie, to(first, { due }))
  const b = await api('/jobs', cookie, to(second, { due }))
  const outdated = async () =>
    (await api('/jobs', cookie)).filter((j) => j.outdated).map((j) => j.id)
  snapshot.caption = 'Only Instagram uses this'
  await save()
  assert.deepEqual(await outdated(), [])
  snapshot.title = 'New shared title'
  await save()
  assert.deepEqual(await outdated(), [a.id])
  snapshot.channels.at(-1).custom.title = 'New second title'
  await save()
  assert.deepEqual((await outdated()).sort(), [a.id, b.id].sort())
  const edit = { action: 'edit', version: 1, snapshot, due }
  await api('/jobs/' + a.id, cookie, edit, 'PATCH')
  assert.deepEqual(await outdated(), [b.id])
  const rows = await api('/jobs', cookie)
  assert.ok(!JSON.stringify(rows).includes('metadata'))
})

// Live sign-in against a mocked Instagram.
function live(t) {
  const { db, DB } = database()
  db.exec(`INSERT INTO user(id,name,email) VALUES('u','U','u@example.org')`)
  const env = {
    DB,
    MODE: 'live',
    IG_CLIENT_ID: 'fixture',
    IG_CLIENT_SECRET: 'dummy',
    IG_CONFIG_ID: 'config',
    IG_VERSION: 'v27.0',
    TOKEN_KEY: btoa('t'.repeat(32)),
    BETTER_AUTH_URL: 'https://example.org',
  }
  let who = 'a'
  t.mock.method(globalThis, 'fetch', async (url) =>
    Response.json(
      url.includes('/oauth/access_token')
        ? { access_token: 'long' }
        : url.includes('/debug_token?')
          ? {
              data: {
                is_valid: true,
                expires_at: 0,
                scopes: [
                  'instagram_basic',
                  'instagram_content_publish',
                  'instagram_manage_insights',
                ],
              },
            }
          : {
              data: [who].flat().map((x) => ({ id: 'id-' + x, username: x })),
            },
    ),
  )
  const app = new Hono()
  app.onError((e, c) =>
    c.json({ error: e.message }, e instanceof HTTPException ? e.status : 500),
  )
  app.use(async (c, next) => {
    c.set('user', { id: 'u' })
    c.set('session', { id: 's' })
    await next()
  })
  accountRoutes(app)
  const call = async (path, body, method = 'POST') =>
    (
      await app.request(
        path,
        method === 'GET' ? {} : { method, body: JSON.stringify(body) },
        env,
      )
    ).json()
  return {
    db,
    call,
    accounts: () => call('/api/accounts', null, 'GET'),
    confirm: (id) => call('/api/confirm', { id }),
    async consent(name, account) {
      who = name
      const { url } = await call('/api/connect/instagram', { account })
      const consent = new URL(url)
      // Otherwise Meta silently reuses the account signed in there.
      assert.equal(consent.searchParams.get('prompt'), 'login')
      assert.equal(consent.searchParams.get('config_id'), 'config')
      // Without this, Meta finishes in a small window of its own.
      assert.equal(consent.searchParams.get('display'), 'popup')
      // The configuration names the permissions, and Meta wants no others.
      assert.equal(consent.searchParams.has('scope'), false)
      const state = consent.searchParams.get('state')
      const r = await app.request(
        '/api/connect/instagram/callback?code=c&state=' + state,
        {},
        env,
      )
      assert.equal(r.headers.get('location'), '/#connections')
      return (await this.accounts()).pending[0]
    },
  }
}
test('renewing with the wrong account adds it and never replaces the other', async (t) => {
  const w = live(t)
  await w.confirm((await w.consent('a')).id)
  const [a] = (await w.accounts()).accounts
  w.db.exec("UPDATE connected_accounts SET problem='reconnect'")
  const wrong = await w.consent('b', a.id)
  assert.equal(wrong.account, a.id)
  assert.equal(wrong.label, '@b')
  await w.confirm(wrong.id)
  let { accounts } = await w.accounts()
  assert.deepEqual(
    accounts.map((x) => [x.label, x.problem]),
    [
      ['@a', 'reconnect'],
      ['@b', null],
    ],
  )
  await w.confirm((await w.consent('a', a.id)).id)
  ;({ accounts } = await w.accounts())
  assert.equal(accounts.length, 2)
  assert.equal(accounts[0].id, a.id)
  assert.equal(accounts[0].problem, null)
  assert.equal(accounts[0].insights, true)
})
test('one consent for several accounts asks about each, the meant one first', async (t) => {
  const w = live(t)
  await w.confirm((await w.consent('b')).id)
  const [b] = (await w.accounts()).accounts
  const first = await w.consent(['a', 'b', 'c'], b.id)
  assert.deepEqual([first.label, first.account], ['@b', b.id])
  const { pending } = await w.accounts()
  assert.deepEqual(
    pending.map((x) => [x.label, x.account]).sort(),
    [['@a', null], ['@b', b.id], ['@c', null]],
  )
  // Declining one leaves the others.
  await w.call('/api/confirm/' + pending.find((x) => x.label === '@c').id, {}, 'DELETE')
  await w.confirm(first.id)
  await w.confirm(pending.find((x) => x.label === '@a').id)
  const after = await w.accounts()
  assert.deepEqual(after.accounts.map((x) => x.label), ['@a', '@b'])
  assert.equal(after.accounts[1].id, b.id)
  assert.deepEqual(after.pending, [])
})
test('a platform without keys is coming soon, and can’t be connected', async (t) => {
  const w = live(t)
  const { soon } = await w.call('/api/accounts', null, 'GET')
  assert.deepEqual(soon, ['youtube', 'linkedin'])
  const refused = await w.call('/api/connect/youtube', {})
  assert.deepEqual(refused, { error: 'YouTube is coming soon.' })
  assert.match((await w.call('/api/connect/instagram', {})).url, /^https:\/\/www\.facebook\.com\/dialog\/oauth\?/)
})
