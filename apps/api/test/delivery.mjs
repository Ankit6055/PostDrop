import test from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { database } from './d1.mjs'
import { claim, daily, jobRoutes, tick } from '../src/publishing/jobs.ts'
import { mediaRoutes } from '../src/media/media.ts'
import { recover } from '../src/publishing/dispatch.ts'
import { run } from '../src/publishing/run.ts'
import {
  access,
  accountRoutes,
  channel,
  exchange,
  seal,
} from '../src/accounts/accounts.ts'
import { inUse } from '../src/media/cleanup.ts'
import { retain } from '../src/accounts/retention.ts'
import { report } from '../src/shared.ts'

const mb = 1024 ** 2
const day = 86400000
const account = '11111111-1111-4111-8111-111111111111'
const video = '22222222-2222-4222-8222-222222222222'
const post = '33333333-3333-4333-8333-333333333333'
const text = {
  original: video,
  alternate: null,
  instagram: true,
  youtube: true,
  caption: 'Hi',
  title: 'Hi',
  description: '',
  privacy: 'private',
  audience: 'general',
}
// One creator with one account, video and draft, against a mocked provider.
async function world(t, provider, { mode = 'live', size = 4 } = {}) {
  const { db, DB } = database()
  const logs = []
  t.mock.method(console, 'error', (line) => logs.push(line))
  const env = {
    DB,
    MODE: mode,
    ALLOW_PUBLISH: 'true',
    TOKEN_KEY: btoa('k'.repeat(32)),
    IG_VERSION: 'v25.0',
    IG_CLIENT_ID: 'id',
    IG_CLIENT_SECRET: 'dummy',
    YT_CLIENT_ID: 'id',
    YT_CLIENT_SECRET: 'dummy',
    BETTER_AUTH_URL: 'https://example.org',
    R2_ACCOUNT_ID: 'x',
    R2_ACCESS_KEY_ID: 'x',
    R2_SECRET_ACCESS_KEY: 'x',
    MEDIA: {
      get: async () => ({ arrayBuffer: async () => new ArrayBuffer(1) }),
    },
    PUBLISH: { create: async () => {} },
  }
  const now = Date.now()
  const draft = {
    ...text,
    channels: [{ provider, id: account, custom: null }],
  }
  db.exec("INSERT INTO user(id,name,email) VALUES('u','U','u@example.org')")
  db.prepare(
    `INSERT INTO media_assets(id,owner,updated,name,size,upload,fingerprint,status,info) VALUES(?,'u',?,'v',?,'x','f','ready','{"measured":2,"width":180,"height":320,"duration":4,"codec":"avc","fps":30,"audio":null}')`,
  ).run(video, now, size)
  db.prepare(
    "INSERT INTO posts(id,owner,updated,draft,original) VALUES(?,'u',1,?,?)",
  ).run(post, JSON.stringify(draft), video)
  const secret = await seal(env, provider + 'E1', {
    access: 'secret-token',
    refresh: 'r',
  })
  db.prepare(
    "INSERT INTO connected_accounts(id,owner,updated,provider,mode,external,label,secret,expires) VALUES(?,'u',?,?,?,'E1','L',?,?)",
  ).run(account, now, provider, mode, secret, now + 40 * day)
  const add = (extra = {}) => {
    const j = {
      id: 'j',
      status: 'processing',
      checkpoint: {},
      due: now - 1000,
      tries: 0,
      post,
      ...extra,
    }
    db.prepare(
      `INSERT INTO publish_jobs(id,owner,updated,post,asset,provider,mode,external,label,metadata,status,checkpoint,due,tries)
 VALUES(?,'u',?,?,?,?,?,'E1','L',?,?,?,?,?)`,
    ).run(
      j.id,
      now,
      j.post,
      video,
      provider,
      mode,
      JSON.stringify(text),
      j.status,
      JSON.stringify(j.checkpoint),
      j.due,
      j.tries,
    )
  }
  const job = (id = 'j') => {
    const j = db.prepare('SELECT * FROM publish_jobs WHERE id=?').get(id)
    return j && { ...j, checkpoint: JSON.parse(j.checkpoint) }
  }
  const app = new Hono()
  app.onError((e, c) =>
    c.json({ error: e.message }, e instanceof HTTPException ? e.status : 500),
  )
  app.use(async (c, next) => {
    c.set('user', { id: 'u' })
    c.set('session', { id: 's' })
    await next()
  })
  jobRoutes(app)
  mediaRoutes(app)
  accountRoutes(app)
  const call = async (path, body, method = 'POST') => {
    const r = await app.request(
      '/api' + path,
      method === 'GET' ? {} : { method, body: JSON.stringify(body) },
      env,
      { waitUntil() {}, passThroughOnException() {} },
    )
    return {
      status: r.status,
      body: await r.json().catch(() => null),
      to: r.headers.get('location'),
    }
  }
  const send = (extra) =>
    call('/jobs', {
      post,
      provider,
      external: 'E1',
      confirm: true,
      snapshot: draft,
      ...extra,
    })
  const patch = (action, extra) =>
    call(
      '/jobs/j',
      { action, version: job().version, snapshot: draft, ...extra },
      'PATCH',
    )
  const calls = []
  let answer = () => Response.json({})
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = new URL(url)
    calls.push([u.pathname, init])
    return answer(u, init)
  })
  return {
    db,
    env,
    draft,
    logs,
    add,
    job,
    call,
    send,
    patch,
    calls,
    on: (fn) => (answer = fn),
    tick: () => tick(env, 'j', job().version),
  }
}
const refuse = (status, error) => Response.json({ error }, { status })

test('nothing publishes early, and a run that wakes early waits', async (t) => {
  const w = await world(t, 'instagram', { mode: 'demo' })
  const due = Date.now() + 60000
  w.add({ status: 'scheduled', due })
  assert.equal(await claim(w.env, 'j', 1), null)
  assert.equal(w.job().status, 'scheduled')
  const slept = []
  const step = {
    sleepUntil: async () => {},
    do: async (name, fn) => fn(),
    sleep: async (name, ms) => {
      slept.push(name)
      if (!name.startsWith('too early')) return
      assert.ok(ms > 50000 && ms <= 60000)
      w.db.exec('UPDATE publish_jobs SET due=0')
    },
  }
  await run(
    w.env,
    { payload: { id: 'j', version: 1, due }, timestamp: new Date() },
    step,
  )
  assert.equal(slept[0], 'too early 0')
  assert.equal(w.job().status, 'published')
  // An outdated version has nothing to do.
  await run(
    w.env,
    { payload: { id: 'j', version: 9, due: 0 }, timestamp: new Date() },
    step,
  )
})
test('a finished run whose job is still open is started again', async (t) => {
  const w = await world(t, 'instagram')
  w.add({ status: 'scheduled', due: 1 })
  w.db.exec('UPDATE publish_jobs SET updated=0')
  let restarts = 0
  w.env.PUBLISH = {
    create: async () => {
      throw Error('exists')
    },
    get: async () => ({
      status: async () => ({ status: 'complete' }),
      restart: async () => restarts++,
    }),
  }
  await recover(w.env)
  assert.equal(restarts, 1)
})
test('Instagram refusals are clear, unclear answers wait, nothing is sent twice', async (t) => {
  const w = await world(t, 'instagram')
  let publish,
    state = 'FINISHED'
  w.on((u) =>
    u.pathname.endsWith('/media_publish')
      ? publish()
      : Response.json({ status_code: state }),
  )
  const sends = () =>
    w.calls.filter(([p]) => p.endsWith('/media_publish')).length
  const reset = () => {
    w.db.exec('DELETE FROM publish_attempts; DELETE FROM publish_jobs')
    w.add({ checkpoint: { container: 'c' } })
    w.calls.length = 0
  }
  reset()
  publish = () => refuse(400, { code: 9 })
  await w.tick()
  assert.equal(w.job().status, 'failed')
  assert.match(w.job().reason, /daily posting limit/)
  assert.equal(w.job().checkpoint.sending, undefined)

  reset()
  publish = () => refuse(400, { code: 4 })
  await w.tick()
  assert.equal(w.job().status, 'processing')
  publish = () => refuse(400, { code: 190 })
  await w.tick()
  assert.equal(w.job().fix, 'reconnect')
  assert.equal(sends(), 2)

  reset()
  publish = () => refuse(503)
  await w.tick()
  await w.tick()
  assert.equal(w.job().status, 'processing')
  assert.equal(sends(), 1)
  w.db
    .prepare(
      "UPDATE publish_jobs SET checkpoint=json_set(checkpoint,'$.sending',?)",
    )
    .run(Date.now() - 400000)
  await w.tick()
  assert.equal(w.job().status, 'attention')
  // Checking again only looks. It never publishes a second time.
  w.on(() => Response.json({ status_code: state }))
  assert.equal((await w.patch('resume')).status, 200)
  assert.equal((await w.patch('edit')).status, 409)
  state = 'PUBLISHED'
  await claim(w.env, 'j', 2)
  await w.tick()
  assert.equal(w.job().status, 'published')
  assert.equal(sends(), 1)
})
test('a job that gets nowhere can be retried or resumed, never both', async (t) => {
  for (const [provider, checkpoint, tries, status, fix] of [
    ['instagram', {}, 3, 'failed', null],
    ['instagram', { container: 'c' }, 3, 'attention', 'resume'],
    [
      'instagram',
      { container: 'c', sending: Date.now() },
      3,
      'attention',
      'resume',
    ],
    ['youtube', { video: 'v' }, 38, 'attention', 'resume'],
  ]) {
    const w = await world(t, provider)
    w.on(() => refuse(503))
    w.add({ checkpoint, tries })
    await w.tick()
    assert.equal(w.job().status, 'processing')
    await w.tick()
    assert.deepEqual([w.job().status, w.job().fix], [status, fix])
    // Only changes are recorded, not every check.
    assert.equal(
      w.db.prepare('SELECT count(*) n FROM publish_attempts').get().n,
      1,
    )
    assert.equal((await w.patch(fix ? 'retry' : 'resume')).status, 409)
    assert.equal((await w.patch(fix ?? 'retry')).status, 200)
  }
})
test('a video that is out never looks failed for its thumbnail', async (t) => {
  const quota = { errors: [{ reason: 'quotaExceeded' }] }
  let state, poll, set
  const cases = {
    'the quota runs out': () => (poll = () => refuse(403, quota)),
    'an outage at the very end': (w) => {
      w.db.exec('UPDATE publish_jobs SET tries=37')
      state = 'succeeded'
      set = () => refuse(503)
    },
    'the account is disconnected': (w) =>
      w.db.exec('DELETE FROM connected_accounts'),
    'publishing is switched off': (w) => (w.env.ALLOW_PUBLISH = 'false'),
    'storage is down': (w) => {
      state = 'succeeded'
      w.env.MEDIA.get = async () => {
        throw Error('R2 down')
      }
    },
    'access is revoked': () => {
      state = 'succeeded'
      set = () => refuse(401)
    },
  }
  for (const [name, happen] of Object.entries(cases)) {
    const w = await world(t, 'youtube')
    state = 'processing'
    poll = () =>
      Response.json({
        items: [
          {
            status: { uploadStatus: 'processed' },
            processingDetails: { processingStatus: state },
          },
        ],
      })
    set = () => Response.json({})
    w.on((u) => (u.pathname.endsWith('/thumbnails/set') ? set() : poll()))
    w.add({ checkpoint: { video: 'v' } })
    const thumbnail = { id: 'still', frame: null }
    w.db
      .prepare('UPDATE publish_jobs SET metadata=?,started=?')
      .run(JSON.stringify({ ...text, thumbnail }), Date.now())
    await w.tick()
    assert.equal(w.job().status, 'processing', name)
    happen(w)
    let steps = 0
    while (w.job().status === 'processing' && steps < 500) {
      await w.tick()
      steps++
    }
    const { status, link, reason, fix } = w.job()
    assert.deepEqual([status, fix], ['published', null], name)
    assert.match(link, /watch\?v=v$/, name)
    assert.match(reason, /thumbnail couldn’t be added/, name)
    // Images that can't be read or sent are given up on after some tries.
    if (state === 'succeeded') assert.ok(steps < 80, name)
    // Waiting doesn't use up the quota that every creator shares.
    assert.ok(w.calls.length <= 41, name)
    // Its account is still told to reconnect.
    if (name === 'access is revoked')
      assert.equal(
        w.db.prepare('SELECT problem FROM connected_accounts').get().problem,
        'reconnect',
      )
  }
})
test('a resumed post tries its thumbnail again after a lost connection', async (t) => {
  const w = await world(t, 'youtube')
  let sent = 0
  w.on((u) => {
    if (!u.pathname.endsWith('/thumbnails/set'))
      return Response.json({ items: [{ status: { uploadStatus: 'processed' } }] })
    if (!sent++) throw Error('Connection lost')
    return Response.json({})
  })
  // Resuming starts a job over, with the video it already has.
  w.add({ status: 'uploading', checkpoint: { video: 'v' } })
  w.db
    .prepare('UPDATE publish_jobs SET metadata=?')
    .run(JSON.stringify({ ...text, thumbnail: { id: 'still', frame: null } }))
  for (let i = 0; i < 7; i++) await w.tick()
  assert.deepEqual([w.job().status, w.job().reason, sent], ['published', null, 2])
})
test('switching publishing off leaves unsent posts retryable', async (t) => {
  const w = await world(t, 'youtube')
  w.env.ALLOW_PUBLISH = 'false'
  w.add()
  await w.tick()
  assert.equal(w.job().status, 'failed')
  assert.match(w.job().reason, /switched off/)
  assert.equal(w.calls.length, 0)
})
test('the studio knows beforehand when nothing can be published', async (t) => {
  const w = await world(t, 'youtube')
  const paused = async () =>
    (await w.call('/accounts', undefined, 'GET')).body.paused
  assert.equal(await paused(), false)
  w.env.ALLOW_PUBLISH = 'false'
  assert.equal(await paused(), true)
  const refused = await w.send()
  assert.equal(refused.status, 409)
  assert.match(refused.body.error, /switched off/)
  w.env.MODE = 'demo'
  assert.equal(await paused(), false)
})

test('a large YouTube video moves several chunks a step and never times out on progress', async (t) => {
  const size = 40 * mb
  const w = await world(t, 'youtube', { size })
  let got = 0
  w.on((u, init) => {
    const range = init.headers['Content-Range'].match(/(\d+)-(\d+)/)
    if (range) got = Number(range[2]) + 1
    if (got === size) return Response.json({ id: 'v' })
    return new Response(null, {
      status: 308,
      headers: got ? { range: 'bytes=0-' + (got - 1) } : {},
    })
  })
  const session = await seal(w.env, 'j', 'https://www.googleapis.com/upload/x')
  w.add({ status: 'uploading', checkpoint: { session }, tries: 39 })
  await w.tick()
  assert.equal(got, 32 * mb)
  assert.equal(w.job().status, 'uploading')
  assert.equal(w.job().tries, 0)
  assert.equal(w.job().checkpoint.last, false)
  await w.tick()
  assert.equal(w.job().checkpoint.video, 'v')
})
test('the list says how much of a video is sent, and never where to', async (t) => {
  const w = await world(t, 'youtube', { size: 40 * mb })
  const again = Date.now() + 60000
  w.add({ status: 'uploading', checkpoint: { starts: 1, again } })
  const list = async () => (await w.call('/jobs', undefined, 'GET')).body[0]
  let j = await list()
  assert.deepEqual([j.uploaded, j.again], [null, again])
  const at = (checkpoint, status = 'uploading') =>
    w.db
      .prepare('UPDATE publish_jobs SET checkpoint=?,status=?')
      .run(JSON.stringify(checkpoint), status)
  at({ session: 'secret-address', at: 0 })
  assert.equal((await list()).uploaded, 0)
  at({ session: 'secret-address', at: 16 * mb + 1 })
  j = await list()
  assert.deepEqual([j.uploaded, j.again], [40, null])
  assert.ok(!JSON.stringify(j).includes('secret-address'))
  // What an attempt that stopped had sent is no progress.
  at({ session: 'secret-address', at: 16 * mb }, 'attention')
  assert.equal((await list()).uploaded, null)
})

test('an expired YouTube upload restarts only when it can’t have finished', async (t) => {
  for (const [last, status] of [
    [false, 'uploading'],
    [true, 'attention'],
  ]) {
    const w = await world(t, 'youtube')
    w.on(() => refuse(404))
    const session = await seal(
      w.env,
      'j',
      'https://www.googleapis.com/upload/x',
    )
    w.add({ status: 'uploading', checkpoint: { session, last } })
    await w.tick()
    assert.equal(w.job().status, status)
    assert.equal('session' in w.job().checkpoint, last)
  }
})
test('YouTube’s upload limit is named', async (t) => {
  const w = await world(t, 'youtube')
  w.on(() => refuse(400, { errors: [{ reason: 'uploadLimitExceeded' }] }))
  w.add({ status: 'uploading' })
  await w.tick()
  assert.match(w.job().reason, /This channel’s daily YouTube upload limit/)
})
test('a different request for the same post is refused, a repeated one isn’t', async (t) => {
  const w = await world(t, 'youtube')
  const due = Date.now() + 3600000
  const first = await w.send({ due })
  assert.equal(first.status, 200)
  assert.deepEqual((await w.send({ due })).body, first.body)
  assert.equal((await w.send({ due: due + 1000 })).status, 409)
  assert.equal((await w.send()).status, 409)
  w.db.exec("UPDATE publish_jobs SET status='canceled'")
  assert.equal((await w.send({ due })).status, 409)
})
test('a post that has begun can’t be moved', async (t) => {
  for (const [checkpoint, status] of [
    [{}, 200],
    [{ session: 's' }, 409],
  ]) {
    const w = await world(t, 'youtube')
    const due = Date.now() + 3600000
    w.add({ status: 'scheduled', due, checkpoint })
    const { id } = w.job()
    const move = { action: 'move', version: 1, due: due + 1000 }
    const r = await w.call('/jobs/' + id, move, 'PATCH')
    assert.equal(r.status, status, JSON.stringify(r.body))
    assert.equal(w.job().due, status === 200 ? due + 1000 : due)
  }
})
test('publishing needs the draft as it was confirmed', async (t) => {
  const w = await world(t, 'youtube')
  const stale = { ...w.draft, title: 'Older' }
  assert.match((await w.send({ snapshot: stale })).body.error, /draft was changed/)
  assert.equal(w.job(), undefined)
})
test('each creator has a daily number of posts per platform', async (t) => {
  const w = await world(t, 'youtube')
  const start = Math.ceil(Date.now() / day) * day + day
  const add = w.db.prepare(
    "INSERT INTO posts(id,owner,updated,draft,original) VALUES(?,'u',0,'{}',?)",
  )
  for (let i = 0; i < daily.youtube; i++) {
    add.run('p' + i, video)
    w.add({ id: 'j' + i, post: 'p' + i, status: 'scheduled', due: start + i })
  }
  const over = await w.send({ due: start + 5000 })
  assert.equal(over.status, 409)
  assert.match(over.body.error, /up to 20 YouTube posts a day/)
  assert.equal((await w.send({ due: start + day })).status, 200)
})
test('a draft changed elsewhere is never overwritten', async (t) => {
  const w = await world(t, 'youtube')
  const put = (base, title) =>
    w.call(`/posts/${post}?base=${base}`, { ...w.draft, title }, 'PUT')
  const { body } = await w.call('/posts/' + post, null, 'GET')
  assert.equal(body.updated, 1)
  const mine = await put(1, 'Mine')
  assert.equal(mine.status, 200)
  assert.equal((await put(1, 'Other tab')).status, 409)
  assert.equal((await put(0, 'Copied tab')).status, 409)
  // A repeated save whose answer was lost.
  assert.equal((await put(1, 'Mine')).status, 200)
  assert.equal(
    (await w.call('/posts/' + post, null, 'GET')).body.draft.title,
    'Mine',
  )
})
test('failed connections come back with their reason, never as raw errors', async (t) => {
  const w = await world(t, 'instagram')
  const back = async (query, prepare = true) => {
    const { body } = await w.call('/connect/instagram', {})
    const state = new URL(body.url).searchParams.get('state')
    return (
      await w.call(
        `/connect/instagram/callback?${query}${prepare ? '&state=' + state : ''}`,
        null,
        'GET',
      )
    ).to
  }
  const to = (code) => `/?connection=${code}#connections`
  assert.equal(await back('code=c', false), to('expired'))
  assert.equal(await back('error=access_denied'), to('denied'))
  w.on(() => refuse(503))
  assert.equal(await back('code=c'), to('unavailable'))
  w.on(() => refuse(400))
  assert.equal(await back('code=c'), to('permissions'))
  let type = 'PERSONAL'
  w.on((u) =>
    Response.json(
      u.pathname.endsWith('/me')
        ? { account_type: type, user_id: '1', username: 'a' }
        : {
            access_token: 't',
            expires_in: 5,
            permissions:
              'instagram_business_basic,instagram_business_content_publish',
          },
    ),
  )
  assert.equal(await back('code=c'), to('personal'))
  assert.equal(
    w.db
      .prepare("SELECT count(*) n FROM oauth_grants WHERE stage='preview'")
      .get().n,
    0,
  )
  type = 'BUSINESS'
  await exchange(w.env, 'instagram', 'c')
})
test('a Google sign-in must have exactly one channel', async (t) => {
  const item = { id: 'c', snippet: { title: 'C' } }
  let items
  t.mock.method(globalThis, 'fetch', async () => Response.json({ items }))
  for (items of [undefined, [], [item, item]])
    await assert.rejects(channel('t'), { code: 'channel' })
  items = [item]
  assert.equal((await channel('t')).external, 'c')
})
test('YouTube access is renewed before it runs out', async (t) => {
  const w = await world(t, 'youtube')
  w.on(() => Response.json({ access_token: 'new', expires_in: 3600 }))
  const get = (expires) => {
    const a = w.db.prepare('SELECT * FROM connected_accounts').get()
    return access(w.env, { ...a, expires: Date.now() + expires })
  }
  assert.equal(await get(180000), 'secret-token')
  assert.equal(await get(60000), 'new')
})
test('Instagram access is extended before it ends, a refusal changes nothing', async (t) => {
  const w = await world(t, 'instagram')
  const read = () => w.db.prepare('SELECT * FROM connected_accounts').get()
  await retain(w.env)
  assert.equal(w.calls.length, 0)
  const soon = Date.now() + 20 * day
  w.db.prepare('UPDATE connected_accounts SET expires=?').run(soon)
  w.on(() => refuse(400, { code: 190 }))
  await retain(w.env)
  assert.equal(w.calls[0][0], '/refresh_access_token')
  assert.deepEqual([read().expires, read().problem], [soon, null])
  // Not again within the hour.
  await retain(w.env)
  assert.equal(w.calls.length, 1)
  w.db.exec('UPDATE connected_accounts SET attempted=NULL')
  w.on(() => Response.json({ access_token: 'long', expires_in: 60 * 86400 }))
  await retain(w.env)
  assert.ok(read().expires > Date.now() + 59 * day)
  assert.equal(await access(w.env, read()), 'long')
  assert.doesNotMatch(w.logs.join(), /secret-token|refresh_access_token/)
})
test('channels that keep failing don’t block the others', async (t) => {
  const w = await world(t, 'youtube')
  const add = w.db.prepare(
    "INSERT INTO connected_accounts(id,owner,updated,provider,mode,external,label,secret,expires,checked) VALUES(?,'u',0,'youtube','live',?,'Old',?,?,?)",
  )
  const old = Date.now() - 8 * day
  for (let i = 0; i < 6; i++) {
    const secret = await seal(w.env, 'youtubeC' + i, {
      access: 'C' + i,
      refresh: 'r',
    })
    // The last one is the least overdue, so it used to wait for the rest.
    add.run('c' + i, 'C' + i, secret, Date.now() + day, old + i)
  }
  w.on((u, init) => {
    const id = init.headers.Authorization.slice(7)
    return id === 'C5'
      ? Response.json({ items: [{ id, snippet: { title: 'New' } }] })
      : refuse(500)
  })
  await retain(w.env)
  await retain(w.env)
  assert.equal(
    w.db.prepare("SELECT label FROM connected_accounts WHERE id='c5'").get()
      .label,
    'New ',
  )
})
test('problems are logged without tokens, addresses or text', async (t) => {
  const w = await world(t, 'instagram')
  w.on(() => {
    throw Error(
      'failed https://example.org/x?access_token=abc ' + 'Z'.repeat(40),
    )
  })
  w.add()
  await w.tick()
  assert.equal(w.job().status, 'processing')
  assert.equal(w.logs.length, 1)
  const log = JSON.parse(w.logs[0])
  assert.equal(log.where, 'publish')
  assert.equal(log.job, 'j')
  assert.match(log.error, /failed \[url\] \[redacted\]/)
  report('x', 'plain')
  assert.equal(JSON.parse(w.logs[1]).error, 'plain')
})
test('frequent lookups use an index', () => {
  const { db } = database()
  const plan = (sql) =>
    db
      .prepare('EXPLAIN QUERY PLAN ' + sql)
      .all()
      .map((r) => r.detail)
      .join()
  for (const [sql, index] of [
    [
      "SELECT * FROM publish_jobs WHERE owner='u' AND mode='live' ORDER BY updated",
      'job_owner',
    ],
    ["SELECT 1 FROM publish_jobs WHERE post='p'", 'job_post'],
    ["SELECT 1 FROM publish_jobs WHERE asset='a'", 'job_asset'],
    [
      "SELECT 1 FROM posts WHERE deleted IS NULL AND (original='a' OR alternate='a')",
      'post_alternate',
    ],
    [
      "SELECT id FROM media_assets a WHERE a.updated<5 AND a.status!='removed' ORDER BY a.updated LIMIT 10",
      'stored_assets',
    ],
    [inUse, 'stored_assets'],
  ])
    assert.match(plan(sql), new RegExp(index))
})
