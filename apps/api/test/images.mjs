import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { database } from './d1.mjs'
import { cleanup } from '../src/media/cleanup.ts'
import { imageRoutes, jpegSize, maxImage } from '../src/media/images.ts'
import { jobRoutes } from '../src/publishing/jobs.ts'
import { mediaRoutes } from '../src/media/media.ts'
import { advance } from '../src/publishing/providers.ts'
import { removeUser } from '../src/accounts/remove.ts'

const jpeg = (color = 'red') =>
  execFileSync('ffmpeg', [
    ...['-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=90x160`],
    ...['-frames:v', '1', '-c:v', 'mjpeg', '-f', 'mjpeg', 'pipe:1'],
  ])
const video = '22222222-2222-4222-8222-222222222222'
const account = '11111111-1111-4111-8111-111111111111'
const post = '33333333-3333-4333-8333-333333333333'
const base = {
  original: video,
  alternate: null,
  instagram: true,
  youtube: true,
  caption: '',
  title: 'Hi',
  description: '',
  privacy: 'private',
  audience: 'general',
  channels: [{ provider: 'youtube', id: account, custom: null }],
}
function world(extra = {}) {
  const { db, DB } = database()
  const objects = new Map()
  const env = {
    DB,
    MODE: 'demo',
    BETTER_AUTH_URL: 'https://example.org',
    PUBLISH: { create: async () => {} },
    MEDIA: {
      put: async (id, bytes) => objects.set(id, bytes),
      head: async (id) => objects.get(id) ?? null,
      delete: async (ids) => [ids].flat().forEach((id) => objects.delete(id)),
      get: async (id) =>
        objects.has(id) ? { body: objects.get(id), size: 1 } : null,
      // As R2 does without an upload ID.
      resumeMultipartUpload: () => {
        throw Error('No upload')
      },
      ...extra,
    },
  }
  db.exec(`INSERT INTO user(id,name,email) VALUES('u','U','u@example.org'),('v','V','v@example.org');
 INSERT INTO connected_accounts(id,owner,updated,provider,mode,external,label,secret,expires) VALUES('${account}','u',0,'youtube','demo','E1','L','x',4102444800000);
 INSERT INTO media_assets(id,owner,updated,name,size,upload,fingerprint,status,info) VALUES('${video}','u',0,'v',4,'x','f','ready','{"measured":2,"width":180,"height":320,"duration":4,"codec":"avc","fps":30,"audio":null}')`)
  const app = new Hono()
  app.onError((e, c) =>
    c.json({ error: e.message }, e instanceof HTTPException ? e.status : 500),
  )
  app.use(async (c, next) => {
    c.set('user', { id: c.req.header('x-user') ?? 'u' })
    await next()
  })
  mediaRoutes(app)
  imageRoutes(app)
  jobRoutes(app)
  const raw = (path, method, body, user = 'u', headers) =>
    app.request(
      '/api' + path,
      {
        method,
        body,
        headers: headers ?? {
          'x-user': user,
          ...(body && { 'content-length': String(body.length) }),
        },
      },
      env,
      { waitUntil() {}, passThroughOnException() {} },
    )
  const add = async (bytes, user) => {
    const r = await raw('/images', 'POST', bytes, user)
    return { status: r.status, ...(await r.json()) }
  }
  const call = async (path, body, method = 'POST') => {
    const r = await raw(path, method, body && JSON.stringify(body))
    return { status: r.status, body: await r.json() }
  }
  const save = (d, id = post) => call('/posts/' + id, { ...base, ...d }, 'PUT')
  const status = (id) =>
    db.prepare('SELECT status FROM media_assets WHERE id=?').get(id).status
  const age = () => db.exec('UPDATE media_assets SET updated=0')
  return { db, env, objects, raw, add, call, save, status, age }
}
const image = (id, frame = null) => ({ id, frame })

test('only real JPEG files of a sensible size are stored, once each', async () => {
  const w = world()
  assert.deepEqual(jpegSize(jpeg()), { width: 90, height: 160 })
  const made = await w.add(jpeg())
  assert.equal(made.status, 200)
  assert.equal((await w.add(jpeg())).id, made.id)
  assert.notEqual((await w.add(jpeg(), 'v')).id, made.id)
  for (const bad of [
    Buffer.alloc(0),
    Buffer.from('<svg/>'),
    Buffer.from([0xff, 0xd8, 0xff]),
    Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    jpeg().subarray(0, 30),
    Buffer.concat([jpeg(), Buffer.alloc(maxImage)]),
  ])
    assert.equal((await w.add(bad)).status, 400)
  // Without a stated length, nothing is read.
  const unstated = await w.raw('/images', 'POST', jpeg(), 'u', {})
  assert.equal(unstated.status, 400)
  assert.match((await unstated.json()).error, /smaller image/)
  const shown = await w.raw('/media/' + made.id, 'GET')
  assert.equal(shown.headers.get('content-type'), 'image/jpeg')
  assert.equal(
    (await w.raw('/media/' + made.id, 'GET', undefined, 'v')).status,
    404,
  )
})
test('images count toward storage, and a failed save is cleared', async (t) => {
  t.mock.method(console, 'error', () => {})
  const w = world()
  w.db.exec(`UPDATE media_assets SET size=${256 * 1024 ** 2}`)
  const full = await w.add(jpeg())
  assert.equal(full.status, 409)
  assert.match(full.error, /This image doesn’t fit/)
  const down = world({
    put: async () => {
      throw Error('R2 down')
    },
  })
  assert.equal((await down.add(jpeg())).status, 503)
  await cleanup(down.env)
  assert.equal(
    down.db
      .prepare("SELECT status FROM media_assets WHERE name='cover.jpg'")
      .get().status,
    'removed',
  )
})
test('a draft takes only its owner’s stored images, and only as covers', async () => {
  const w = world()
  const mine = (await w.add(jpeg())).id
  const theirs = (await w.add(jpeg(), 'v')).id
  for (const id of [theirs, video, crypto.randomUUID()]) {
    const r = await w.save({ cover: image(id) })
    assert.equal(r.status, 400)
    assert.match(r.body.error, /Instagram cover .* Choose it again/)
  }
  // Also for a platform that isn't ticked, whose card is closed.
  const hidden = await w.save({ youtube: false, thumbnail: image(theirs) })
  assert.match(hidden.body.error, /YouTube thumbnail .* Choose it again/)
  const { title, description, privacy, audience } = base
  const custom = { title, description, privacy, audience, thumbnail: image(theirs) }
  const nested = await w.save({
    channels: [{ provider: 'youtube', id: account, custom }],
  })
  assert.match(nested.body.error, /YouTube thumbnail .* Choose it again/)
  assert.equal((await w.save({ original: mine })).status, 400)
  assert.equal((await w.save({ alternate: mine })).status, 400)
  const d = {
    cover: image(mine, { video, at: 1.5 }),
    thumbnail: image(mine),
  }
  assert.equal((await w.save(d)).status, 200)
  const { body } = await w.call('/posts/' + post, undefined, 'GET')
  assert.deepEqual(body.draft.cover, d.cover)
  // Drafts from before covers existed still save.
  assert.equal((await w.save({}, crypto.randomUUID())).status, 200)
  // Someone else naming it doesn't keep it either.
  assert.equal((await w.save({ thumbnail: image(mine) })).status, 200)
  w.db.exec("UPDATE posts SET owner='v'")
  w.age()
  await cleanup(w.env)
  assert.equal(w.status(mine), 'removed')
})
test('an image that cleanup takes during a save is refused', async () => {
  const w = world()
  const { id } = await w.add(jpeg())
  const { prepare } = w.env.DB
  w.env.DB.prepare = (sql) => {
    if (/INSERT INTO posts/.test(sql))
      w.db.exec("UPDATE media_assets SET status='removing' WHERE id!='" + video + "'")
    return prepare(sql)
  }
  assert.notEqual((await w.save({ cover: image(id) })).status, 200)
  assert.equal(w.db.prepare('SELECT count(*) n FROM posts').get().n, 0)
})
test('only an unfinished post keeps an image that its draft gave up', async () => {
  for (const [status, gone, kept] of [
    ['scheduled', false, 'ready'],
    ['uploading', false, 'ready'],
    ['processing', false, 'ready'],
    ['attention', false, 'ready'],
    ['failed', false, 'ready'],
    ['published', false, 'removed'],
    ['canceled', false, 'removed'],
    ['failed', true, 'removed'],
  ]) {
    const w = world()
    const { id } = await w.add(jpeg())
    await w.save({})
    w.db
      .prepare(
        `INSERT INTO publish_jobs(id,owner,updated,post,asset,provider,mode,external,label,metadata,status,due)
 VALUES('j','u',0,?,?,'instagram','demo','E','L',?,?,0)`,
      )
      .run(post, video, JSON.stringify({ ...base, cover: image(id) }), status)
    if (gone) w.db.exec("UPDATE posts SET deleted=1,draft='{}'")
    w.age()
    await cleanup(w.env)
    assert.equal(w.status(id), kept, status)
    // Nobody else's post keeps it.
    w.db.exec("UPDATE publish_jobs SET owner='v'")
    w.age()
    await cleanup(w.env)
    assert.equal(w.status(id), 'removed', status)
  }
})
test('images in use are looked for once a day, and unused ones all go', async () => {
  const w = world()
  const { id } = await w.add(jpeg())
  await w.save({ cover: image(id) })
  const add = w.db.prepare(
    "INSERT INTO media_assets(id,owner,updated,name,size,upload,fingerprint,status) VALUES(?,'u',1,'c',1,'','image:x','ready')",
  )
  for (let i = 0; i < 12; i++) add.run('unused' + i)
  w.age()
  const updated = (key = id) =>
    w.db.prepare('SELECT updated FROM media_assets WHERE id=?').get(key).updated
  const left = () =>
    w.db
      .prepare(
        "SELECT count(*) n FROM media_assets WHERE id LIKE 'unused%' AND status='ready'",
      )
      .get().n
  await cleanup(w.env)
  // A full round leaves some for the next one, without another day's wait.
  assert.deepEqual([left(), updated()], [2, 0])
  await cleanup(w.env)
  assert.equal(left(), 0)
  assert.ok(Date.now() - updated() < 60000)
  assert.equal(updated(video), 0)
  assert.equal(w.status(id), 'ready')
  await w.save({ cover: null })
  w.age()
  await cleanup(w.env)
  assert.equal(w.status(id), 'removed')
  // The same picture again is a new image.
  const again = await w.add(jpeg())
  assert.notEqual(again.id, id)
  // Choosing one that was unused for a day gives it another day.
  w.age()
  assert.equal((await w.add(jpeg())).id, again.id)
  await cleanup(w.env)
  assert.equal(w.status(again.id), 'ready')
})
test('cleanup keeps covers in use, wherever they’re used', async () => {
  const w = world()
  const [cover, own, frozen, unused] = await Promise.all(
    ['red', 'green', 'blue', 'white'].map(async (c) => (await w.add(jpeg(c))).id),
  )
  const { title, description, privacy, audience } = base
  const text = { title, description, privacy, audience }
  await w.save({ thumbnail: image(frozen) })
  const confirmed = {
    ...base,
    thumbnail: image(frozen),
  }
  const sent = await w.call('/jobs', {
    post,
    provider: 'youtube',
    external: 'E1',
    confirm: true,
    snapshot: confirmed,
    due: Date.now() + 3600000,
  })
  assert.equal(sent.status, 200)
  // The scheduled post keeps its thumbnail when the draft gets others.
  await w.save({
    cover: image(cover),
    channels: [
      {
        provider: 'youtube',
        id: account,
        custom: { ...text, thumbnail: image(own) },
      },
    ],
  })
  const [listed] = (await w.call('/jobs', undefined, 'GET')).body
  assert.equal(listed.outdated, true)
  w.age()
  await cleanup(w.env)
  assert.deepEqual([cover, own, frozen, unused].map(w.status), [
    'ready',
    'ready',
    'ready',
    'removed',
  ])
  w.db.exec("UPDATE publish_jobs SET status='published'")
  w.age()
  await cleanup(w.env)
  assert.equal(w.status(frozen), 'removed')
  // Deleting the draft clears its covers right away.
  const again = (await w.add(jpeg('green'))).id
  assert.equal(again, own)
  assert.equal(
    (await w.call('/posts/' + post, undefined, 'DELETE')).status,
    200,
  )
  await cleanup(w.env)
  assert.deepEqual([cover, own].map(w.status), ['removed', 'removed'])
  assert.equal(w.objects.size, 0)
})
test('an image in two drafts stays until neither has it', async () => {
  const w = world()
  const { id } = await w.add(jpeg())
  const second = crypto.randomUUID()
  await w.save({ cover: image(id) })
  await w.save({ thumbnail: image(id) }, second)
  const drop = (post) => w.call('/posts/' + post, undefined, 'DELETE')
  await drop(post)
  await cleanup(w.env)
  assert.equal(w.status(id), 'ready')
  assert.equal(w.status(video), 'ready')
  await drop(second)
  await cleanup(w.env)
  assert.equal(w.status(id), 'removed')
})
test('a scheduled post keeps its image when it moves, until it is updated', async () => {
  const w = world()
  const [first, next] = await Promise.all(
    ['red', 'green'].map(async (c) => (await w.add(jpeg(c))).id),
  )
  const hour = 3600000
  const having = (id) => ({ ...base, thumbnail: image(id) })
  const sent = () => {
    const { metadata } = w.db.prepare('SELECT metadata FROM publish_jobs').get()
    return JSON.parse(metadata).thumbnail?.id
  }
  await w.save(having(first))
  const job = await w.call('/jobs', {
    post,
    provider: 'youtube',
    external: 'E1',
    confirm: true,
    snapshot: having(first),
    due: Date.now() + hour,
  })
  const change = (body) => w.call('/jobs/' + job.body.id, body, 'PATCH')
  const outdated = async () =>
    (await w.call('/jobs', undefined, 'GET')).body[0].outdated
  assert.equal(await outdated(), false)
  await w.save(having(next))
  assert.equal(await outdated(), true)
  const due = Date.now() + 2 * hour
  assert.equal((await change({ action: 'move', version: 1, due })).status, 200)
  assert.equal(sent(), first)
  const update = { action: 'edit', version: 2, due, snapshot: having(next) }
  assert.equal((await change(update)).status, 200)
  assert.equal(sent(), next)
  assert.equal(await outdated(), false)
  // Another platform's image is none of its business.
  await w.save({ ...having(next), cover: image(first) })
  assert.equal(await outdated(), false)
})
test('an account with its own text never gets the shared image', async () => {
  const w = world()
  const { id } = await w.add(jpeg())
  const { title, description, privacy, audience } = base
  const own = { title, description, privacy, audience }
  const d = {
    ...base,
    thumbnail: image(id),
    channels: [{ provider: 'youtube', id: account, custom: own }],
  }
  await w.save(d)
  const { body } = await w.call('/posts/' + post, undefined, 'GET')
  const r = await w.call('/jobs', {
    post,
    provider: 'youtube',
    external: 'E1',
    confirm: true,
    snapshot: body.draft,
  })
  assert.equal(r.status, 200)
  const { metadata } = w.db.prepare('SELECT metadata FROM publish_jobs').get()
  assert.equal(JSON.parse(metadata).thumbnail, undefined)
})
test('a cover removed after it was chosen stops the post before it starts', async () => {
  const w = world()
  const { id } = await w.add(jpeg())
  await w.save({ thumbnail: image(id) })
  w.db.exec(`UPDATE media_assets SET status='removed' WHERE id='${id}'`)
  const r = await w.call('/jobs', {
    post,
    provider: 'youtube',
    external: 'E1',
    confirm: true,
    snapshot: { ...base, thumbnail: image(id) },
  })
  assert.equal(r.status, 400)
  assert.match(r.body.error, /Choose it again/)
})
test('nothing stays behind when the account is deleted during an upload', async () => {
  const w = world()
  const { put } = w.env.MEDIA
  w.env.MEDIA.put = async (id, bytes) => {
    await removeUser(w.env, 'u')
    return put(id, bytes)
  }
  assert.equal((await w.add(jpeg())).status, 409)
  assert.equal(w.objects.size, 0)
})
test('account deletion clears images, even unfinished ones', async () => {
  const w = world()
  const { id } = await w.add(jpeg())
  w.db.exec(`UPDATE media_assets SET status='uploading' WHERE id='${id}'`)
  await removeUser(w.env, 'u')
  assert.equal(w.objects.size, 0)
})
const live = {
  IG_VERSION: 'v25.0',
  TOKEN_KEY: btoa('a'.repeat(32)),
  R2_ACCOUNT_ID: 'x',
  R2_ACCESS_KEY_ID: 'x',
  R2_SECRET_ACCESS_KEY: 'x',
  MEDIA: {
    get: async (id) => {
      assert.equal(id, 'still')
      return { arrayBuffer: async () => new ArrayBuffer(4) }
    },
  },
}
test('Instagram gets a private link to the cover, only when there is one', async (t) => {
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    sent.push(init.body)
    return Response.json({ id: 'c' })
  })
  for (const cover of [image('still'), null, undefined])
    await advance(
      live,
      {
        provider: 'instagram',
        external: '1',
        metadata: JSON.stringify({ caption: '', cover }),
      },
      { id: 'clip', size: 4 },
      'token',
      {},
      async () => {},
    )
  const link = new URL(sent[0].get('cover_url'))
  assert.equal(link.pathname, '/postdrop-media/still')
  assert.ok(link.searchParams.has('X-Amz-Signature'))
  assert.equal(sent[1].has('cover_url'), false)
  assert.equal(sent[2].has('cover_url'), false)
})
test('YouTube gets the thumbnail once processing is over, and the post never fails for it', async (t) => {
  t.mock.method(console, 'error', () => {})
  let state, answer, sets
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (!url.includes('/thumbnails/set'))
      return Response.json({
        items: [
          {
            status: { uploadStatus: 'processed' },
            processingDetails: { processingStatus: state },
          },
        ],
      })
    assert.match(url, /videoId=v$/)
    assert.equal(init.headers['Content-Type'], 'image/jpeg')
    sets++
    return answer()
  })
  const start = (env = live) => {
    const cp = { video: 'v' }
    sets = 0
    return (tries = 0) =>
      advance(
        env,
        {
          id: 'j',
          tries,
          provider: 'youtube',
          metadata: JSON.stringify({
            cover: image('other'),
            thumbnail: image('still'),
          }),
        },
        { id: 'clip', size: 4 },
        'token',
        cp,
        async () => {},
      )
  }
  const refuse = (status, reason) => () =>
    Response.json({ error: { errors: [{ reason }] } }, { status })
  let run = start()
  state = 'processing'
  answer = () => Response.json({})
  assert.equal((await run()).status, 'processing')
  assert.equal(sets, 0)
  // The video is out, so this doesn't wait until the post is given up on.
  assert.equal((await run(402)).status, 'published')
  assert.equal(sets, 1)
  // Once the video is out, only one step in six looks.
  run = start()
  assert.equal((await run(1)).status, 'processing')
  assert.equal((await run(401)).status, 'processing')
  assert.equal((await run(402)).status, 'published')
  run = start()
  state = 'succeeded'
  // Before that, every step does.
  const done = await run(1)
  assert.deepEqual([done.status, done.reason, sets], ['published', undefined, 1])
  // This channel may not use thumbnails. Its account is still connected.
  for (const [no, why] of [
    [refuse(403, 'forbidden'), /refused .* may not be able/],
    [refuse(400, 'invalidImage'), /refused/],
    [refuse(403, 'quotaExceeded'), /couldn’t be added/],
  ]) {
    run = start()
    answer = no
    const o = await run()
    assert.equal(o.status, 'published')
    assert.match(o.reason, why)
    assert.ok(o.link)
  }
  run = start()
  answer = refuse(401)
  assert.equal((await run()).fix, 'reconnect')
  // An outage is given a while, not forever.
  run = start()
  answer = refuse(503)
  for (let i = 0; i < 12; i++) assert.equal((await run()).status, 'processing')
  assert.equal((await run()).status, 'published')
  assert.equal(sets, 12)
  run = start({ ...live, MEDIA: { get: async () => null } })
  assert.equal((await run()).status, 'published')
  assert.equal(sets, 0)
})
