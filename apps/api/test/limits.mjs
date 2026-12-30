import test from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { database } from './d1.mjs'
import { mediaRoutes, most } from '../src/media/media.ts'
import { cleanup } from '../src/media/cleanup.ts'
import { live, text } from './live.mjs'
import { video } from './video.mjs'

const mb = 1024 ** 2
const day = 86400000
// The upload routes over an in-memory bucket, as configured on the live site.
function world(extra = {}) {
  const { db, DB } = database()
  db.exec(
    "INSERT INTO user(id,name,email) VALUES('u','U','u@example.org'),('v','V','v@example.org'),('w','W','w@example.org'),('x','X','x@example.org'),('y','Y','y@example.org')",
  )
  const bucket = { objects: new Map(), aborted: [], down: false, stuck: false }
  const env = {
    DB,
    MODE: 'demo',
    BETTER_AUTH_URL: 'https://example.org',
    R2_ACCOUNT_ID: 'x',
    R2_ACCESS_KEY_ID: 'x',
    R2_SECRET_ACCESS_KEY: 'x',
    MEDIA: {
      createMultipartUpload: async (id) => ({
        uploadId: 'up-' + id,
        abort: async () => bucket.aborted.push(id),
      }),
      resumeMultipartUpload: (id) => ({
        abort: async () => {
          if (bucket.stuck) throw Error('The upload does not exist')
          bucket.aborted.push(id)
        },
        complete: async () => bucket.objects.get(id),
      }),
      head: async (id) => bucket.objects.get(id) ?? null,
      delete: async (id) => bucket.objects.delete(id),
      get: async (id, { range }) => {
        if (bucket.down) throw Error('Storage is down')
        const { bytes } = bucket.objects.get(id)
        return {
          arrayBuffer: async () =>
            new Uint8Array(
              bytes.subarray(range.offset, range.offset + range.length),
            ).buffer,
        }
      },
    },
    ...extra,
  }
  const app = new Hono()
  app.onError((e, c) =>
    c.json({ error: e.message }, e instanceof HTTPException ? e.status : 500),
  )
  app.use(async (c, next) => {
    c.set('user', { id: c.req.header('x-user') ?? 'u' })
    await next()
  })
  mediaRoutes(app)
  const call = async (path, body = {}, user = 'u') => {
    const r = await app.request(
      '/api' + path,
      {
        method: 'POST',
        headers: { 'x-user': user },
        body: JSON.stringify(body),
      },
      env,
    )
    return { status: r.status, ...(await r.json()) }
  }
  let n = 0
  const start = (size, user, print) =>
    call(
      '/uploads',
      {
        name: 'a.mp4',
        size,
        fingerprint: print ?? String(++n).padStart(64, '0'),
      },
      user,
    )
  const row = (id) =>
    db.prepare('SELECT * FROM media_assets WHERE id=?').get(id)
  return { db, env, bucket, call, start, row }
}
test('the public demo limits files, creators and everyone, even with signing keys', async () => {
  const { start, bucket, db } = world()
  const big = await start(64 * mb + 1)
  assert.equal(big.status, 400)
  assert.match(big.error, /up to 64 MB/)
  const made = await Promise.all(
    Array.from({ length: 5 }, () => start(64 * mb)),
  )
  assert.equal(made.filter((r) => r.status === 200).length, 4)
  const over = made.find((r) => r.status !== 200)
  assert.equal(over.status, 409)
  assert.match(over.error, /256 MB of storage/)
  assert.equal(bucket.aborted.length, 1)
  // Someone else still has room, until the demo is full.
  for (const user of ['v', 'w', 'x'])
    for (let i = 0; i < 4; i++)
      assert.equal((await start(64 * mb, user)).status, 200)
  const full = await start(1, 'y')
  assert.equal(full.status, 503)
  assert.match(full.error, /Demo storage is full/)
  db.exec("UPDATE media_assets SET status='removed' WHERE owner='u'")
  assert.equal((await start(64 * mb)).status, 200)
})
test('live mode allows large files with a limit per creator', async () => {
  const { start } = world({ MODE: 'live' })
  for (let i = 0; i < 5; i++) assert.equal((await start(4096 * mb)).status, 200)
  assert.match((await start(1)).error, /20 GB of storage/)
  assert.equal((await start(4096 * mb, 'v')).status, 200)
})
test('unfinished uploads expire in a day, and repeating a part doesn’t renew them', async () => {
  const w = world()
  const { id } = await w.start(5)
  const ack = () => w.call(`/uploads/${id}/ack`, { part: 1, etag: 'e' })
  await ack()
  const old = Date.now() - day - 1000
  w.db.prepare('UPDATE media_assets SET updated=?').run(old)
  await ack()
  assert.equal(w.row(id).updated, old)
  const fresh = await w.start(5)
  await cleanup(w.env)
  assert.equal(w.row(id).status, 'removed')
  assert.equal(w.row(fresh.id).status, 'uploading')
})
test('an upload that can’t be aborted anymore is still cleared', async (t) => {
  t.mock.method(console, 'error', () => {})
  const w = world()
  const { id } = await w.start(5)
  w.db.exec('UPDATE media_assets SET updated=0')
  w.bucket.stuck = true
  await cleanup(w.env)
  assert.equal(w.row(id).status, 'removed')
})
test('a storage failure keeps the upload open, a bad file is removed soon', async (t) => {
  t.mock.method(console, 'error', () => {})
  const w = world()
  const put = async (bytes, print) => {
    const { id } = await w.start(bytes.length, 'u', print)
    w.bucket.objects.set(id, { size: bytes.length, bytes })
    await w.call(`/uploads/${id}/ack`, { part: 1, etag: 'e' })
    return id
  }
  const print = 'a'.repeat(64)
  const id = await put(video(), print)
  w.bucket.down = true
  assert.equal((await w.call(`/uploads/${id}/finish`)).status, 503)
  assert.equal(w.row(id).status, 'uploading')
  w.bucket.down = false
  assert.equal((await w.call(`/uploads/${id}/finish`)).width, 180)
  // The answer above may get lost, so the same file finds the stored video.
  const again = await w.start(w.row(id).size, 'u', print)
  assert.equal(again.id, id)
  assert.equal(again.parts[1], 'e')
  assert.notEqual((await w.start(w.row(id).size, 'v', print)).id, id)
  const bad = await put(Buffer.from('not a video'))
  assert.match((await w.call(`/uploads/${bad}/finish`)).error, /can’t be read/)
  assert.equal(w.row(bad).status, 'invalid')
  await cleanup(w.env)
  assert.equal(w.row(bad).status, 'removed')
  assert.equal(w.row(id).status, 'ready')
})
test('a creator can’t fill the database with files', async () => {
  const w = world({ MODE: 'live' })
  const add = w.db.prepare(
    "INSERT INTO media_assets(id,owner,updated,name,size,upload,fingerprint,status) VALUES(?,'u',0,'v',1,'x','f','ready')",
  )
  for (let i = 1; i < most.files; i++) add.run('a' + i)
  const last = await Promise.all([w.start(1), w.start(1)])
  assert.deepEqual(last.map((r) => r.status).sort(), [200, 409])
  assert.match(last.find((r) => r.status === 409).error, /too many files/)
  assert.equal(w.bucket.aborted.length, 1)
  assert.equal((await w.start(1, 'v')).status, 200)
  w.db.exec("UPDATE media_assets SET status='removed' WHERE id='a1'")
  assert.equal((await w.start(1)).status, 200)
})
test('a creator can’t fill the database with drafts', async (t) => {
  const w = live(t)
  const save = (id, extra) => w.call('/posts/' + id, { ...text, ...extra }, 'PUT')
  const uuid = () => crypto.randomUUID()
  const [first, second] = [uuid(), uuid()]
  assert.equal((await save(first)).status, 200)
  const fill = (n, draft) => {
    for (let i = 0; i < n; i++)
      w.db.prepare("INSERT INTO posts(id,owner,updated,draft,original) VALUES(?,'u',1,?,?)").run(uuid(), draft, text.original)
  }
  fill(most.drafts - 2, '{}')
  const two = await Promise.all([save(second), save(uuid())])
  assert.deepEqual(two.map((r) => r.status).sort(), [200, 400])
  assert.match(two.find((r) => r.status === 400).body.error, /limit for saved drafts/)
  // One that exists can still be changed, and a deleted one makes room.
  assert.equal((await save(first, { title: 'New' })).status, 200)
  w.db.exec("UPDATE posts SET deleted=1,draft='{}' WHERE draft='{}'")
  assert.equal((await save(uuid())).status, 200)
  // Bytes are counted, and not letters.
  fill(1, 'é'.repeat(most.text / 2 - 1000))
  assert.equal((await save(uuid(), { description: 'é'.repeat(1000) })).status, 400)
  assert.equal((await save(first, { description: 'é'.repeat(1000) })).status, 400)
})
