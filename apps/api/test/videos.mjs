// What a creator can change on YouTube, and who may.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { live } from './live.mjs'
import { videoRoutes } from '../src/videos/videos.ts'
import { each, everyone, spend } from '../src/videos/quota.ts'
import { retain } from '../src/accounts/retention.ts'

const force = 'https://www.googleapis.com/auth/youtube.force-ssl'
const refuse = (status, reason) =>
  Response.json({ error: { code: status, errors: [{ reason }] } }, { status })
const old = {
  channelId: 'E1',
  title: 'Old',
  description: 'Old text',
  tags: ['old'],
  categoryId: '22',
  defaultLanguage: 'hi',
  defaultAudioLanguage: 'hi',
}
const srt = '1\n00:00:00,000 --> 00:00:01,000\nनमस्ते\n'
async function world(t) {
  const w = live(t)
  const id = await w.connect('u', 'youtube', 'E1')
  w.db.exec("UPDATE connected_accounts SET extras='manage'")
  const app = new Hono()
  app.onError((e, c) => c.json({ error: e.message, code: e.code }, e.status ?? 500))
  let user = 'u'
  app.use(async (c, next) => {
    c.set('user', { id: user })
    await next()
  })
  videoRoutes(app)
  const answers = { videos: () => Response.json({ items: [{ snippet: old }] }) }
  w.on((u, init) => {
    assert.equal(init.headers.Authorization, 'Bearer access-E1')
    const name = u.pathname.replace(/^\/(upload\/)?youtube\/v3\//, '')
    return (answers[(init.method ?? 'GET') + ' ' + name] ?? answers[name] ?? (() => Response.json({})))(u, init)
  })
  const ask = async (method, path = '', body) => {
    w.calls.length = 0
    const r = await app.request(
      `/api/videos/${id}/v1${path}`,
      { method, body: body && JSON.stringify(body) },
      w.env,
    )
    return { status: r.status, ...(await r.json()) }
  }
  const sent = () => w.calls.filter((c) => c.init.method)
  const used = () => w.db.prepare('SELECT coalesce(sum(used),0) n FROM youtube_quota').get().n
  return { ...w, id, answers, ask, sent, used, as: (x) => (user = x) }
}

test('changing the text keeps everything YouTube would clear', async (t) => {
  const w = await world(t)
  assert.deepEqual((await w.ask('GET')).tags, ['old'])
  const next = { title: 'New', description: '', tags: ['a b'] }
  assert.equal((await w.ask('PUT', '', next)).ok, true)
  const [{ init, url }] = w.sent()
  assert.equal(init.method, 'PUT')
  assert.equal(url.searchParams.get('part'), 'snippet')
  assert.deepEqual(JSON.parse(init.body), {
    id: 'v1',
    snippet: { ...next, categoryId: '22', defaultLanguage: 'hi', defaultAudioLanguage: 'hi' },
  })
  // Two looks at the video, and the change.
  assert.equal(w.used(), 52)
  for (const bad of [{ title: ' ' }, { title: 'a<b' }, { description: 'é'.repeat(3000) }, { tags: ['x'.repeat(100), 'y'.repeat(100), 'z'.repeat(100), 'q'.repeat(100), 'r'.repeat(100)] }]) {
    assert.equal((await w.ask('PUT', '', { ...next, ...bad })).status, 400)
    assert.equal(w.sent().length, 0)
  }
})
test('nothing is changed on someone else’s video', async (t) => {
  const w = await world(t)
  w.answers.videos = () => Response.json({ items: [{ snippet: { ...old, channelId: 'other' } }] })
  for (const [method, path, body] of [
    ['GET', ''],
    ['PUT', '', { title: 'T', description: '', tags: [] }],
    ['POST', '/playlists', { playlist: 'PL1' }],
    ['POST', '/captions', { language: 'en', text: srt }],
  ]) {
    assert.equal((await w.ask(method, path, body)).status, 404)
    assert.equal(w.sent().length, 0)
  }
  // Only looking was paid for.
  assert.equal(w.used(), 4)
})
test('comments are read, answered and judged', async (t) => {
  const w = await world(t)
  const said = (id, text, publishedAt) => ({
    id,
    snippet: { authorDisplayName: '@' + id, textDisplay: text, publishedAt, likeCount: 2 },
  })
  w.answers.commentThreads = () =>
    Response.json({
      nextPageToken: 'more',
      items: [
        {
          snippet: { canReply: true, topLevelComment: said('c1', 'Hi', '2026-01-01T00:00:00Z') },
          replies: { comments: [said('c1.2', 'Later', '2026-01-03T00:00:00Z'), said('c1.1', 'First', '2026-01-02T00:00:00Z')] },
        },
      ],
    })
  const { comments, next } = await w.ask('GET', '/comments?page=p2')
  assert.equal(next, 'more')
  assert.deepEqual(comments[0].replies.map((r) => r.text), ['First', 'Later'])
  assert.deepEqual([comments[0].author, comments[0].likes, comments[0].open], ['@c1', 2, true])
  let q = w.calls[0].url.searchParams
  assert.deepEqual([q.get('moderationStatus'), q.get('pageToken'), q.get('videoId')], ['published', 'p2', 'v1'])
  await w.ask('GET', '/comments?held=1')
  assert.equal(w.calls[0].url.searchParams.get('moderationStatus'), 'heldForReview')
  await w.ask('POST', '/replies', { comment: 'c1', text: ' Thanks ' })
  assert.deepEqual(JSON.parse(w.sent()[0].init.body), { snippet: { parentId: 'c1', textOriginal: 'Thanks' } })
  // YouTube answers this one without a body.
  w.answers['comments/setModerationStatus'] = () => new Response(null, { status: 204 })
  assert.equal((await w.ask('POST', '/moderation', { comment: 'c1', status: 'rejected' })).ok, true)
  q = w.sent()[0].url.searchParams
  assert.deepEqual([q.get('id'), q.get('moderationStatus')], ['c1', 'rejected'])
  assert.equal((await w.ask('POST', '/moderation', { comment: 'c1,c2', status: 'rejected' })).status, 400)
  assert.equal((await w.ask('POST', '/replies', { comment: 'c1', text: ' ' })).status, 400)
  assert.equal(w.used(), 102)
})
test('a video joins a playlist once', async (t) => {
  const w = await world(t)
  w.answers.playlists = () => Response.json({ items: [{ id: 'PL1', snippet: { title: 'Walks' } }] })
  assert.deepEqual((await w.ask('GET', '/playlists')).playlists, [{ id: 'PL1', title: 'Walks' }])
  assert.equal((await w.ask('POST', '/playlists', { playlist: 'PL1' })).ok, true)
  assert.deepEqual(JSON.parse(w.sent()[0].init.body).snippet, {
    playlistId: 'PL1',
    resourceId: { kind: 'youtube#video', videoId: 'v1' },
  })
  w.answers['GET playlistItems'] = () => Response.json({ items: [{ id: 'x' }] })
  const again = await w.ask('POST', '/playlists', { playlist: 'PL1' })
  assert.match(again.error, /already in/)
  assert.equal(w.sent().length, 0)
})
test('captions arrive whole, and only with times', async (t) => {
  const w = await world(t)
  w.answers.captions = () =>
    Response.json({ items: [{ id: 'k', snippet: { language: 'en', name: '', trackKind: 'asr' } }] })
  assert.deepEqual((await w.ask('GET', '/captions')).captions, [
    { id: 'k', language: 'en', name: '', automatic: true },
  ])
  assert.equal((await w.ask('POST', '/captions', { language: 'hi', text: srt })).ok, true)
  const [{ init, path }] = w.sent()
  assert.equal(path, '/upload/youtube/v3/captions')
  const edge = init.headers['Content-Type'].split('boundary=')[1]
  const parts = init.body.split('--' + edge)
  assert.equal(parts.length, 4)
  assert.deepEqual(JSON.parse(parts[1].split('\r\n\r\n')[1]).snippet, { videoId: 'v1', language: 'hi', name: '' })
  assert.equal(parts[2].split('\r\n\r\n')[1], srt + '\r\n')
  assert.equal(w.used(), 451)
  for (const bad of [{ text: 'Just words' }, { language: 'Hindi!' }])
    assert.equal((await w.ask('POST', '/captions', { language: 'en', text: srt, ...bad })).status, 400)
})
test('the feature needs its own permission, and an account that works', async (t) => {
  const w = await world(t)
  for (const extras of ["''", 'NULL', "'revenue'"]) {
    w.db.exec('UPDATE connected_accounts SET extras=' + extras)
    assert.equal((await w.ask('GET')).code, 'extra')
  }
  w.db.exec("UPDATE connected_accounts SET extras='manage',problem='reconnect'")
  assert.equal((await w.ask('GET')).code, 'reconnect')
  assert.equal(w.calls.length, 0)
  w.db.exec('UPDATE connected_accounts SET problem=NULL')
  w.as('v')
  assert.equal((await w.ask('GET')).status, 404)
  w.as('u')
  w.env.LIMITER = { limit: async () => ({ success: false }) }
  assert.equal((await w.ask('GET')).code, 'busy')
})
test('a refusal says what to do, and an unclear answer is never sent again', async (t) => {
  const w = await world(t)
  const reply = { comment: 'c1', text: 'Hi' }
  for (const [answer, status, text] of [
    [() => refuse(403, 'commentsDisabled'), 409, /turned off/],
    [() => refuse(403, 'insufficientPermissions'), 409, /Allow PostDrop/],
    [() => refuse(403, 'quotaExceeded'), 429, /used up/],
    [() => refuse(401, 'authError'), 409, /Reconnect/],
    [() => refuse(404, 'commentNotFound'), 404, /can’t find/],
    [() => refuse(400, 'whatever'), 409, /didn’t allow/],
    [() => refuse(500, 'backendError'), 503, /may or may not/],
    [() => { throw TypeError('fetch failed') }, 503, /may or may not/],
  ]) {
    w.answers.comments = answer
    const r = await w.ask('POST', '/replies', reply)
    assert.equal(r.status, status, text)
    assert.match(r.error, text)
    assert.equal(w.sent().length, 1)
  }
  w.answers.commentThreads = () => refuse(500, 'backendError')
  assert.match((await w.ask('GET', '/comments')).error, /isn’t responding/)
  assert.doesNotMatch(w.logs.join(), /access-E1/)
})
test('changes never use up what posting needs, and nobody takes it all', async (t) => {
  const w = await world(t)
  for (let i = 0; i < each / 50; i++) await spend(w.env, 'u', 50)
  await assert.rejects(spend(w.env, 'u', 50), /today’s limit/)
  let n = each
  for (let i = 0; n + 500 <= everyone; i++, n += 500) await spend(w.env, 'other' + i, 500)
  await assert.rejects(spend(w.env, 'last', 500), /today’s limit/)
  assert.ok(w.used() <= everyone)
  // Refused before anything is sent.
  assert.equal((await w.ask('POST', '/replies', { comment: 'c1', text: 'Hi' })).status, 429)
  assert.equal(w.calls.length, 0)
  for (const path of ['', '/comments', '/playlists', '/captions']) {
    const r = await w.ask('GET', path)
    assert.deepEqual([r.status, r.code], [429, 'busy'], path)
    assert.equal(w.calls.length, 0, path)
  }
  w.db.exec("UPDATE youtube_quota SET day='2020-01-01'")
  await retain(w.env)
  assert.equal(w.used(), 0)
})
test('more access is only asked for by name, and a renewal keeps it', async (t) => {
  const w = await world(t)
  const scopes = async (body) => {
    const r = await w.call('/connect/youtube', body)
    return new URL(r.body.url).searchParams.get('scope').split(' ')
  }
  w.db.exec('UPDATE connected_accounts SET extras=NULL')
  assert.equal((await scopes({})).length, 5)
  assert.equal((await scopes({ account: w.id })).length, 5)
  assert.ok((await scopes({ account: w.id, extras: ['manage'] })).includes(force))
  w.db.exec("UPDATE connected_accounts SET extras='manage'")
  const both = await scopes({ account: w.id, extras: ['revenue'] })
  assert.equal(both.length, 7)
  assert.ok(both.includes(force) && both.some((s) => s.endsWith('yt-analytics-monetary.readonly')))
  assert.equal((await w.call('/connect/youtube', { extras: ['everything'] })).status, 400)
  const ig = await w.call('/connect/instagram', { extras: ['manage'] })
  assert.doesNotMatch(ig.body.url, /force-ssl/)
  assert.deepEqual((await w.call('/accounts', null, 'GET')).body.accounts[0].extras, ['manage'])
  // What Google really granted is what counts, and older numbers go.
  w.db.exec(`INSERT INTO account_insights VALUES('${w.id}','overview:30',1,'{}')`)
  const grant = '99999999-9999-4999-8999-999999999999'
  w.db.prepare(
    "INSERT INTO oauth_grants(id,owner,session,updated,provider,mode,external,label,secret,expires,stage,insights,extras) VALUES(?,'u','s',?,'youtube','live','E1','L','x',1,'preview',1,'revenue')",
  ).run(grant, Date.now())
  assert.equal((await w.call('/confirm', { id: grant })).status, 200)
  assert.equal(w.db.prepare('SELECT extras FROM connected_accounts').get().extras, 'revenue')
  assert.equal(w.db.prepare('SELECT count(*) n FROM account_insights').get().n, 0)
})
