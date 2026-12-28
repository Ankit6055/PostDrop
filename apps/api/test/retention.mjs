import test from 'node:test'
import assert from 'node:assert/strict'
import { database } from './d1.mjs'
import { retain } from '../src/accounts/retention.ts'
import { detach, seal } from '../src/accounts/accounts.ts'
const day = 86400000
async function world(t, { checked = 0, reply = {} } = {}) {
  const { db, DB } = database()
  const e = {
    DB,
    MODE: 'live',
    TOKEN_KEY: btoa('a'.repeat(32)),
    YT_CLIENT_ID: 'id',
    YT_CLIENT_SECRET: 'dummy',
    BETTER_AUTH_URL: 'https://example.org',
  }
  const now = Date.now()
  db.exec(`INSERT INTO user(id,name,email) VALUES('u','U','u@example.org');
 INSERT INTO media_assets(id,owner,updated,name,size,upload,fingerprint,status) VALUES('a','u',0,'v',1,'x','f','ready');`)
  const connect = db.prepare(
    "INSERT INTO connected_accounts(id,owner,updated,provider,mode,external,label,secret,expires,checked) VALUES(?,'u',?,?,'live',?,'Old name',?,0,?)",
  )
  const secret = await seal(e, 'youtubeUC1', { access: 'old', refresh: 'r' })
  connect.run('yt', now - 40 * day, 'youtube', 'UC1', secret, now - checked)
  connect.run('ig', now - 40 * day, 'instagram', 'IG1', 'x', null)
  const add = (id, status, extra = {}) => {
    const j = {
      provider: 'youtube',
      external: 'UC1',
      checkpoint: '{}',
      remote: null,
      mode: 'live',
      ...extra,
    }
    db.prepare(
      "INSERT INTO posts(id,owner,updated,draft,original) VALUES(?,'u',0,'{}','a')",
    ).run('p' + id)
    db.prepare(
      `INSERT INTO publish_jobs(id,owner,updated,post,asset,provider,mode,external,label,metadata,status,checkpoint,remote,link,due)
 VALUES(?,'u',0,?,'a',?,?,?,'Old name','{"title":"Mine"}',?,?,?,?,0)`,
    ).run(id, 'p' + id, j.provider, j.mode, j.external, status, j.checkpoint, j.remote, j.remote && 'https://youtu.be/' + j.remote)
  }
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    const u = new URL(url)
    calls.push(u.pathname)
    const key = u.pathname.split('/').at(-1)
    if (reply[key]) return reply[key](u)
    if (key === 'token')
      return Response.json({ access_token: 'new', expires_in: 3600 })
    if (key === 'channels')
      return Response.json({
        items: [{ id: 'UC1', snippet: { title: 'New name' } }],
      })
    return Response.json({
      items: u.searchParams
        .get('id')
        .split(',')
        .filter((id) => id !== 'lost')
        .map((id) => ({ id })),
    })
  })
  const job = (id) =>
    db.prepare('SELECT * FROM publish_jobs WHERE id=?').get(id)
  const account = (id = 'yt') =>
    db.prepare('SELECT * FROM connected_accounts WHERE id=?').get(id)
  return { db, e, add, calls, job, account, now }
}
test('refresh channel details weekly and forget videos removed from YouTube', async (t) => {
  const w = await world(t, { checked: 8 * day })
  w.add('1', 'published', { remote: 'kept' })
  w.add('2', 'published', { remote: 'lost' })
  await retain(w.e)
  assert.equal(w.account().label, 'New name ')
  assert.ok(w.account().checked >= w.now)
  assert.equal(w.job('1').label, 'New name ')
  assert.equal(w.job('1').link, 'https://youtu.be/kept')
  assert.equal(w.job('2').link, null)
  assert.equal(w.job('2').remote, null)
  const n = w.calls.length
  await retain(w.e)
  assert.equal(w.calls.length, n)
})
test('an outage changes nothing, a refusal asks to reconnect', async (t) => {
  let status = 503
  const w = await world(t, {
    checked: 8 * day,
    reply: { token: () => Response.json({ error: 'invalid_grant' }, { status }) },
  })
  await retain(w.e)
  assert.equal(w.account().problem, null)
  // An hour later.
  w.db.exec('UPDATE connected_accounts SET attempted=NULL')
  status = 400
  await retain(w.e)
  assert.equal(w.account().problem, 'reconnect')
})
test('a quota error is not mistaken for lost access', async (t) => {
  const w = await world(t, {
    checked: 8 * day,
    reply: { channels: () => new Response('{}', { status: 403 }) },
  })
  await retain(w.e)
  assert.equal(w.account().problem, null)
  assert.equal(w.account().label, 'Old name')
})
test('access unconfirmed for three weeks deletes only the YouTube connection', async (t) => {
  const w = await world(t, {
    checked: 22 * day,
    reply: { token: () => Response.json({ error: 'invalid_grant' }, { status: 400 }) },
  })
  w.add('1', 'published', { remote: 'v' })
  await retain(w.e)
  assert.equal(w.account(), undefined)
  assert.ok(w.account('ig'))
  assert.ok(w.job('1').detached >= w.now)
  assert.equal(w.job('1').remote, 'v')
})
test('channel data is erased six days after a disconnect, keeping the record', async (t) => {
  const w = await world(t)
  w.add('pub', 'published', { remote: 'v', checkpoint: '{"video":"v"}' })
  w.add('sch', 'scheduled')
  w.add('att', 'attention', { checkpoint: '{"session":"s"}' })
  w.add('ig', 'published', { provider: 'instagram', external: 'IG0', remote: 'i' })
  w.db.exec("DELETE FROM connected_accounts WHERE id='yt'")
  const mark = (at) => w.db.prepare(detach).run(at)
  mark(w.now - 5 * day)
  await retain(w.e)
  assert.equal(w.job('pub').external, 'UC1')
  w.db.exec('UPDATE publish_jobs SET detached=NULL')
  mark(w.now - 6 * day - 1000)
  await retain(w.e)
  await retain(w.e)
  for (const id of ['pub', 'sch', 'att']) {
    const j = w.job(id)
    assert.deepEqual([j.external, j.label, j.remote, j.link], ['', '', null, null])
    assert.equal(j.metadata, '{"title":"Mine"}')
  }
  assert.equal(w.job('pub').status, 'published')
  assert.equal(w.job('pub').checkpoint, '{}')
  assert.equal(w.job('att').checkpoint, '{"erased":true}')
  assert.equal(w.job('sch').status, 'canceled')
  assert.equal(w.job('sch').version, 2)
  assert.equal(w.job('att').status, 'attention')
  assert.doesNotMatch(w.job('att').reason, /^Reconnect/)
  assert.equal(w.job('ig').remote, 'i')
})
test('several channels are refreshed, detached and erased on their own', async (t) => {
  const w = await world(t)
  const add = w.db.prepare(
    "INSERT INTO connected_accounts(id,owner,updated,provider,mode,external,label,secret,expires) VALUES(?,'u',?,'youtube','live',?,'L','x',0)",
  )
  add.run('yt2', w.now, 'UC2')
  // One post published to three channels, two of them disconnected since.
  for (const [id, external] of [
    ['1', 'UC1'],
    ['2', 'UC2'],
    ['3', 'UC3'],
  ])
    w.add(id, 'published', { remote: 'v', external })
  w.db.exec("UPDATE publish_jobs SET post='p1'; DELETE FROM connected_accounts WHERE id='yt'")
  w.db.prepare(detach).run(w.now - 7 * day)
  await retain(w.e)
  assert.equal(w.job('2').external, 'UC2')
  assert.equal(w.job('2').detached, null)
  for (const id of ['1', '3']) assert.equal(w.job(id).external, '')
})
test('reconnecting the same channel in time keeps everything', async (t) => {
  const w = await world(t)
  w.add('1', 'published', { remote: 'v' })
  w.add('2', 'published', { remote: 'v', external: 'UC0' })
  w.db.prepare('UPDATE publish_jobs SET detached=?').run(w.now - 7 * day)
  w.db.prepare(detach).run(w.now)
  await retain(w.e)
  assert.equal(w.job('1').remote, 'v')
  assert.equal(w.job('1').detached, null)
  assert.equal(w.job('2').remote, null)
})
test('demo mode never touches records', async (t) => {
  const w = await world(t, { checked: 40 * day })
  await retain({ ...w.e, MODE: 'demo' })
  assert.ok(w.account())
  assert.equal(w.calls.length, 0)
})
