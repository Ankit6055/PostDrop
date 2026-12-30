import test from 'node:test'
import assert from 'node:assert/strict'
import {
  contentFor,
  proxyUpload,
  signed,
} from '../src/media/media.ts'
import { crowded, tagLength, isPartner } from '../src/publishing/text.ts'
import { access, exchange, seal, unseal } from '../src/accounts/accounts.ts'
import { advance } from '../src/publishing/providers.ts'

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
  IG_CONFIG_ID: 'config',
  IG_VERSION: 'v27.0',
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
  assert.equal(part.pathname, '/postdrop-media/original')
})
test('mock consent checks granted scopes, stores encrypted credentials and exact identities', async (t) => {
  let denied = false,
    statistics = false,
    ends = 0
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    // The Workers runtime throws for any other redirect mode.
    assert.ok(['follow', 'manual'].includes(init.redirect))
    if (url.includes('graph.facebook.com/v27.0/oauth/access_token')) {
      assert.deepEqual(Object.fromEntries(init.body), {
        client_id: 'fixture',
        client_secret: 'dummy',
        redirect_uri: 'https://example.org/api/connect/instagram/callback',
        code: 'code',
      })
      return Response.json({ access_token: 'long' })
    }
    if (url.includes('/debug_token?')) {
      assert.equal(new URL(url).searchParams.get('input_token'), 'long')
      assert.equal(init.headers.Authorization, 'Bearer fixture|dummy')
      return Response.json({
        data: {
          is_valid: true,
          expires_at: ends,
          scopes: denied
            ? ['instagram_basic']
            : [
                'instagram_basic',
                'instagram_content_publish',
                ...(statistics ? ['instagram_manage_insights'] : []),
              ],
        },
      })
    }
    if (url.includes('/me/assigned_instagram_accounts?')) {
      assert.equal(init.headers.Authorization, 'Bearer long')
      return Response.json({
        data: [
          { id: '123', username: 'studio' },
          { id: '456', username: 'second' },
        ],
      })
    }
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
  const [ig, second] = await exchange(env, 'instagram', 'code')
  // Statistics are optional. Publishing works without them.
  assert.equal(ig.insights, 0)
  assert.equal(ig.label, '@studio')
  assert.equal((await unseal(env, 'instagram123', ig.secret)).access, 'long')
  // One consent covers every account that was shared, each stored by itself.
  assert.deepEqual([second.external, second.label], ['456', '@second'])
  assert.equal((await unseal(env, 'instagram456', second.secret)).access, 'long')
  await assert.rejects(unseal(env, 'instagram123', second.secret))
  // Meta gives access without an end as zero, which must not look expired.
  assert.ok(ig.expires > Date.now() + 3000 * 86400000)
  ends = 2000000000
  assert.equal((await exchange(env, 'instagram', 'code'))[0].expires, ends * 1000)
  const [yt] = await exchange(env, 'youtube', 'code')
  assert.equal(yt.external, 'channel')
  // With a mark that keeps the @ in front, whatever way the name is written.
  assert.equal(yt.label, 'My Channel \u200e@youtube')
  assert.equal(
    (await unseal(env, 'youtubechannel', yt.secret)).refresh,
    'refresh',
  )
  assert.equal(yt.insights, 0)
  assert.equal(yt.extras, '')
  statistics = true
  assert.equal((await exchange(env, 'instagram', 'code'))[0].insights, 1)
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
    return url.includes('graph.facebook.com')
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
test('options reach the provider only when they were chosen', async (t) => {
  let sent,
    to,
    reply = () => Response.json({ id: 'container' })
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    sent = init.body
    to = url
    return reply(url)
  })
  const run = (provider, options) =>
    advance(
      env,
      {
        provider,
        id: 'job',
        external: '1',
        metadata: JSON.stringify({ caption: '', title: 'T', description: '', ...options }),
      },
      a,
      'token',
      {},
      async () => {},
    )
  const reel = async (options) => {
    await run('instagram', options && { reel: { trial: '', feed: true, collaborators: [], ai: false, ...options } })
    const { caption, media_type, video_url, ...rest } = Object.fromEntries(sent)
    return rest
  }
  assert.deepEqual(await reel(), {})
  assert.deepEqual(await reel({}), {})
  assert.deepEqual(await reel({ feed: false, collaborators: ['a', 'b.c'], ai: true }), {
    share_to_feed: 'false',
    collaborators: '["a","b.c"]',
    is_ai_generated: 'true',
  })
  assert.deepEqual(await reel({ trial: 'auto', feed: false, collaborators: ['a'] }), {
    trial_params: '{"graduation_strategy":"SS_PERFORMANCE"}',
  })
  assert.match((await reel({ trial: 'manual' })).trial_params, /MANUAL/)
  // A refusal names what to change.
  reply = () => Response.json({ error: { code: 100 } }, { status: 400 })
  const trial = { trial: 'manual', feed: true, collaborators: [], ai: false }
  assert.match((await run('instagram', { reel: trial })).reason, /trial/)
  assert.match(
    (await run('instagram', { reel: { ...trial, trial: '', collaborators: ['a'] } })).reason,
    /collaborators/,
  )
  // A lost grant still asks to reconnect.
  reply = () => Response.json({ error: { code: 190 } }, { status: 400 })
  assert.match((await run('instagram', { reel: trial })).reason, /Reconnect/)
  reply = () =>
    new Response(null, { headers: { location: 'https://www.googleapis.com/upload/x' } })
  await run('youtube', {})
  assert.equal(JSON.parse(sent).snippet.tags, undefined)
  assert.equal('containsSyntheticMedia' in JSON.parse(sent).status, false)
  await run('youtube', { short: { tags: ['one', 'two words'], ai: true } })
  assert.deepEqual(JSON.parse(sent).snippet.tags, ['one', 'two words'])
  assert.equal(JSON.parse(sent).status.containsSyntheticMedia, true)
  assert.equal('paidProductPlacementDetails' in JSON.parse(sent), false)
  // YouTube ignores what the address doesn't name.
  const promoted = async (partner) => {
    const o = await run('youtube', { short: { tags: [], ai: false, paid: true, partner } })
    const { paidProductPlacementDetails: paid, brandPartner } = JSON.parse(sent)
    return { o, paid, brandPartner, part: new URL(to).searchParams.get('part') }
  }
  const paid = { hasPaidProductPlacement: true }
  let r = await promoted('')
  assert.deepEqual([r.paid, r.brandPartner], [paid, undefined])
  assert.equal(r.part, 'snippet,status,paidProductPlacementDetails')
  r = await promoted('@brand')
  assert.deepEqual([r.paid, r.brandPartner], [paid, { channelHandle: '@brand' }])
  assert.equal(r.part, 'snippet,status,paidProductPlacementDetails,brandPartner')
  const id = 'UC' + 'a'.repeat(22)
  assert.deepEqual((await promoted(id)).brandPartner, { channelId: id })
  reply = () => Response.json({ error: { code: 400, errors: [{ reason: 'invalidVideoMetadata' }] } }, { status: 400 })
  assert.match((await promoted('@nobody')).o.reason, /brand partner/)
})
test('a brand partner is a handle or a channel', () => {
  for (const x of ['@brand', '@नमस्ते', '@a.b-c_d', 'UC' + 'x'.repeat(22)]) assert.ok(isPartner(x), x)
  for (const x of ['', 'brand', '@ab', '@a b c', 'https://youtube.com/@brand', 'UCshort']) assert.ok(!isPartner(x), x)
})
test('caption and tag limits count as the platforms do', () => {
  assert.equal(crowded('#a '.repeat(30) + '@b '.repeat(20)), false)
  assert.equal(crowded('#ñandú '.repeat(31)), true)
  assert.equal(crowded('@b '.repeat(21)), true)
  assert.equal(crowded('me@example.org '.repeat(21) + '# '.repeat(40)), false)
  assert.equal(tagLength([]), 0)
  assert.equal(tagLength(['one', 'two words']), 3 + 1 + 11)
})
test('a channel with its own text has its own options too', () => {
  const reel = { trial: 'auto', feed: true, collaborators: [], ai: false }
  const d = { caption: 'shared', reel, channels: [{ id: 'x', custom: { caption: 'own' } }, { id: 'y', custom: null }] }
  assert.equal(contentFor(d, 'x').reel, undefined)
  assert.equal(contentFor(d, 'x').caption, 'own')
  assert.deepEqual(contentFor(d, 'y').reel, reel)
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
  assert.equal(cp.session, undefined)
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
  assert.match((await run('youtube', 403, quota)).reason, /all creators together/)
  assert.match((await run('youtube', 403, { code: 403 })).reason, /Reconnect/)
})
test('a token refresh outage is retried, only a refusal asks to reconnect', async (t) => {
  let status = 503
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'invalid_grant' }, { status }),
  )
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
