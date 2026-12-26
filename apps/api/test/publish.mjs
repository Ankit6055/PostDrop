import test from 'node:test'
import assert from 'node:assert/strict'
import { creator, request } from './session.mjs'
import { api, draft, video, upload } from './media.mjs'
import { connect } from './accounts.mjs'
import { advance } from '../src/publishing/providers.ts'
import { seal, professional, unseal } from '../src/accounts/accounts.ts'
export async function setup(seconds = 4) {
  const { cookie } = await creator()
  const post = crypto.randomUUID()
  const accounts = []
  for (const p of ['instagram', 'youtube'])
    accounts.push(await connect(cookie, p))
  const a = await upload(cookie, video(seconds))
  const body = draft(a.id, accounts)
  await api('/posts/' + post, cookie, body, 'PUT')
  const job = (provider) => ({
    post,
    provider,
    external: 'demo-' + provider,
    confirm: true,
    snapshot: body,
  })
  return { post, cookie, job, accounts }
}
export async function until(cookie, test) {
  for (let i = 0; i < 80; i++) {
    const rows = await api('/jobs', cookie)
    if (test(rows)) return rows
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  assert.fail('Jobs timed out ' + JSON.stringify(await api('/jobs', cookie)))
}
test('atomic duplicate protection and independent destination validation', async () => {
  const { cookie, job } = await setup(2)
  const send = () => api('/jobs', cookie, job('youtube'))
  const [a, b] = await Promise.all([send(), send()])
  assert.equal(a.id, b.id)
  assert.equal((await request('/jobs', cookie, job('instagram'))).status, 400)
  const rows = await until(cookie, (r) => r[0]?.status === 'published')
  assert.equal(rows.length, 1)
  assert.deepEqual(await api('/jobs', (await creator()).cookie), [])
})
const e = {
  TOKEN_KEY: btoa('a'.repeat(32)),
  IG_VERSION: 'v25.0',
  MEDIA: { get: async () => ({ arrayBuffer: async () => new ArrayBuffer(4) }) },
}
test('reject personal accounts and tampered token context', async () => {
  assert.throws(() => professional('PERSONAL'))
  const cipher = await seal(e, 'a', 'secret')
  await assert.rejects(unseal(e, 'b', cipher))
})
test('lost Reel response reconciles container or stays unknown, never republishes', async (t) => {
  const cp = { container: '123' }
  let sends = 0,
    state = 'FINISHED',
    saved
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('/media_publish')) {
      sends++
      throw Error('lost')
    }
    return Response.json({ status_code: state })
  })
  const run = () =>
    advance(
      e,
      { provider: 'instagram', metadata: '{}' },
      {},
      'token',
      cp,
      async () => {
        saved = cp.sending
      },
    )
  await assert.rejects(run)
  assert.ok(saved)
  // The answer may only be late, so keep looking for a while.
  assert.equal((await run()).status, 'processing')
  cp.sending -= 300000
  const lost = await run()
  assert.equal(lost.status, 'attention')
  assert.equal(lost.fix, 'resume')
  state = 'PUBLISHED'
  assert.equal((await run()).status, 'published')
  assert.equal(sends, 1)
})
test('lost YouTube response probes encrypted session and polls processing', async (t) => {
  const cp = {
    session: await seal(e, 'job', 'https://www.googleapis.com/upload/sample'),
  }
  let sent = 0
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.includes('/videos?'))
      return Response.json({
        items: [{ status: { uploadStatus: 'processed' } }],
      })
    if (init.headers['Content-Range'] === 'bytes */4')
      return sent
        ? Response.json({ id: 'result' })
        : new Response(null, { status: 308 })
    sent++
    throw Error('lost')
  })
  const run = () =>
    advance(
      e,
      { id: 'job', provider: 'youtube', metadata: '{}' },
      { size: 4 },
      'token',
      cp,
      async () => {},
    )
  await assert.rejects(run)
  assert.equal((await run()).status, 'processing')
  assert.equal((await run()).remote, 'result')
  assert.equal(sent, 1)
})
