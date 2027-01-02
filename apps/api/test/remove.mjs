import test from 'node:test'
import assert from 'node:assert/strict'
import { database } from './d1.mjs'
import { db as local } from './identity.mjs'
import { setup, until } from './publish.mjs'
import { api } from './media.mjs'
import { request } from './session.mjs'
import { removeUser } from '../src/accounts/remove.ts'
const tables = [
  'posts',
  'media_assets',
  'publish_jobs',
  'connected_accounts',
  'oauth_grants',
  'memories',
  'assistant_days',
]
const left = (db, id) =>
  tables
    .map((t) => db.prepare(`SELECT count(*) n FROM ${t} WHERE owner=?`).get(id).n)
    .concat(
      db.prepare('SELECT count(*) n FROM session WHERE user_id=?').get(id).n,
      db.prepare('SELECT count(*) n FROM user WHERE id=?').get(id).n,
    )
    .reduce((a, b) => a + b)
test('delete an account with its videos, history and sessions, and no one else’s', async () => {
  const { cookie, job } = await setup()
  const other = await setup()
  const { user } = await api('/me', cookie)
  await api('/jobs', cookie, job('instagram'))
  await until(cookie, (r) => r[0]?.status === 'published')
  const due = Date.now() + 3600000
  await api('/jobs', cookie, { ...job('youtube'), due })
  await api('/memories', cookie, { text: 'Always public' })
  const remove = (c) =>
    request('/users/' + user.id, c, undefined, 'DELETE')
  assert.equal((await remove(other.cookie)).status, 404)
  assert.ok(left(local, user.id) > 5)
  assert.equal((await remove(cookie)).status, 200)
  assert.equal(left(local, user.id), 0)
  assert.equal((await request('/me', cookie)).status, 401)
  assert.equal((await api('/posts', other.cookie)).length, 1)
  const { original } = other.job('youtube').snapshot
  assert.equal((await request('/media/' + original, other.cookie)).status, 200)
})
function world(status) {
  const { db, DB } = database()
  db.exec(`INSERT INTO user(id,name,email) VALUES('u','U','u@example.org'),('v','V','v@example.org');
 INSERT INTO account(id,account_id,provider_id,user_id,updated_at) VALUES('g','1','google','u',0);
 INSERT INTO media_assets(id,owner,updated,name,size,upload,fingerprint,status) VALUES
 ('a','u',0,'v',1,'ua','f','ready'),('b','u',0,'v',1,'ub','f','uploading'),('c','u',0,'v',1,'uc','f','removed'),('d','v',0,'v',1,'ud','f','ready');
 INSERT INTO posts(id,owner,updated,draft,original) VALUES('p','u',0,'{}','a');
 INSERT INTO publish_jobs(id,owner,updated,post,asset,provider,mode,external,label,metadata,status,due)
 VALUES('j','u',0,'p','a','youtube','live','UC1','L','{}','${status}',0);
 INSERT INTO publish_attempts(job,version,at,status) VALUES('j',1,0,'failed');`)
  const log = { deleted: [], aborted: [], fail: false }
  const MEDIA = {
    delete: async (keys) => {
      if (log.fail) throw Error('R2 down')
      log.deleted.push(...keys)
    },
    resumeMultipartUpload: (id) => ({
      abort: async () => {
        log.aborted.push(id)
        throw Error('expired')
      },
    }),
  }
  return { db, e: { DB, MEDIA }, log }
}
test('publishing in progress blocks account deletion without losing anything', async () => {
  const { db, e, log } = world('processing')
  const before = left(db, 'u')
  await assert.rejects(removeUser(e, 'u'), { status: 409 })
  assert.equal(left(db, 'u'), before)
  assert.deepEqual(log.deleted, [])
})
test('a storage failure can be finished by trying again', async () => {
  const { db, e, log } = world('scheduled')
  log.fail = true
  await assert.rejects(removeUser(e, 'u'))
  assert.equal(db.prepare('SELECT count(*) n FROM user').get().n, 2)
  log.fail = false
  await removeUser(e, 'u')
  assert.deepEqual([...new Set(log.deleted)].sort().slice(0, 2), ['a', 'b'])
  assert.ok(!log.deleted.includes('d'))
  assert.ok(log.aborted.includes('b'))
  assert.equal(left(db, 'u'), 0)
  assert.equal(db.prepare('SELECT count(*) n FROM account').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM publish_attempts').get().n, 0)
  assert.equal(left(db, 'v'), 2)
})
test('what an account used today still counts for everyone after it’s gone', async () => {
  const { db, e } = world('scheduled')
  for (const table of ['youtube_quota', 'assistant_days'])
    db.exec(`INSERT INTO ${table}(day,owner,used) VALUES('2026-07-10','u',500),('2026-07-10','v',50),('2026-07-10','',7)`)
  await removeUser(e, 'u')
  await removeUser(e, 'u')
  for (const table of ['youtube_quota', 'assistant_days'])
    assert.deepEqual(
      db.prepare(`SELECT owner,used FROM ${table} ORDER BY owner`).all().map((r) => ({ ...r })),
      [{ owner: '', used: 507 }, { owner: 'v', used: 50 }],
    )
})
test('a post whose channel was erased can be sent to the account now confirmed', async () => {
  const { cookie, job } = await setup()
  const body = job('youtube')
  const due = Date.now() + 3600000
  const { id } = await api('/jobs', cookie, { ...body, due })
  await api('/jobs/' + id, cookie, { action: 'cancel', version: 1 }, 'PATCH')
  local.prepare("UPDATE publish_jobs SET external='',label='' WHERE id=?").run(id)
  const retry = { action: 'retry', version: 2, snapshot: body.snapshot, due }
  // The record can't tell which channel it was for, so it stays as it is.
  assert.equal(
    (await request('/jobs/' + id, cookie, retry, 'PATCH')).status,
    409,
  )
  assert.equal(
    (await request('/jobs', cookie, { ...body, external: 'other' })).status,
    409,
  )
  const next = await api('/jobs', cookie, { ...body, due })
  assert.notEqual(next.id, id)
  const rows = await api('/jobs', cookie)
  assert.equal(rows.length, 2)
  assert.equal(rows.find((j) => j.id === id).status, 'canceled')
  assert.equal(rows.find((j) => j.id === next.id).label, 'Sample channel')
})
