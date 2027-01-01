// The promise that matters most: whatever goes wrong, a post is never published
// twice, and never called failed when it's out. Made-up providers lose answers,
// refuse, stall and forget, the server crashes before or after it saves, two
// runs of a job overlap, and the creator tries everything they're offered.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as fc from 'fast-check'
import { live, video } from './live.mjs'
import { seal } from '../src/accounts/accounts.ts'
import { begin, tick } from '../src/publishing/jobs.ts'

const size = 20 * 1024 ** 2
const lost = () => {
  throw TypeError('fetch failed')
}
const refuse = (status, error = {}) => Response.json({ error }, { status })
const expired = (status = 401) => refuse(status, { code: 190 })

// Both count what they really published, however they answer. `next` picks what
// goes wrong, and 0 is that nothing does.
function instagram(next) {
  const posts = []
  const published = new Set()
  let containers = 0
  const answer = (url, { method, body }) => {
    const fault = next()
    const { pathname: path } = url
    if (method === 'POST' && path.endsWith('/media')) {
      if (fault === 1) lost()
      if (fault === 2) return refuse(500)
      if (fault === 3) return refuse(400, { code: 100 })
      if (fault === 4) return refuse(400, { code: 4 })
      if (fault === 5) return expired(400)
      return Response.json({ id: 'c' + ++containers })
    }
    if (method === 'POST') {
      if (fault === 1) lost()
      if (fault === 2) return refuse(500)
      if (fault === 3) return refuse(400, { code: 100 })
      if (fault === 4) return refuse(400, { code: 9 })
      if (fault === 5) return refuse(429)
      if (fault === 6) return expired(400)
      const id = body.get('creation_id')
      published.add(id)
      posts.push(id)
      if (fault === 7) lost()
      if (fault === 8) return refuse(400, { code: 2 })
      return Response.json(fault === 9 ? {} : { id: 'p' + posts.length })
    }
    if (!url.searchParams.get('fields').includes('status_code'))
      return fault === 1 ? lost() : Response.json({})
    if (fault === 1) lost()
    if (fault === 2) return refuse(500)
    if (fault === 3) return expired(400)
    if (fault === 4) return refuse(400, { code: 17 })
    // It only says the last two about a Reel that isn't out. That one is out can
    // take a while to show.
    const state = published.has(path.split('/').at(-1))
      ? fault > 4
        ? 'FINISHED'
        : 'PUBLISHED'
      : ({ 5: 'IN_PROGRESS', 6: 'IN_PROGRESS', 7: 'ERROR', 8: 'EXPIRED' }[fault] ??
        'FINISHED')
    return Response.json({ status_code: state })
  }
  return { posts, answer }
}
function youtube(next) {
  const posts = []
  const sessions = []
  const answer = (url, { method, headers }) => {
    const fault = next()
    const { pathname: path } = url
    if (path === '/token')
      return Response.json({ access_token: 'new', expires_in: 3600 })
    if (path === '/upload/youtube/v3/videos') {
      if (fault === 1) lost()
      if (fault === 2) return refuse(503)
      if (fault === 3) return refuse(400, { code: 400 })
      if (fault === 4) return refuse(429)
      if (fault === 5) return expired()
      if (fault === 6) return new Response()
      const location = 'https://www.googleapis.com/session/' + sessions.length
      sessions.push({ got: 0 })
      // The address is lost, so nothing can come of this one.
      if (fault === 7) lost()
      return new Response(null, { headers: { location } })
    }
    if (method === 'PUT') {
      const s = sessions[path.split('/').at(-1)]
      if (fault === 1) lost()
      if (fault === 2) return refuse(500)
      if (fault === 3) return expired()
      if (fault === 4) s.forgotten = true
      if (s.forgotten) return refuse(404)
      const [, from, to] = headers['Content-Range'].match(/^bytes (\d+)-(\d+)\//) ?? []
      // It may keep only the beginning of what it was sent.
      if (from !== undefined && Number(from) === s.got)
        s.got = fault === 5 ? s.got + Math.ceil((to - from) / 2) : Number(to) + 1
      if (s.got === size && !s.video) posts.push((s.video = 'v' + (posts.length + 1)))
      if (fault === 6) lost()
      if (fault === 7) return refuse(503)
      return s.video
        ? Response.json({ id: s.video })
        : new Response(null, {
            status: 308,
            headers: s.got ? { range: 'bytes=0-' + (s.got - 1) } : {},
          })
    }
    if (fault === 1) lost()
    if (fault === 2) return refuse(500)
    if (fault === 3) return expired()
    if (fault === 4) return Response.json({ items: [] })
    const uploadStatus = { 5: 'uploaded', 6: 'uploaded', 7: 'failed' }[fault] ?? 'processed'
    return Response.json({ items: [{ status: { uploadStatus, privacyStatus: 'public' } }] })
  }
  return { posts, answer }
}

// It can't be asked whether a post is out, so a lost answer stays a question.
function linkedin(next) {
  const posts = []
  const answer = (url, { method }) => {
    const fault = next()
    const { pathname: path } = url
    if (fault === 1) lost()
    if (fault === 2) return refuse(500)
    if (fault === 3) return Response.json({ code: 'ILLEGAL_ARGUMENT' }, { status: 400 })
    if (fault === 4) return Response.json({}, { status: 429 })
    if (fault === 5) return Response.json({}, { status: 401 })
    if (path === '/rest/posts') {
      posts.push('p')
      if (fault === 6) lost()
      if (fault === 7) return refuse(504)
      return new Response(null, {
        status: 201,
        headers: fault === 8 ? {} : { 'x-restli-id': 'urn:li:share:' + posts.length },
      })
    }
    if (method === 'PUT')
      return new Response(null, { headers: fault === 6 ? {} : { etag: 'e' } })
    if (method === 'GET')
      return Response.json({
        status: { 6: 'PROCESSING', 7: 'PROCESSING_FAILED' }[fault] ?? 'AVAILABLE',
      })
    if (url.search.includes('finalize')) return new Response(null)
    const half = size / 2
    return Response.json({
      value: {
        video: 'urn:li:video:C1',
        uploadToken: '',
        uploadUrlsExpireAt: Date.now() + 86400000,
        uploadInstructions: [0, half].map((firstByte) => ({
          uploadUrl: 'https://www.linkedin.com/dms-uploads/' + firstByte,
          firstByte,
          lastByte: firstByte + half - 1,
        })),
      },
    })
  }
  return { posts, answer }
}
// Saving what was reached fails before or after it's stored.
function crashing(DB, next) {
  const run = async (fn) => {
    const fault = next()
    if (fault === 1) throw Error('D1 is down')
    const result = await fn()
    if (fault === 2) throw Error('The answer of D1 was lost')
    return result
  }
  const statement = (s) => ({
    ...s,
    bind: (...args) => statement(s.bind(...args)),
    run: () => run(s.run),
  })
  return {
    prepare: (sql) =>
      sql.startsWith('UPDATE publish_jobs') ? statement(DB.prepare(sql)) : DB.prepare(sql),
    batch: (list) => run(() => DB.batch(list)),
  }
}

async function play(t, provider, tape) {
  t.mock.reset()
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-06-10T12:00Z') })
  let at = 0
  // Once the tape is over, everything works.
  const next = () => tape[at++] ?? 0
  const w = live(t)
  w.db.prepare('UPDATE media_assets SET size=? WHERE id=?').run(size, video)
  w.env.MEDIA.get = async () => ({ arrayBuffer: async () => new ArrayBuffer(1) })
  const account = await w.connect('u', provider, 'E1')
  const { secret } = w.db.prepare('SELECT secret FROM connected_accounts').get()
  const post = w.post([[provider, account]], {
    privacy: 'public',
    linkedin: true,
    commentary: 'Hi',
  })
  const { posts, answer } = { instagram, youtube, linkedin }[provider](next)
  w.on(answer)
  const server = { ...w.env, DB: crashing(w.env.DB, next) }
  const { body } = await w.send(post, provider, 'E1')
  assert.ok(body.id, body.error)
  const { id } = body
  const wait = (ms) => t.mock.timers.setTime(Date.now() + ms)
  const patch = (action) =>
    w.call('/jobs/' + id, { action, version: w.read(id).version, snapshot: post.draft }, 'PATCH')
  const attempt = async (fn) => {
    try {
      return await fn()
    } catch {
      // The workflow runs a step again when it throws.
      return 1000
    }
  }
  let tries = 0
  for (let step = 0; step < 600; step++) {
    const j = w.read(id)
    assert.ok(posts.length <= 1, 'Published twice')
    if (j.status === 'scheduled') {
      // It's possible to change one's mind, but not to start over that way.
      if (next() === 9) {
        assert.equal((await patch('cancel')).status, 200)
        if ((await patch('retry')).status !== 200) return { status: 'canceled', posts }
        continue
      }
      await attempt(() => begin(server, id, j.version))
      wait(1000)
    } else if (['uploading', 'processing'].includes(j.status)) {
      // Publishing can be switched off at any moment.
      server.ALLOW_PUBLISH = String(next() !== 8)
      const run = () => attempt(() => tick(server, id, j.version))
      // A run that was thought to be dead can still be going.
      const waits = await Promise.all(next() === 9 ? [run(), run()] : [run()])
      wait(Math.max(1000, ...waits.map(Number)))
    } else if (j.status === 'published') {
      assert.equal(posts.length, 1, 'Called published, but it isn’t')
      return { status: j.status, posts }
    } else {
      // Only a failed post can start over, so nothing of it may be out.
      if (j.status === 'failed') assert.equal(posts.length, 0, 'Called failed, but it’s out')
      if (!(j.status === 'failed' || j.fix) || ++tries > 6) return { status: j.status, posts }
      w.db
        .prepare('UPDATE connected_accounts SET problem=NULL,secret=?,expires=?')
        .run(secret, Date.now() + 40 * 86400000)
      wait(3600000)
      const { status, body } = await patch(j.fix ? 'resume' : 'retry')
      assert.equal(status, 200, body.error)
    }
  }
  assert.fail(`Never ended: ${JSON.stringify(w.read(id))}`)
}
// Half of the time nothing goes wrong, so that posts get far enough for the rest.
const tape = fc.array(
  fc.oneof({ weight: 1, arbitrary: fc.constant(0) }, { weight: 1, arbitrary: fc.nat(9) }),
  { minLength: 20, maxLength: 80 },
)
for (const provider of ['instagram', 'youtube', 'linkedin'])
  test(`${provider}: whatever goes wrong, a post is out once at most`, async (t) => {
    const ends = {}
    await fc.assert(
      fc.asyncProperty(tape, async (faults) => {
        const { status } = await play(t, provider, faults)
        ends[status] = (ends[status] ?? 0) + 1
      }),
      { numRuns: 800 },
    )
    assert.equal((await play(t, provider, [])).status, 'published')
    // Each way for it to end was reached, or this would prove little.
    for (const status of ['published', 'attention', 'canceled'])
      assert.ok(ends[status] > 0, `${status}: ${JSON.stringify(ends)}`)
    t.diagnostic(JSON.stringify(ends))
  })

// Found by the test above. A step that takes too long is started again, while
// the first try may still send the end of the video.
test('a run left behind by another can’t call a video failed that is out', async (t) => {
  const w = live(t)
  await w.connect('u', 'youtube', 'E1')
  const id = w.job({ status: 'uploading', due: Date.now() - 1000 })
  const session = await seal(w.env, id, 'https://www.googleapis.com/session')
  const store = (checkpoint) =>
    w.db.prepare('UPDATE publish_jobs SET checkpoint=? WHERE id=?').run(JSON.stringify(checkpoint), id)
  store({ session })
  w.on(() => {
    // Meanwhile the other run has sent the last bytes, and its answer was lost.
    store({ session, at: 0, last: true })
    // YouTube no longer lists an upload that is over.
    return refuse(404)
  })
  assert.ok(await tick(w.env, id, 1), 'It has to look again')
  assert.equal(w.read(id).status, 'uploading')
  assert.equal(w.db.prepare('SELECT count(*) AS n FROM publish_attempts').get().n, 0)
  assert.equal(await tick(w.env, id, 1), false)
  assert.deepEqual([w.read(id).status, w.read(id).fix], ['attention', 'resume'])
})
