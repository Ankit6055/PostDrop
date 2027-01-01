import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { database } from './d1.mjs'
import { accountRoutes, seal } from '../src/accounts/accounts.ts'
import { jobRoutes } from '../src/publishing/jobs.ts'
import { draft as saved, mediaRoutes } from '../src/media/media.ts'

export const day = 86400000
export const video = '22222222-2222-4222-8222-222222222222'
export const facts = {
  measured: 2,
  width: 180,
  height: 320,
  duration: 4,
  codec: 'avc',
  fps: 30,
  audio: null,
}
export const text = {
  original: video,
  alternate: null,
  instagram: true,
  youtube: true,
  caption: 'Hi',
  title: 'Hi',
  description: '',
  privacy: 'public',
  audience: 'general',
}
const uuid = (n) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
// The live app with any number of creators, accounts and posts, against
// mocked providers. Nothing here leaves this process.
export function live(t) {
  const { db, DB } = database()
  db.exec('PRAGMA foreign_keys=ON')
  const logs = []
  t.mock.method(console, 'error', (line) => logs.push(line))
  const env = {
    DB,
    MODE: 'live',
    ALLOW_PUBLISH: 'true',
    TOKEN_KEY: btoa('k'.repeat(32)),
    IG_CONFIG_ID: 'config',
    IG_VERSION: 'v27.0',
    IG_CLIENT_ID: 'id',
    IG_CLIENT_SECRET: 'dummy',
    YT_CLIENT_ID: 'id',
    YT_CLIENT_SECRET: 'dummy',
    LI_CLIENT_ID: 'id',
    LI_CLIENT_SECRET: 'dummy',
    LI_VERSION: '202611',
    BETTER_AUTH_URL: 'https://example.org',
    R2_ACCOUNT_ID: 'x',
    R2_ACCESS_KEY_ID: 'x',
    R2_SECRET_ACCESS_KEY: 'x',
    MEDIA: { get: async () => null, delete: async () => {} },
    PUBLISH: { create: async () => {} },
  }
  const calls = []
  let answer = () => Response.json({})
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = new URL(url)
    calls.push({ path: u.pathname, url: u, init })
    return answer(u, init)
  })
  let n = 0
  const user = (id) => {
    db.prepare('INSERT INTO user(id,name,email) VALUES(?,?,?)').run(id, id, id + '@example.org')
    db.prepare(
      "INSERT INTO media_assets(id,owner,updated,name,size,upload,fingerprint,status,info) VALUES(?,?,?,'v',4,'x','f','ready',?)",
    ).run(id === 'u' ? video : uuid(++n), id, Date.now(), JSON.stringify(facts))
  }
  user('u')
  const connect = async (owner, provider, external, extra = {}) => {
    const id = uuid(++n)
    const secret = await seal(env, provider + external, {
      access: 'access-' + external,
      refresh: 'refresh-' + external,
    })
    db.prepare(
      "INSERT INTO connected_accounts(id,owner,updated,provider,mode,external,label,secret,expires) VALUES(?,?,?,?,?,?,'L',?,?)",
    ).run(id, owner, Date.now(), provider, extra.mode ?? 'live', external, secret, Date.now() + 40 * day)
    return id
  }
  // A saved draft that posts to these accounts.
  const post = (channels, extra = {}) => {
    const id = uuid(++n)
    const draft = saved.parse({
      ...text,
      channels: channels.map(([provider, id]) => ({ provider, id, custom: null })),
      ...extra,
    })
    db.prepare(
      "INSERT INTO posts(id,owner,updated,draft,original) VALUES(?,'u',1,?,?)",
    ).run(id, JSON.stringify(draft), video)
    return { id, draft }
  }
  const job = (extra = {}) => {
    const j = {
      id: uuid(++n),
      owner: 'u',
      provider: 'youtube',
      external: 'E1',
      status: 'scheduled',
      checkpoint: {},
      metadata: text,
      due: Date.now() + 1000,
      tries: 0,
      remote: null,
      updated: Date.now(),
      ...extra,
    }
    j.post ??= (() => {
      const id = uuid(++n)
      const { id: asset } = db
        .prepare('SELECT id FROM media_assets WHERE owner=?')
        .get(j.owner)
      db.prepare(
        "INSERT INTO posts(id,owner,updated,draft,original) VALUES(?,?,1,'{}',?)",
      ).run(id, j.owner, asset)
      return id
    })()
    db.prepare(
      `INSERT INTO publish_jobs(id,owner,updated,post,asset,provider,mode,external,label,metadata,status,checkpoint,due,tries,remote,link)
 SELECT ?,?,?,?,original,?,'live',?,'L',?,?,?,?,?,?,? FROM posts WHERE id=?`,
    ).run(
      j.id, j.owner, j.updated, j.post, j.provider, j.external, JSON.stringify(j.metadata), j.status,
      JSON.stringify(j.checkpoint), j.due, j.tries, j.remote, j.remote && 'https://youtu.be/' + j.remote, j.post,
    )
    return j.id
  }
  const read = (id) => {
    const j = db.prepare('SELECT * FROM publish_jobs WHERE id=?').get(id)
    return j && { ...j, checkpoint: JSON.parse(j.checkpoint) }
  }
  const app = new Hono()
  app.onError((e, c) =>
    c.json({ error: e.message }, e instanceof HTTPException ? e.status : 500),
  )
  app.use(async (c, next) => {
    c.set('user', { id: c.req.header('x-user') ?? 'u' })
    c.set('session', { id: 's' })
    await next()
  })
  jobRoutes(app)
  mediaRoutes(app)
  accountRoutes(app)
  const call = async (path, body, method = 'POST') => {
    const r = await app.request(
      '/api' + path,
      ['GET', 'DELETE'].includes(method)
        ? { method }
        : { method, body: JSON.stringify(body) },
      env,
      { waitUntil() {}, passThroughOnException() {} },
    )
    return {
      status: r.status,
      body: await r.json().catch(() => null),
      to: r.headers.get('location'),
    }
  }
  const send = ({ id, draft }, provider, external, extra) =>
    call('/jobs', { post: id, provider, external, confirm: true, snapshot: draft, ...extra })
  return { db, env, logs, calls, user, connect, post, job, read, call, send, on: (fn) => (answer = fn) }
}
