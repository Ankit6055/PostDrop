// What Google really answers, taken from its servers and its error reference,
// and what PostDrop makes of it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { day, live, text } from './live.mjs'
import { access, seal, unseal } from '../src/accounts/accounts.ts'
import { tick } from '../src/publishing/jobs.ts'
import { retain } from '../src/accounts/retention.ts'

const oauth = (status, error) => Response.json({ error, error_description: 'x' }, { status })
const api = (status, reason, extra) =>
  Response.json({ error: { code: status, errors: [{ domain: 'global', reason }], ...extra } }, { status })
const start = '/upload/youtube/v3/videos'
const session = 'https://www.googleapis.com/session/1'
async function world(t) {
  const w = live(t)
  await w.connect('u', 'youtube', 'E1')
  w.env.MEDIA.get = async () => ({ arrayBuffer: async () => new ArrayBuffer(4) })
  return {
    ...w,
    account: () => w.db.prepare('SELECT * FROM connected_accounts').get(),
    expire: () => w.db.exec('UPDATE connected_accounts SET expires=0'),
    upload: (extra) => {
      const id = w.job({ status: 'uploading', due: Date.now() - 1000, ...extra })
      w.db.prepare('UPDATE publish_jobs SET started=? WHERE id=?').run(Date.now(), id)
      return id
    },
  }
}

test('only a lost grant asks to reconnect, never a problem of PostDrop itself', async (t) => {
  for (const [name, answer, code] of [
    ['a revoked or expired grant', () => oauth(400, 'invalid_grant'), 'reconnect'],
    ['a wrong client secret', () => oauth(401, 'invalid_client'), 'setup'],
    ['a deleted client', () => oauth(401, 'deleted_client'), 'setup'],
    ['a page instead of an answer', () => new Response('<html>', { status: 400 }), 'setup'],
    ['an outage', () => oauth(503, 'backend_error'), 'unavailable'],
  ]) {
    const w = await world(t)
    w.expire()
    w.on(answer)
    await assert.rejects(access(w.env, w.account()), { code }, name)
    // The same while a post goes out, and when the cron checks the channel.
    const id = w.upload()
    await tick(w.env, id, 1)
    assert.equal(w.read(id).fix, code === 'reconnect' ? 'reconnect' : null, name)
    w.db.exec('UPDATE connected_accounts SET problem=NULL')
    await retain(w.env)
    assert.equal(w.account().problem, code === 'reconnect' ? 'reconnect' : null, name)
    assert.doesNotMatch(w.logs.join(), /access-E1|refresh-E1/)
    t.mock.reset()
  }
})
test('connecting says whose problem it is', async (t) => {
  const w = await world(t)
  const scope = ['youtube.upload', 'youtube.readonly']
    .map((s) => 'https://www.googleapis.com/auth/' + s)
    .join(' ')
  const connect = async (channels, token) => {
    w.on((u) =>
      u.pathname === '/token'
        ? (token?.() ??
          Response.json({ access_token: 'a', refresh_token: 'r', expires_in: 3599, scope }))
        : channels(),
    )
    const { body } = await w.call('/connect/youtube', {})
    const state = new URL(body.url).searchParams.get('state')
    const { to } = await w.call('/connect/youtube/callback?code=c&state=' + state, null, 'GET')
    return new URL(to, 'https://example.org').searchParams.get('connection')
  }
  const one = () => Response.json({ items: [{ id: 'E2', snippet: { title: 'T' } }] })
  assert.equal(await connect(one, () => oauth(401, 'invalid_client')), 'setup')
  assert.equal(await connect(() => api(403, 'accessNotConfigured')), 'setup')
  assert.equal(await connect(() => api(403, 'quotaExceeded')), 'setup')
  assert.equal(await connect(() => api(401, 'youtubeSignupRequired')), 'channel')
  assert.equal(await connect(() => Response.json({ pageInfo: { totalResults: 0 } })), 'channel')
  assert.equal(await connect(() => api(403, 'insufficientPermissions')), 'permissions')
  assert.equal(await connect(() => api(401, 'authError')), 'permissions')
  assert.equal(await connect(one), null)
})
test('a channel says which Google account it was connected with', async (t) => {
  const w = await world(t)
  const scope = ['youtube.upload', 'youtube.readonly']
    .map((s) => 'https://www.googleapis.com/auth/' + s)
    .join(' ')
  const token = (claims) =>
    'e30.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.signature'
  const list = async () => (await w.call('/accounts', null, 'GET')).body
  const email = async () => (await list()).accounts.find((a) => a.external === 'E2').email
  const connect = async (id_token) => {
    w.on((u) =>
      u.pathname === '/token'
        ? Response.json({ access_token: 'a', refresh_token: 'r', expires_in: 3599, scope, id_token })
        : Response.json({ items: [{ id: 'E2', snippet: { title: 'T' } }] }),
    )
    const consent = new URL((await w.call('/connect/youtube', {})).body.url).searchParams
    const asked = consent.get('scope').split(' ')
    assert.ok(asked.includes('openid') && asked.includes('email'))
    await w.call('/connect/youtube/callback?code=c&state=' + consent.get('state'), null, 'GET')
    const [pending] = (await list()).pending
    assert.equal((await w.call('/confirm', { id: pending.id })).status, 200)
    assert.equal(await email(), pending.email)
    return pending.email
  }
  // Connected before PostDrop asked.
  assert.equal((await list()).accounts.find((a) => a.external === 'E1').email, null)
  assert.equal(await connect(token({ email: 'jané+1@example.org' })), 'jané+1@example.org')
  // Reconnecting with another account that manages the channel replaces it.
  assert.equal(await connect(token({ email: 'other@example.org' })), 'other@example.org')
  // None of these keep a channel from being connected.
  assert.equal(await connect(token({ email: 'brand-1@pages.plusgoogle.com' })), '')
  assert.equal(await connect(token({})), '')
  assert.equal(await connect('nonsense'), '')
  assert.equal(await connect(undefined), '')
  assert.doesNotMatch(w.logs.join(), /example\.org/)
})
test('a replaced refresh token is kept', async (t) => {
  const w = await world(t)
  const renew = async (extra) => {
    w.expire()
    w.on(() => Response.json({ access_token: 'new', expires_in: 3599, ...extra }))
    await access(w.env, w.account())
    return (await unseal(w.env, 'youtubeE1', w.account().secret)).refresh
  }
  assert.equal(await renew({}), 'refresh-E1')
  assert.equal(await renew({ refresh_token: 'next' }), 'next')
  assert.equal(await renew({}), 'next')
})
test('each refusal of an upload says what to do, and only a lost grant flags the channel', async (t) => {
  const disabled = { details: [{ '@type': 'x' }, { reason: 'SERVICE_DISABLED' }] }
  for (const [answer, status, reason] of [
    [api(400, 'uploadLimitExceeded'), 'failed', /This channel’s daily YouTube upload limit/],
    [api(403, 'quotaExceeded'), 'failed', /all creators together/],
    [api(403, 'accessNotConfigured'), 'failed', /your account is fine/],
    [api(403, undefined, disabled), 'failed', /your account is fine/],
    [api(403, 'forbidden'), 'failed', /Check YouTube Studio/],
    [api(403, 'authenticatedUserAccountSuspended'), 'failed', /suspended/],
    [api(400, 'invalidTitle'), 'failed', /refused the title/],
    [api(400, 'invalidDescription'), 'failed', /refused the description/],
    [api(400, 'invalidTags'), 'failed', /refused the tags/],
    [api(400, 'badRequest'), 'failed', /didn’t accept this post/],
    [api(403, 'insufficientPermissions'), 'attention', /Reconnect/],
    [api(401, 'authError'), 'attention', /Reconnect/],
  ]) {
    const w = await world(t)
    w.on(() => answer)
    const id = w.upload()
    assert.equal(await tick(w.env, id, 1), false)
    const j = w.read(id)
    assert.equal(j.status, status, reason)
    assert.match(j.reason, reason)
    assert.equal(w.account().problem, status === 'attention' ? 'reconnect' : null, reason)
    t.mock.reset()
  }
})
test('YouTube’s reason for giving up on a video is passed on', async (t) => {
  for (const [status, reason] of [
    [{ uploadStatus: 'rejected', rejectionReason: 'duplicate' }, /duplicate/],
    [{ uploadStatus: 'rejected', rejectionReason: 'copyright' }, /because of a copyright claim/],
    [{ uploadStatus: 'failed', failureReason: 'codec' }, /can’t read this video format/],
    [{ uploadStatus: 'failed', failureReason: 'new one' }, /processing failed\. Check/],
    [{ uploadStatus: 'deleted' }, /processing failed\. Check/],
  ]) {
    const w = await world(t)
    w.on(() => Response.json({ items: [{ status }] }))
    const id = w.upload({ status: 'processing', checkpoint: { video: 'v' } })
    await tick(w.env, id, 1)
    assert.equal(w.read(id).status, 'attention')
    assert.match(w.read(id).reason, reason)
    t.mock.reset()
  }
})
test('a full day of slow videos stays within the quota all creators share', async (t) => {
  const w = await world(t)
  const thumbnail = { id: 'still', frame: null }
  let units = 0
  w.on((u) => {
    if (u.pathname.endsWith('/thumbnails/set')) {
      units += 50
      return Response.json({})
    }
    units++
    return Response.json({
      items: [{ status: { uploadStatus: 'processed' }, processingDetails: { processingStatus: 'processing' } }],
    })
  })
  const id = w.upload({ status: 'processing', checkpoint: { video: 'v' }, metadata: { ...text, thumbnail } })
  const waits = []
  for (let ms; (ms = await tick(w.env, id, 1)); ) waits.push(ms)
  assert.equal(w.read(id).status, 'published')
  // 100 uploads a day, and 10,000 units for everything else.
  assert.ok(units * 100 < 7500, String(units))
  // Quick at first, for the usual video, then ever slower.
  assert.ok(waits.slice(0, 4).reduce((a, b) => a + b) < 65000)
  assert.deepEqual(waits, waits.toSorted((a, b) => a - b))
  assert.ok(waits.every((ms) => ms <= 300000))
})
test('while the day’s quota is used up, a video is only looked at once an hour', async (t) => {
  const w = await world(t)
  w.on(() => api(403, 'quotaExceeded'))
  const id = w.upload({ status: 'processing', checkpoint: { video: 'v' } })
  assert.equal(await tick(w.env, id, 1), 3600000)
  assert.equal(w.read(id).status, 'processing')
})
test('a forgotten upload starts over by itself, three times at most', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-07-10T19:00Z') })
  const w = await world(t)
  // Google answers this with a text, not JSON.
  w.on((u) =>
    u.pathname === start
      ? new Response(null, { headers: { location: session } })
      : new Response('Not Found', { status: 404 }),
  )
  const id = w.upload()
  let ms
  for (let i = 0; i < 20 && (ms = await tick(w.env, id, 1)); i++) t.mock.timers.tick(ms)
  assert.equal(w.read(id).status, 'failed')
  assert.match(w.read(id).reason, /Nothing was posted, so it’s safe to retry/)
  assert.equal(w.calls.filter((c) => c.path === start).length, 3)
  assert.equal(w.db.prepare('SELECT used FROM youtube_uploads').get().used, 3)
})
test('an upload whose end may have arrived never starts over', async (t) => {
  const w = await world(t)
  let probes = 0
  w.on((u, init) =>
    init.headers['Content-Range'] === 'bytes */4' && !probes++
      ? new Response(null, { status: 308 })
      : new Response('Not Found', { status: 404 }),
  )
  const id = w.upload()
  const sealed = await seal(w.env, id, session)
  w.db.prepare('UPDATE publish_jobs SET checkpoint=?').run(JSON.stringify({ session: sealed }))
  await tick(w.env, id, 1)
  assert.deepEqual([w.read(id).status, w.read(id).fix], ['attention', 'resume'])
  assert.ok(w.read(id).checkpoint.session)
  assert.equal(w.calls.filter((c) => c.path === start).length, 0)
})
test('every request to Google gives up at some point, and names a type YouTube takes', async (t) => {
  const w = await world(t)
  w.expire()
  w.on((u, { method, headers }) => {
    if (u.pathname === '/token') return Response.json({ access_token: 'new', expires_in: 3599 })
    if (u.pathname === start) return new Response(null, { headers: { location: session } })
    if (method !== 'PUT')
      return Response.json({ items: [{ status: { uploadStatus: 'processed', privacyStatus: 'public' } }] })
    return headers['Content-Range'].startsWith('bytes 0-')
      ? Response.json({ id: 'v' }, { status: 201 })
      : new Response(null, { status: 308 })
  })
  const id = w.upload()
  while (await tick(w.env, id, 1));
  assert.equal(w.read(id).status, 'published')
  assert.equal(w.calls.length, 5)
  for (const { path, init } of w.calls) assert.ok(init.signal instanceof AbortSignal, path)
  const sent = w.calls.filter((c) => c.path === start || c.init.headers?.['Content-Type']?.includes('octet'))
  assert.deepEqual(
    sent.map(({ init: { headers: h } }) => h['X-Upload-Content-Type'] ?? h['Content-Type']),
    ['application/octet-stream', 'application/octet-stream'],
  )
  assert.ok(w.account().expires > Date.now() && w.account().expires < Date.now() + day)
})
