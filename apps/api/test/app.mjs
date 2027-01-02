// The whole API as it is deployed, from the sign-in check to the cron, over an
// in-memory database and bucket.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { registerHooks } from 'node:module'
import { SmartRouter } from 'hono/router/smart-router'
import { database } from './d1.mjs'

// Only Workers have this module. The workflow itself is tested in delivery.mjs.
registerHooks({
  resolve: (name, context, next) =>
    name === 'cloudflare:workers'
      ? {
          url: 'data:text/javascript,export class WorkflowEntrypoint{}',
          shortCircuit: true,
        }
      : next(name, context),
})
// Every route the app has, as it adds them. The last one is for pages.
const routes = new Set()
const { add } = SmartRouter.prototype
SmartRouter.prototype.add = function (method, path, handler) {
  if (method !== 'ALL' && !['/*', '/api/auth/*'].includes(path)) routes.add(method + ' ' + path)
  return add.call(this, method, path, handler)
}
const { default: worker } = await import('../src/index.ts')

const origin = 'http://localhost:5173'
const secret = 'fixture-secret-that-is-long-enough-to-use'
const print = 'f'.repeat(64)
const id = Object.fromEntries(
  ['video', 'unfinished', 'image', 'account', 'grant', 'post', 'job', 'theirs', 'memory'].map(
    (name, i) => [name, `${i + 1}`.repeat(8) + '-1111-4111-8111-111111111111'],
  ),
)
const facts =
  '{"measured":2,"width":180,"height":320,"duration":4,"codec":"avc","fps":30,"audio":null}'
const draft = {
  original: id.video,
  alternate: null,
  instagram: false,
  youtube: true,
  caption: '',
  cover: null,
  title: 'Private title',
  description: '',
  privacy: 'private',
  audience: 'general',
  thumbnail: { id: id.image, frame: null },
  channels: [{ provider: 'youtube', id: id.account, custom: null }],
}
// The smallest file that counts as a JPEG, with its size in the header.
const jpeg = new Uint8Array([
  0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 160, 0, 90, 1, 1, 0x11, 0, 0xff, 0xd9,
])
// `owner` has one of everything. `other` has only a video of their own.
function world(t, extra = {}) {
  const { db, DB } = database()
  db.exec('PRAGMA foreign_keys=ON')
  const logs = []
  t.mock.method(console, 'error', (line) => logs.push(line))
  const now = Date.now()
  for (const user of ['owner', 'other']) {
    db.prepare(
      'INSERT INTO user(id,name,email,email_verified) VALUES(?,?,?,1)',
    ).run(user, user, user + '@example.org')
    db.prepare(
      'INSERT INTO session(id,token,user_id,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?)',
    ).run('s-' + user, 'token-' + user, user, now + 86400000, now, now)
  }
  const asset = (key, owner, status, fingerprint) =>
    db
      .prepare(
        "INSERT INTO media_assets(id,owner,updated,name,size,upload,fingerprint,status,info) VALUES(?,?,?,'private.mp4',4,'up',?,?,?)",
      )
      .run(key, owner, now, fingerprint, status, status === 'ready' ? facts : null)
  asset(id.video, 'owner', 'ready', print)
  asset(id.unfinished, 'owner', 'uploading', 'e'.repeat(64))
  asset(id.image, 'owner', 'ready', 'image:x')
  asset(id.theirs, 'other', 'ready', 'd'.repeat(64))
  db.prepare(
    "INSERT INTO connected_accounts(id,owner,updated,provider,mode,external,label,secret,expires) VALUES(?,'owner',?,'youtube','demo','E1','Private channel','x',?)",
  ).run(id.account, now, now + 86400000)
  db.prepare(
    "INSERT INTO oauth_grants(id,owner,session,updated,provider,mode,external,label,secret,expires,stage) VALUES(?,'owner','s-owner',?,'youtube','demo','E2','Private channel 2','x',?,'preview')",
  ).run(id.grant, now, now + 86400000)
  db.prepare(
    "INSERT INTO posts(id,owner,updated,draft,original) VALUES(?,'owner',1,?,?)",
  ).run(id.post, JSON.stringify(draft), id.video)
  db.prepare(
    "INSERT INTO publish_jobs(id,owner,updated,post,asset,provider,mode,external,label,metadata,status,due) VALUES(?,'owner',?,?,?,'youtube','demo','E1','Private channel',?,'scheduled',?)",
  ).run(id.job, now, id.post, id.video, JSON.stringify(draft), now + 3600000)
  db.prepare(
    "INSERT INTO publish_attempts(job,version,at,status,reason) VALUES(?,1,1,'failed','Private reason')",
  ).run(id.job)
  db.prepare("INSERT INTO memories(id,owner,updated,text) VALUES(?,'owner',1,'Private preference')").run(id.memory)
  const stored = new Map([id.video, id.image, id.theirs].map((key) => [key, 'data']))
  const env = {
    DB,
    MODE: 'demo',
    LOCAL_UPLOAD: 'true',
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: secret,
    TRUSTED_ORIGINS: origin,
    PUBLISH: { create: async () => {} },
    MEDIA: {
      head: async (key) => (stored.has(key) ? { size: 4 } : null),
      get: async (key) =>
        stored.has(key) ? { body: stored.get(key), size: 4 } : null,
      put: async (key) => stored.set(key, 'data'),
      delete: async (keys) => [keys].flat().forEach((key) => stored.delete(key)),
      createMultipartUpload: async () => ({ uploadId: 'up', abort: async () => {} }),
      resumeMultipartUpload: () => ({
        uploadPart: async () => ({ etag: 'e' }),
        complete: async () => ({ size: 0 }),
        abort: async () => {},
      }),
    },
    ...extra,
  }
  const cookie = (user) => {
    const token = 'token-' + user
    const signature = createHmac('sha256', secret).update(token).digest('base64')
    return 'better-auth.session_token=' + encodeURIComponent(token + '.' + signature)
  }
  const call = async (user, route, body, headers = {}) => {
    const [method, path] = route.split(' ')
    const raw = body === undefined || body instanceof Uint8Array ? body : JSON.stringify(body)
    const r = await worker.fetch(
      new Request(origin + path, {
        method,
        body: raw,
        redirect: 'manual',
        headers: {
          origin,
          ...(user && { cookie: cookie(user) }),
          ...(raw && { 'content-length': String(raw.length) }),
          ...headers,
        },
      }),
      env,
      { waitUntil() {}, passThroughOnException() {} },
    )
    const text = await r.text()
    let json = null
    try {
      json = JSON.parse(text)
    } catch {
      // Files and redirects aren't JSON.
    }
    return { status: r.status, headers: r.headers, text, json }
  }
  // Everything stored about the owner.
  const owned = () =>
    JSON.stringify([
      stored.has(id.video) && stored.has(id.image),
      db.prepare("SELECT * FROM user WHERE id='owner'").all(),
      ...['media_assets', 'connected_accounts', 'oauth_grants', 'posts', 'publish_jobs', 'memories'].map(
        (table) => db.prepare(`SELECT * FROM ${table} WHERE owner='owner' ORDER BY id`).all(),
      ),
      db.prepare('SELECT * FROM publish_attempts').all(),
    ])
  return { db, env, logs, call, owned, stored }
}

// What each route is asked for, with the IDs of what the owner has. `other` is
// what somebody else gets. For a list that is an answer without the owner's
// data, and for something that is gone either way, one that changes nothing.
const empty = 200
const part = { part: 1 }
const requests = {
  'GET /api/me': { other: empty },
  'DELETE /api/users/:id': { path: '/api/users/owner', other: 404 },
  'POST /api/uploads': {
    body: { name: 'a.mp4', size: 4, fingerprint: print },
    other: empty,
  },
  'POST /api/uploads/:id/sign': { path: `/api/uploads/${id.unfinished}/sign`, body: part, other: 404 },
  'PUT /api/uploads/:id/local/:part': {
    path: `/api/uploads/${id.unfinished}/local/1`,
    body: new Uint8Array(4),
    other: 404,
  },
  'POST /api/uploads/:id/ack': {
    path: `/api/uploads/${id.unfinished}/ack`,
    body: { ...part, etag: 'e' },
    other: 404,
  },
  'POST /api/uploads/:id/finish': { path: `/api/uploads/${id.video}/finish`, body: {}, other: 404 },
  'GET /api/media/:id': { path: '/api/media/' + id.video, other: 404 },
  'POST /api/images': { body: jpeg, other: empty },
  'GET /api/posts': { other: empty },
  'GET /api/posts/:id': { path: '/api/posts/' + id.post, other: 404 },
  'PUT /api/posts/:id': { path: '/api/posts/' + id.post, body: draft, other: 404 },
  'DELETE /api/posts/:id': { path: '/api/posts/' + id.post, other: 404, owner: 409 },
  'GET /api/accounts': { other: empty },
  'GET /api/pictures': { other: empty },
  'POST /api/connect/:provider': { path: '/api/connect/youtube', body: { account: id.account }, other: 404 },
  'GET /api/connect/:provider/callback': {
    path: `/api/connect/youtube/callback?state=${id.grant}&code=x`,
    other: 302,
    owner: 302,
  },
  'POST /api/confirm': { body: { id: id.grant }, other: 409 },
  'DELETE /api/confirm/:id': { path: '/api/confirm/' + id.grant, other: empty },
  'DELETE /api/accounts/:id': { path: '/api/accounts/' + id.account, other: 404 },
  'GET /api/jobs/:id/attempts': { path: `/api/jobs/${id.job}/attempts`, other: empty },
  'GET /api/jobs': { other: empty },
  'POST /api/jobs': {
    body: { post: id.post, provider: 'youtube', external: 'E1', confirm: true, snapshot: draft },
    other: 404,
    // It is scheduled already.
    owner: 409,
  },
  'PATCH /api/jobs/:id': { path: '/api/jobs/' + id.job, body: { version: 1, action: 'cancel' }, other: 404 },
  'GET /api/memories': { other: empty },
  // A memory of one's own, so nothing of the owner changes.
  'POST /api/memories': { body: { text: 'Mine' }, other: empty },
  'PUT /api/memories/:id': { path: '/api/memories/' + id.memory, body: { text: 'Mine' }, other: 404 },
  'DELETE /api/memories/:id': { path: '/api/memories/' + id.memory, other: empty },
  // There is no key here. What it does with one is in assistant.mjs.
  'POST /api/chat': {
    body: { messages: [{ role: 'user', text: 'Hi' }], zone: 'UTC', accounts: [], usual: [], video: null, plan: null, scheduled: false },
    other: 503,
    owner: 503,
  },
  'GET /api/analytics/:id': { path: '/api/analytics/' + id.account, other: 404 },
  'GET /api/analytics/:id/posts': { path: `/api/analytics/${id.account}/posts`, other: 404 },
  'GET /api/analytics/:id/posts/:post': { path: `/api/analytics/${id.account}/posts/v1`, other: 404 },
  'GET /api/analytics/:id/latest': { path: `/api/analytics/${id.account}/latest`, other: 404 },
  // These are only there for Instagram, and this is a channel.
  'GET /api/analytics/:id/audience': { path: `/api/analytics/${id.account}/audience`, other: 404, owner: 400 },
  'GET /api/analytics/:id/stories': { path: `/api/analytics/${id.account}/stories`, other: 404, owner: 400 },
  'GET /api/analytics/:id/days': { path: `/api/analytics/${id.account}/days`, other: 404, owner: 400 },
  'GET /api/videos/:account/:video': { path: `/api/videos/${id.account}/v1`, other: 404 },
  'PUT /api/videos/:account/:video': {
    path: `/api/videos/${id.account}/v1`,
    body: { title: 'T', description: '', tags: [] },
    other: 404,
  },
  'GET /api/videos/:account/:video/comments': { path: `/api/videos/${id.account}/v1/comments`, other: 404 },
  'POST /api/videos/:account/:video/replies': {
    path: `/api/videos/${id.account}/v1/replies`,
    body: { comment: 'c1', text: 'Hi' },
    other: 404,
  },
  'POST /api/videos/:account/:video/moderation': {
    path: `/api/videos/${id.account}/v1/moderation`,
    body: { comment: 'c1', status: 'rejected' },
    other: 404,
  },
  'GET /api/videos/:account/:video/playlists': { path: `/api/videos/${id.account}/v1/playlists`, other: 404 },
  'POST /api/videos/:account/:video/playlists': {
    path: `/api/videos/${id.account}/v1/playlists`,
    body: { playlist: 'PL1' },
    other: 404,
  },
  'GET /api/videos/:account/:video/captions': { path: `/api/videos/${id.account}/v1/captions`, other: 404 },
  'POST /api/videos/:account/:video/captions': {
    path: `/api/videos/${id.account}/v1/captions`,
    body: { language: 'en', text: '1\n00:00:00,000 --> 00:00:01,000\nHi' },
    other: 404,
  },
}
const each = Object.entries(requests).map(([route, r]) => {
  const [method, path] = route.split(' ')
  return { ...r, route: method + ' ' + (r.path ?? path) }
})

test('every route is in the list above, so none goes unchecked', () => {
  assert.deepEqual([...routes].sort(), Object.keys(requests).sort())
})
test('nothing answers without a session', async (t) => {
  const { call, owned } = world(t)
  const before = owned()
  for (const { route, body } of each) {
    const { status, headers, text } = await call('', route, body)
    if (route.includes('callback')) {
      // The browser is sent here, so it gets a page.
      assert.equal(headers.get('location'), '/sign-in?error=session_ended')
      continue
    }
    assert.equal(status, 401, route)
    assert.deepEqual(JSON.parse(text), { error: 'Sign in again' }, route)
  }
  assert.equal(owned(), before)
})
test('another site can’t make a signed-in browser change anything', async (t) => {
  const { call, owned } = world(t)
  const before = owned()
  for (const { route, body } of each) {
    if (route.startsWith('GET ')) continue
    for (const from of ['https://evil.example', 'null', '', origin + '.evil.example']) {
      const { status } = await call('owner', route, body, { origin: from })
      assert.equal(status, 403, `${route} from "${from}"`)
    }
  }
  assert.equal(owned(), before)
  // Nor read an answer.
  for (const from of [origin, 'https://evil.example']) {
    const { headers } = await call('owner', 'GET /api/me', undefined, { origin: from })
    assert.equal(headers.get('access-control-allow-origin'), from === origin ? origin : null)
  }
})
test('nobody reads or changes what someone else has, on any route', async (t) => {
  const { call, owned } = world(t)
  const before = owned()
  for (const { route, body, other } of each) {
    const { status, text } = await call('other', route, body)
    assert.equal(status, other, route + ' ' + text)
    for (const word of ['Private', 'private.mp4', ...Object.values(id).slice(0, -1)])
      assert.ok(!text.includes(word), `${route} shows ${word}`)
    assert.equal(owned(), before, route + ' changed something')
  }
  // Not even with a video of their own.
  const mine = { ...draft, original: id.theirs, thumbnail: null, channels: [] }
  assert.equal((await call('other', 'PUT /api/posts/' + id.post, mine)).status, 404)
  assert.equal(owned(), before)
})
test('the same requests work for the owner', async (t) => {
  // Otherwise the refusals above could have any other reason.
  for (const { route, body, owner = 200 } of each) {
    const { call } = world(t)
    const { status, text } = await call('owner', route, body)
    assert.equal(status, owner, route + ' ' + text)
  }
})
test('a creator’s changes are limited, but not reading or a video’s parts', async (t) => {
  const keys = []
  const { call } = world(t, {
    LIMITER: {
      limit: async ({ key }) => {
        keys.push(key)
        return { success: false }
      },
    },
  })
  const limited = await call('owner', 'POST /api/uploads', {})
  assert.equal(limited.status, 429)
  assert.match(limited.json.error, /Wait a minute/)
  assert.deepEqual(keys, ['owner'])
  for (const [route, body] of [
    ['GET /api/posts'],
    [`POST /api/uploads/${id.unfinished}/sign`, part],
    [`POST /api/uploads/${id.unfinished}/ack`, { ...part, etag: 'e' }],
  ])
    assert.equal((await call('owner', route, body)).status, 200, route)
  assert.equal(keys.length, 1)
})
test('errors say what to do, and never what went wrong inside', async (t) => {
  const w = world(t)
  const zod = await w.call('owner', 'POST /api/connect/tiktok', {})
  assert.deepEqual([zod.status, zod.json.error], [400, 'Check your input and try again'])
  const json = await w.call('owner', 'POST /api/confirm', new TextEncoder().encode('{'))
  assert.equal(json.status, 400)
  assert.equal((await w.call('owner', 'GET /api/nothing')).status, 404)
  // Anything unexpected.
  const { prepare } = w.env.DB
  const token = 'ya29.' + 'a'.repeat(40)
  w.env.DB.prepare = (sql) => {
    if (!sql.includes('from "posts"')) return prepare(sql)
    // As D1 does, when the query runs. The query's own values stay out too.
    return {
      bind: () => ({
        raw: async () => {
          throw Error('no such column: ' + token)
        },
      }),
    }
  }
  w.logs.length = 0
  const broken = await w.call('owner', 'GET /api/posts')
  assert.equal(broken.status, 500)
  assert.deepEqual(broken.json, { error: 'Something went wrong on our side. Try again in a moment.' })
  assert.equal(w.logs.length, 1)
  const log = JSON.parse(w.logs[0])
  assert.deepEqual([log.where, log.method, log.path], ['request', 'GET', '/api/posts'])
  assert.equal(log.error, 'Error: no such column: [redacted]')
})
test('a refusal the page reacts to comes with its code', async (t) => {
  const w = world(t, { MODE: 'live' })
  w.db.exec("UPDATE connected_accounts SET mode='live'")
  const { status, json } = await w.call('owner', 'GET /api/analytics/' + id.account)
  assert.deepEqual([status, json.code], [409, 'statistics'])
})
test('one failing task of the cron doesn’t hold back the others', async (t) => {
  const w = world(t)
  const { prepare } = w.env.DB
  // What each task asks the database for first.
  const tasks = {
    recover: 'SELECT id,version,due FROM publish_jobs',
    cleanup: 'delete from "oauth_grants"',
    revoke: 'delete from "revocations"',
  }
  for (const failing of Object.keys(tasks)) {
    const ran = new Set()
    w.env.DB.prepare = (sql) => {
      for (const [name, start] of Object.entries(tasks))
        if (sql.startsWith(start)) {
          if (name === failing) throw Error('down')
          ran.add(name)
        }
      return prepare(sql)
    }
    w.logs.length = 0
    await worker.scheduled({}, w.env)
    assert.deepEqual([...ran, failing].sort(), Object.keys(tasks).sort())
    assert.deepEqual(w.logs.map((line) => JSON.parse(line).where), [failing])
  }
})
test('signing in is limited by network, before anything is stored', async (t) => {
  const keys = []
  let success = true
  const { call, db } = world(t, {
    GOOGLE_CLIENT_ID: 'id',
    GOOGLE_CLIENT_SECRET: 'secret',
    LIMITER: { limit: async ({ key }) => (keys.push(key), { success }) },
  })
  const begin = (ip) =>
    call(null, 'POST /api/auth/sign-in/social', { provider: 'google', callbackURL: '/' }, { 'content-type': 'application/json', 'cf-connecting-ip': ip })
  const stored = () => db.prepare('SELECT count(*) n FROM verification').get().n
  assert.equal((await begin('192.0.2.1')).status, 200)
  assert.equal(stored(), 1)
  success = false
  const refused = await begin('2001:db8:1:2:3:4:5:6')
  assert.equal(refused.status, 429)
  assert.match(refused.json.message, /Wait a minute/)
  await begin('2001:db8::1')
  assert.equal(stored(), 1)
  // The addresses one customer has count as one.
  assert.deepEqual(keys, ['auth 192.0.2.1', 'auth 2001:db8:1:2', 'auth 2001:db8'])
  assert.equal((await call('owner', 'GET /api/auth/get-session')).status, 200)
  assert.equal(keys.length, 3)
})
test('a failed sign-in ends on PostDrop’s own page', async (t) => {
  const { env } = world(t)
  for (const path of ['error?error=x&error_description=Call+us', 'callback/google?state=wrong&code=c']) {
    const r = await worker.fetch(new Request(origin + '/api/auth/' + path), env, {})
    assert.equal(r.status, 302, path)
    assert.ok(r.headers.get('location').startsWith(origin + '/sign-in?'), path)
  }
})
test('nothing reads a request that is too long', async (t) => {
  const { call } = world(t)
  for (const [user, route, size] of [
    [null, 'POST /api/auth/sign-in/social', 4096],
    ['owner', 'PUT /api/posts/' + id.post, 2 * 1024 ** 2],
  ])
    assert.equal((await call(user, route, { x: 'x'.repeat(size) })).status, 413, route)
  // What a creator can really write fits.
  const own = { title: 't', description: 'd'.repeat(5000), privacy: 'public', audience: 'general', thumbnail: null }
  const channels = Array.from({ length: 50 }, (_, i) => ({
    provider: 'youtube',
    id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'),
    custom: own,
  }))
  assert.equal((await call('owner', 'PUT /api/posts/' + id.post, { ...draft, channels })).status, 200)
})
test('sign-ins that nobody finished are deleted once they expire', async (t) => {
  const { env, db } = world(t)
  const add = db.prepare("INSERT INTO verification(id,identifier,value,expires_at) VALUES(?,'x','x',?)")
  add.run('old', Date.now() - 1000)
  add.run('new', Date.now() + 60000)
  await worker.scheduled({}, env)
  assert.deepEqual(db.prepare('SELECT id FROM verification').all().map((r) => r.id), ['new'])
})
test('a profile photo fits, but only for someone signed in', async (t) => {
  const { call, db } = world(t)
  const json = { 'content-type': 'application/json' }
  const save = (user, length) =>
    call(user, 'POST /api/auth/update-user', { image: 'data:image/jpeg;base64,' + 'A'.repeat(length) }, json)
  assert.equal((await save('owner', 50000)).status, 200)
  assert.equal(db.prepare("SELECT length(image) n FROM user WHERE id='owner'").get().n, 50023)
  assert.equal((await save('owner', 65536)).status, 413)
  assert.equal((await save(null, 50000)).status, 401)
})
test('a page gets the app, and a file that is gone never does', async (t) => {
  const asked = []
  const ASSETS = {
    fetch: async (request) => {
      asked.push(new URL(request.url ?? request).pathname)
      return new Response('the app')
    },
  }
  const { call } = world(t, { ASSETS })
  for (const path of ['/sign-in', '/sign-up/', '/home'])
    assert.equal((await call(null, 'GET ' + path)).text, 'the app', path)
  assert.deepEqual(asked.splice(0), ['/', '/', '/'])
  // Search engines take a page that isn't one for a copy of the home page.
  for (const path of ['/nothing', '/home/nothing', '/what.ever/page']) {
    const { status, headers } = await call(null, 'GET ' + path)
    assert.equal(status, 404, path)
    assert.equal(headers.get('cache-control'), 'no-store', path)
  }
  assert.deepEqual(asked, ['/404', '/404', '/404'])
  // A browser that keeps the page as a script stays blank.
  for (const path of ['/static/index-old.js', '/assets/index-old.css', '/old.webp', '/.env']) {
    const { status, headers, text } = await call(null, 'GET ' + path)
    assert.deepEqual([status, text], [404, 'Not found'], path)
    assert.equal(headers.get('cache-control'), 'no-store')
  }
  assert.equal((await call('owner', 'GET /api/nothing')).status, 404)
  assert.equal((await call(null, 'POST /sign-in', {})).status, 404)
  assert.equal(asked.length, 3)
})
