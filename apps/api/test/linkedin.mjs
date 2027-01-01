// LinkedIn from connecting to statistics, against answers as its pages describe
// them. Nothing here was seen from the real one.
import test from 'node:test'
import assert from 'node:assert/strict'
import { day, live, text } from './live.mjs'
import { access, seal } from '../src/accounts/accounts.ts'
import { asker } from '../src/insights/ask.ts'
import * as statistics from '../src/insights/linkedin.ts'
import { headersFor } from '../src/linkedin.ts'
import { retain } from '../src/accounts/retention.ts'
import { judge } from '../src/media/video.ts'
import { tick } from '../src/publishing/jobs.ts'
import { little } from '../src/publishing/text.ts'

const urn = 'urn:li:share:77'
const size = 80_000
const upload = (extra) => ({
  value: {
    video: 'urn:li:video:C1',
    uploadToken: 'tok',
    uploadUrlsExpireAt: Date.now() + day,
    uploadInstructions: [
      { uploadUrl: 'https://www.linkedin.com/dms-uploads/1', firstByte: 0, lastByte: 49_999 },
      { uploadUrl: 'https://www.linkedin.com/dms-uploads/2', firstByte: 50_000, lastByte: 79_999 },
    ],
    ...extra,
  },
})
// Answers each kind of request, unless a test has something else to say.
const usual = (other = {}) => (u, init) => {
  const kind =
    u.pathname === '/rest/posts'
      ? 'post'
      : init.method === 'PUT'
        ? 'put'
        : u.search.includes('initialize')
          ? 'start'
          : u.search.includes('finalize')
            ? 'end'
            : 'look'
  return (
    other[kind]?.(u, init) ??
    {
      start: () => Response.json(upload()),
      put: () => new Response(null, {
        // Its pages show both forms.
        headers: { etag: u.pathname.endsWith('1') ? '"tag1"' : 'tag' + u.pathname.at(-1) },
      }),
      end: () => new Response(null),
      look: () => Response.json({ status: 'AVAILABLE' }),
      post: () => new Response(null, { status: 201, headers: { 'x-restli-id': urn } }),
    }[kind]()
  )
}
async function world(t) {
  const w = live(t)
  w.db.prepare('UPDATE media_assets SET size=?').run(size)
  const ranges = []
  w.env.MEDIA.get = async (_, options) => {
    ranges.push(options?.range)
    return { arrayBuffer: async () => new ArrayBuffer(4) }
  }
  const account = await w.connect('u', 'linkedin', 'M1')
  const start = (metadata, extra) => {
    const id = w.job({
      provider: 'linkedin',
      external: 'M1',
      status: 'uploading',
      due: Date.now() - 1000,
      metadata: { ...text, linkedin: true, commentary: 'Hi #you (all)', ...metadata },
      ...extra,
    })
    w.db.prepare('UPDATE publish_jobs SET started=? WHERE id=?').run(Date.now(), id)
    return id
  }
  const run = async (id, steps = 8) => {
    for (let n = 0; n < steps; n++) {
      const { status, version } = w.read(id)
      if (!['uploading', 'processing'].includes(status)) break
      await tick(w.env, id, version)
    }
    return w.read(id)
  }
  return { ...w, account, ranges, start, run }
}

test('a video goes up in LinkedIn’s own parts, and then the post', async (t) => {
  const w = await world(t)
  w.on(usual())
  const j = await w.run(w.start({ viewers: 'connections' }))
  assert.equal(j.status, 'published', j.reason)
  assert.equal(j.remote, urn)
  assert.equal(j.link, `https://www.linkedin.com/feed/update/${urn}/`)
  assert.deepEqual(w.ranges, [{ offset: 0, length: 50_000 }, { offset: 50_000, length: 30_000 }])
  const body = (part) => JSON.parse(w.calls.find((c) => (c.path + c.url.search).includes(part)).init.body)
  assert.deepEqual(body('finalize').finalizeUploadRequest, {
    video: 'urn:li:video:C1',
    uploadToken: 'tok',
    uploadedPartIds: ['tag1', 'tag2'],
  })
  const sent = body('/rest/posts')
  assert.equal(sent.author, 'urn:li:person:M1')
  assert.equal(sent.visibility, 'CONNECTIONS')
  assert.equal(sent.commentary, String.raw`Hi {hashtag|\#|you} \(all\)`)
  assert.equal(sent.content.media.id, 'urn:li:video:C1')
  for (const { init } of w.calls) {
    const own = init.method === 'PUT'
    assert.equal('Authorization' in init.headers, !own)
    if (!own) assert.equal(init.headers['LinkedIn-Version'], '202611')
  }
})
test('a cover goes along, and one it refuses stops the post', async (t) => {
  const still = { id: '33333333-3333-4333-8333-333333333333', at: null }
  const thumbnailUploadUrl = 'https://www.linkedin.com/dms-uploads/9'
  for (const ok of [true, false]) {
    const w = await world(t)
    w.on(
      usual({
        start: () => Response.json(upload({ thumbnailUploadUrl })),
        put: (u) => (!ok && u.pathname.endsWith('9') ? new Response(null, { status: 400 }) : undefined),
      }),
    )
    const j = await w.run(w.start({ still }))
    assert.equal(j.status, ok ? 'published' : 'failed')
    assert.equal(w.calls.some((c) => c.path === '/rest/posts'), ok)
    t.mock.reset()
  }
})
test('what LinkedIn refuses is told apart', async (t) => {
  const refuse = (status, body = {}, headers) => () => Response.json(body, { status, headers })
  for (const [other, status, reason] of [
    [{ start: refuse(401) }, 'attention', /econnect/],
    [{ start: refuse(426) }, 'failed', /Your account is fine|your account is fine/],
    [{ start: refuse(429) }, 'failed', /midnight UTC/],
    [{ start: refuse(429, {}, { 'retry-after': '90' }) }, 'uploading', null],
    [{ start: () => Response.json(upload({ uploadInstructions: [] })) }, 'failed', null],
    [{ start: () => Response.json(upload({ uploadInstructions: [{ uploadUrl: 'https://evil.example/', firstByte: 0, lastByte: 79_999 }] })) }, 'failed', null],
    [{ put: refuse(400) }, 'failed', /couldn’t be uploaded/],
    [{ put: () => new Response(null) }, 'failed', /couldn’t be uploaded/],
    [{ end: refuse(400) }, 'failed', null],
    [{ look: () => Response.json({ status: 'PROCESSING_FAILED' }) }, 'failed', /couldn’t process/],
    [{ look: refuse(404) }, 'failed', /couldn’t process/],
    // An app that may only post can't look.
    [{ look: refuse(403) }, 'published', null],
    [{ post: refuse(422, { errorDetails: { inputErrors: [{ code: 'FIELD_LENGTH_TOO_LONG' }] } }) }, 'failed', /too long/],
    [{ post: refuse(500) }, 'attention', /may or may not be out/],
    [{ post: () => { throw TypeError('fetch failed') } }, 'attention', /may or may not be out/],
    [{ post: () => new Response(null, { status: 201 }) }, 'published', null],
  ]) {
    const w = await world(t)
    w.on(usual(other))
    const j = await w.run(w.start(), 30)
    const name = JSON.stringify([Object.keys(other), status, reason?.source, j.reason])
    assert.equal(j.status, status, name)
    if (reason) assert.match(j.reason, reason, name)
    if (other.post && status === 'attention') assert.equal(j.fix, null)
    assert.ok(w.calls.filter((c) => c.path === '/rest/posts').length <= 1)
    assert.doesNotMatch(w.logs.join(), /access-M1|refresh-M1|dms-uploads/)
    t.mock.reset()
  }
})
test('a last part may end beyond the file', async (t) => {
  const w = await world(t)
  const uploadInstructions = [
    { uploadUrl: 'https://www.linkedin.com/dms-uploads/1', firstByte: 0, lastByte: 4_194_303 },
  ]
  w.on(usual({ start: () => Response.json(upload({ uploadInstructions })) }))
  assert.equal((await w.run(w.start())).status, 'published')
  assert.deepEqual(w.ranges, [{ offset: 0, length: size }])
})
test('addresses that ran out are asked for again', async (t) => {
  const w = await world(t)
  let starts = 0
  w.on(usual({ start: () => Response.json(upload(starts++ ? {} : { uploadUrlsExpireAt: Date.now() })) }))
  assert.equal((await w.run(w.start())).status, 'published')
  assert.equal(starts, 2)
})
test('both kinds of app connect, each with its own permissions', async (t) => {
  for (const approved of [false, true]) {
    const w = live(t)
    if (approved) w.env.LI_ANALYTICS = 'true'
    const { body } = await w.call('/connect/linkedin', {})
    const asked = new URL(body.url)
    assert.equal(asked.origin, 'https://www.linkedin.com')
    const scope = asked.searchParams.get('scope')
    assert.equal(scope.includes('r_member_postAnalytics'), approved)
    assert.equal(scope.includes('openid'), !approved)
    w.on((u) =>
      u.pathname.endsWith('accessToken')
        ? Response.json({
            access_token: 'a',
            expires_in: 5184000,
            scope: scope.replaceAll(' ', ','),
            ...(approved && { refresh_token: 'r' }),
          })
        : Response.json(
            u.pathname === '/v2/me'
              ? { id: 'M1', localizedFirstName: 'Ann', localizedLastName: 'Lee' }
              : { sub: 'M1', name: 'Ann Lee' },
          ),
    )
    await w.call('/connect/linkedin/callback?code=c&state=' + asked.searchParams.get('state'), null, 'GET')
    const { pending } = (await w.call('/accounts', null, 'GET')).body
    assert.deepEqual(pending.map((a) => [a.external, a.label]), [['M1', 'Ann Lee']])
    t.mock.reset()
  }
})
test('access is renewed where LinkedIn lets PostDrop, and otherwise has an end', async (t) => {
  const w = await world(t)
  const list = async () => (await w.call('/accounts', null, 'GET')).body.accounts[0]
  const shown = await list()
  assert.ok(shown.expires > Date.now() + 365 * day)
  assert.equal(shown.posting, true)
  const ends = Date.now() + 5 * day
  for (const [token, expires] of [
    [{ access: 'a', refresh: 'r', ends }, ends],
    [{ access: 'a' }, w.db.prepare('SELECT expires FROM connected_accounts').get().expires],
  ]) {
    const secret = await seal(w.env, 'linkedinM1', token)
    w.db.prepare('UPDATE connected_accounts SET secret=?').run(secret)
    assert.equal((await list()).expires, expires)
  }
  w.db
    .prepare('UPDATE connected_accounts SET secret=?')
    .run(await seal(w.env, 'linkedinM1', { access: 'a', refresh: 'r', ends }))
  assert.equal('secret' in shown, false)
  w.db.exec('UPDATE connected_accounts SET expires=0')
  const account = () => w.db.prepare('SELECT * FROM connected_accounts').get()
  w.on(() => Response.json({ access_token: 'new', expires_in: 5184000 }))
  assert.equal(await access(w.env, account()), 'new')
  w.db.exec('UPDATE connected_accounts SET expires=0')
  w.on(() => Response.json({ error: 'invalid_grant' }, { status: 400 }))
  await assert.rejects(access(w.env, account()), { code: 'reconnect' })
  w.on(() => Response.json({ error: 'invalid_client' }, { status: 401 }))
  await assert.rejects(access(w.env, account()), { code: 'setup' })
})
test('a post needs text', async (t) => {
  const w = await world(t)
  const post = w.post([['linkedin', w.account]], { linkedin: true, commentary: ' ' })
  const { status, body } = await w.send(post, 'linkedin', 'M1')
  assert.equal(status, 400)
  assert.match(body.error, /Write something/)
})
test('text keeps its meaning in LinkedIn’s markup', () => {
  assert.equal(little('#a1 #1 x#y https://a.b/#c'), String.raw`{hashtag|\#|a1} \#1 x\#y https://a.b/\#c`)
  assert.equal(little('#café_1'), String.raw`{hashtag|\#|café\_1}`)
  assert.equal(little('a|b {c} @d [e] <f> *g* ~h \\'), String.raw`a\|b \{c\} \@d \[e\] \<f\> \*g\* \~h \\`)
})
test('LinkedIn’s limits on a video', () => {
  const facts = { width: 1080, height: 1920, duration: 10, codec: 'avc', fps: 30, audio: null }
  const say = (extra, size = 1e6) => judge({ ...facts, ...extra }, size).linkedin
  assert.equal(say({}), '')
  assert.match(say({ mov: true }), /needs an MP4/)
  assert.match(say({}, 600e6), /500 MB/)
  assert.match(say({}, 100), /75 KB/)
  assert.match(say({ duration: 2 }), /at least 3/)
  assert.match(say({ duration: 1900 }), /30 minutes/)
})
test('statistics are about the profile, and posts that went out from here', async (t) => {
  const w = await world(t)
  const metadata = { ...text, commentary: 'First line\nSecond' }
  w.job({ provider: 'linkedin', external: 'M1', status: 'published', remote: urn, metadata, due: Date.now() - 2 * day })
  w.job({ provider: 'linkedin', external: 'Other', status: 'published', remote: 'urn:li:share:88', metadata, due: Date.now() - day })
  const a = w.db.prepare('SELECT * FROM connected_accounts').get()
  const ask = () => asker('token', headersFor(w.env))
  w.on((u) => {
    if (u.pathname.endsWith('memberFollowersCount'))
      return Response.json({ elements: [{ memberFollowersCount: 12 }] })
    const q = u.searchParams
    if (q.get('aggregation') === 'DAILY') return Response.json({ elements: [] })
    return Response.json({ elements: [{ count: q.get('queryType') === 'VIDEO_WATCH_TIME' ? 120000 : 5 }] })
  })
  const all = await statistics.overview(ask(), 7)
  assert.equal(all.followers, 12)
  assert.deepEqual(all.totals.views, { now: 5, before: 5 })
  assert.deepEqual(all.totals.interactions, { now: 20, before: 20 })
  const list = await statistics.posts(w.env, a, ask(), 7, Date.now() - 7 * day)
  assert.deepEqual(list.posts.map((p) => [p.id, p.title, p.stats.plays]), [[urn, 'First line', 5]])
  assert.equal((await statistics.latest(w.env, a, ask())).posts.length, 1)
  // The eighth and ninth newest went out together.
  const from = Date.now() - 3 * day
  for (let n = 0; n < 9; n++)
    w.job({ provider: 'linkedin', external: 'M1', status: 'published', remote: 'urn:li:share:10' + n, metadata, due: from - Math.min(n, 7) * 1000 })
  const some = (older) => statistics.posts(w.env, a, ask(), 7, Date.now() - 7 * day, older)
  const first = await some(from + 1)
  assert.equal(first.posts.length, 7)
  const next = await some(first.older)
  assert.equal(next.posts.length, 2)
  assert.equal(next.more, false)
  const keep = w.db.prepare("INSERT INTO account_insights VALUES(?,?,?,'{}')")
  keep.run(a.id, 'old', Date.now() - 0.95 * day)
  keep.run(a.id, 'new', Date.now() - day / 2)
  await retain(w.env)
  assert.deepEqual(w.db.prepare('SELECT * FROM account_insights').all().map((x) => x.at > Date.now() - 0.9 * day), [true])
  const one = await statistics.detail(w.env, a, ask(), 7, urn)
  assert.equal(one.now.minutes, 2)
  assert.equal(await statistics.detail(w.env, a, ask(), 7, 'urn:li:share:88'), null)
  const entity = w.calls.find((c) => c.url.search.includes('q=entity'))
  assert.ok(entity.url.search.includes('entity=(share:urn%3Ali%3Ashare%3A77)'))
  w.on(() => Response.json({}, { status: 403 }))
  await assert.rejects(statistics.overview(ask(), 7), { code: 'statistics' })
})
