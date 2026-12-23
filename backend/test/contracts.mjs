import test from 'node:test'
import assert from 'node:assert/strict'
import { proxyUpload, signed } from '../src/media.ts'
import { access, exchange, seal, unseal } from '../src/accounts.ts'
import { advance } from '../src/providers.ts'

test('hosted demo uses the private binding only without signing keys, never in live mode', () => {
  const demo = { MODE: 'demo', BETTER_AUTH_URL: 'https://example.org' }
  assert.equal(proxyUpload(demo), true)
  assert.equal(proxyUpload({ ...demo, R2_ACCESS_KEY_ID: 'configured' }), false)
  assert.equal(proxyUpload({ ...demo, MODE: 'live', LOCAL_UPLOAD: 'true' }), false)
})
const env = {
  R2_ACCOUNT_ID: 'test',
  R2_ACCESS_KEY_ID: 'fixture',
  R2_SECRET_ACCESS_KEY: 'dummy',
  IG_CLIENT_ID: 'fixture',
  IG_CLIENT_SECRET: 'dummy',
  YT_CLIENT_ID: 'fixture',
  YT_CLIENT_SECRET: 'dummy',
  IG_VERSION: 'v25.0',
  TOKEN_KEY: btoa('t'.repeat(32)),
  BETTER_AUTH_URL: 'https://example.org',
}
const a = { id: 'original', upload: 'opaque+upload/id=', size: 17 * 1024 * 1024 }
test('offline signing binds upload session and part, separate expiring fetch URL', async () => {
  const part = new URL(await signed(env, a, 2)),
    video = new URL(await signed(env, a))
  assert.equal(part.searchParams.get('uploadId'), a.upload)
  assert.equal(part.searchParams.get('partNumber'), '2')
  assert.equal(part.searchParams.get('X-Amz-Expires'), '900')
  assert.equal(video.searchParams.get('X-Amz-Expires'), '3600')
  assert.equal(video.searchParams.has('uploadId'), false)
  assert.ok(part.searchParams.has('X-Amz-Signature'))
  // R2 refuses a part of any other size, so the link can't store more.
  assert.equal(part.searchParams.get('X-Amz-SignedHeaders'), 'content-length;host')
  assert.equal(video.searchParams.get('X-Amz-SignedHeaders'), 'host')
  assert.equal(part.pathname, '/postdrop-private/original')
})
test('mock consent checks granted scopes, stores encrypted credentials and exact identities', async (t) => {
  let denied = false
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    // The Workers runtime throws for any other redirect mode.
    assert.ok(['follow', 'manual'].includes(init.redirect))
    if (url.includes('api.instagram.com'))
      return Response.json({
        access_token: 'short',
        permissions: denied
          ? ['instagram_business_basic']
          : ['instagram_business_basic', 'instagram_business_content_publish'],
      })
    if (url.includes('graph.instagram.com/access_token'))
      return Response.json({ access_token: 'long', expires_in: 100 })
    if (url.includes('/me?'))
      return Response.json({
        account_type: 'BUSINESS',
        user_id: '123',
        username: 'studio',
      })
    if (url.includes('/channels?'))
      return Response.json({
        items: [
          {
            id: 'channel',
            snippet: { title: 'My Channel', customUrl: '@youtube' },
          },
        ],
      })
    return Response.json({
      scope:
        'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
      access_token: 'short',
      refresh_token: 'refresh',
      expires_in: 100,
    })
  })
  const ig = await exchange(env, 'instagram', 'code')
  assert.equal(ig.label, '@studio')
  assert.equal((await unseal(env, 'instagram123', ig.secret)).access, 'long')
  const yt = await exchange(env, 'youtube', 'code')
  assert.equal(yt.external, 'channel')
  assert.equal(
    (await unseal(env, 'youtubechannel', yt.secret)).refresh,
    'refresh',
  )
  denied = true
  await assert.rejects(exchange(env, 'instagram', 'code'), /Reconnect/)
})
test('mock provider initiation preserves requested destination fields and checkpoints', async (t) => {
  const metadata = JSON.stringify({
    title: 'Fixture',
    caption: 'Caption',
    description: 'Description',
    privacy: 'private',
    audience: 'kids',
  })
  const responses = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    responses.push(init.body)
    return url.includes('instagram')
      ? Response.json({ id: 'container' })
      : new Response(null, {
          headers: { location: 'https://www.googleapis.com/upload/session' },
        })
  })
  const cp = {},
    yt = {}
  await advance(
    env,
    { provider: 'instagram', metadata, external: '123' },
    a,
    'token',
    cp,
    async () => {},
  )
  assert.equal(cp.container, 'container')
  assert.equal(responses[0].get('caption'), 'Caption')
  assert.equal(responses[0].get('media_type'), 'REELS')
  await advance(
    env,
    { provider: 'youtube', metadata, id: 'job' },
    a,
    'token',
    yt,
    async () => {},
  )
  assert.equal(
    await unseal(env, 'job', yt.session),
    'https://www.googleapis.com/upload/session',
  )
  assert.deepEqual(JSON.parse(responses[1]).status, {
    privacyStatus: 'private',
    selfDeclaredMadeForKids: true,
  })
})
test('a provider authorization failure requests reconnection without another upload', async (t) => {
  const cp = {}
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return new Response(null, { status: 401 })
  })
  const result = await advance(
    env,
    { provider: 'youtube', metadata: '{}', id: 'job' },
    a,
    'token',
    cp,
    async () => {},
  )
  assert.equal(result.status, 'attention')
  assert.match(result.reason, /Reconnect/)
  assert.equal(calls, 1)
  assert.deepEqual(cp, {})
})
test('provider error bodies separate lost grants, limits and outages', async (t) => {
  let response
  t.mock.method(globalThis, 'fetch', async () => response)
  const run = (provider, status, error) => {
    response = Response.json({ error }, { status })
    return advance(
      env,
      { provider, metadata: '{}', id: 'job', external: '1' },
      a,
      'token',
      {},
      async () => {},
    )
  }
  assert.match((await run('instagram', 400, { code: 190 })).reason, /Reconnect/)
  assert.equal((await run('instagram', 400, { code: 4 })).status, 'processing')
  assert.equal((await run('instagram', 400, { code: 100 })).status, 'failed')
  const quota = { code: 403, errors: [{ reason: 'quotaExceeded' }] }
  assert.match((await run('youtube', 403, quota)).reason, /limit reached/)
  assert.match((await run('youtube', 403, { code: 403 })).reason, /Reconnect/)
})
test('a token refresh outage is retried, only a refusal asks to reconnect', async (t) => {
  let status = 503
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status }))
  const account = {
    provider: 'youtube',
    external: 'c',
    mode: 'live',
    expires: 0,
    secret: await seal(env, 'youtubec', { access: 'a', refresh: 'r' }),
  }
  const run = () => access({ ...env, MODE: 'live' }, account)
  await assert.rejects(run, /^(?!.*Reconnect)/)
  status = 400
  await assert.rejects(run, /Reconnect/)
})
