// The page's side of the API: errors a person can read, uploads that go on
// where they stopped, and unsaved work that outlives a sign-in. The browser is
// made up, so that everything in it can fail.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { setImmediate as settled } from 'node:timers/promises'
import { api, endSession, patiently, upload } from '../src/shared/api.ts'
import { forget, forgetAll, recall, release, remember } from '../src/shared/keep.ts'
import { empty } from '../src/compose/draft.ts'
import { learn, withUsual } from '../src/compose/usual.ts'

const define = (name, value) =>
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
class Store {
  #data = new Map()
  blocked = false
  #use(fn) {
    if (this.blocked) throw new DOMException('Blocked', 'SecurityError')
    return fn()
  }
  getItem = (key) => this.#use(() => this.#data.get(key) ?? null)
  setItem = (key, value) => this.#use(() => void this.#data.set(key, String(value)))
  removeItem = (key) => this.#use(() => void this.#data.delete(key))
}
// A new tab, and where it was sent since.
function page() {
  const went = []
  define('sessionStorage', new Store())
  define('localStorage', new Store())
  define('location', { replace: (to) => went.push(to) })
  return went
}
const answers = (t, fn) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, ...init })
    return fn(url, init)
  })
  return calls
}

// First, since a page that is left stays left.
test('a refresh starts over, while leaving by itself keeps the work once', () => {
  page()
  const work = { user: 'u', id: '1' }
  sessionStorage.setItem('postdrop-work', JSON.stringify(work))
  // React may read it more than once before the view shows.
  assert.deepEqual(recall('u'), work)
  assert.deepEqual(recall('u'), work)
  remember(work)
  assert.equal(recall('u'), null)
  release()
  assert.deepEqual(recall('u'), work)
  // What changes on the way out is kept too.
  remember({ ...work, slot: 5 })
  assert.deepEqual(recall('u'), { ...work, slot: 5 })
})
test('Chat and Create keep their work apart', () => {
  page()
  const [mine, chat] = [{ user: 'u', id: '1' }, { user: 'u', plan: 1 }]
  remember(mine)
  remember(chat, 'chat')
  assert.deepEqual(recall('u', 'chat'), chat)
  assert.deepEqual(recall('u'), mine)
  remember(chat, 'chat')
  forget()
  assert.equal(recall('u'), null)
  assert.deepEqual(recall('u', 'chat'), chat)
  remember(chat, 'chat')
  forgetAll()
  assert.equal(recall('u', 'chat'), null)
})
test('a request sends JSON or a file, and resolves to the answer', async (t) => {
  page()
  const calls = answers(t, () => Response.json({ ok: true }))
  assert.deepEqual(await api('/posts'), { ok: true })
  await api('/posts', { a: 1 })
  await api('/posts/1', undefined, 'DELETE')
  const file = new Blob(['x'], { type: 'image/jpeg' })
  await api('/images', file)
  assert.deepEqual(
    calls.map((c) => [c.url, c.method, c.headers['Content-Type'], c.body]),
    [
      ['/api/posts', 'GET', 'application/json', undefined],
      ['/api/posts', 'POST', 'application/json', '{"a":1}'],
      ['/api/posts/1', 'DELETE', 'application/json', undefined],
      ['/api/images', 'POST', 'image/jpeg', file],
    ],
  )
})
test('whatever goes wrong with a request, there is a sentence to show', async (t) => {
  const went = page()
  const html = () => new Response('<h1>Bad gateway</h1>', { status: 502 })
  for (const [answer, message, status] of [
    [() => { throw TypeError('Failed to fetch') }, /^Can’t reach PostDrop/],
    [html, /^PostDrop is unavailable/, 502],
    [() => new Response('<!doctype html>'), /^PostDrop is unavailable/, 200],
    [() => Response.json({ error: 'Choose a video' }, { status: 400 }), /^Choose a video$/, 400],
    [() => Response.json({ error: 'No', code: 'busy' }, { status: 429 }), /^No$/, 429],
  ]) {
    answers(t, answer)
    const error = await api('/posts').catch((e) => e)
    assert.ok(error instanceof Error)
    assert.match(error.message, message)
    assert.equal(error.status, status)
    if (status === 429) assert.equal(error.code, 'busy')
  }
  assert.deepEqual(went, [])
})
test('what the page asks by itself is tried again before it fails', async (t) => {
  page()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  // Answers in turn, and the last one from then on.
  const ask = async (...replies) => {
    const calls = answers(t, () => (replies.length > 1 ? replies.shift() : replies[0])())
    let result
    patiently(() => api('/jobs')).then((x) => (result = x), (e) => (result = e))
    const waits = []
    await settled()
    while (!result && waits.length < 30) {
      t.mock.timers.tick(1000)
      waits.push(1)
      await settled()
    }
    return [result, calls.length, waits.length]
  }
  const lost = () => { throw TypeError('Failed to fetch') }
  const down = () => new Response('', { status: 502 })
  const fine = () => Response.json(['post'])
  assert.deepEqual(await ask(fine), [['post'], 1, 0])
  assert.deepEqual(await ask(lost, fine), [['post'], 2, 2])
  assert.deepEqual(await ask(lost, down, lost, fine), [['post'], 4, 14])
  const [error, tries, seconds] = await ask(lost)
  assert.match(error.message, /^Can’t reach PostDrop/)
  assert.deepEqual([tries, seconds], [4, 14])
  // An answer that says no would be the same again.
  for (const status of [400, 401, 429]) {
    const [refused, once] = await ask(() => Response.json({ error: 'No' }, { status }))
    assert.deepEqual([refused.message, once], ['No', 1])
  }
})
test('a session that ran out leads to sign-in, one ended on purpose leads home', async (t) => {
  const went = page()
  answers(t, () => Response.json({ error: 'Sign in again' }, { status: 401 }))
  await assert.rejects(api('/posts'), /Sign in again/)
  localStorage.setItem('postdrop-session', 'ended 1')
  await assert.rejects(api('/posts'))
  localStorage.blocked = true
  await assert.rejects(api('/posts'))
  const expired = '/sign-in?error=session_ended'
  assert.deepEqual(went, [expired, '/', expired])
})
test('signing out forgets the work here and in other tabs, once it worked', async (t) => {
  const went = page()
  const work = { user: 'u', id: '1' }
  remember(work)
  assert.equal(await endSession(async () => 'Can’t reach PostDrop.'), 'Can’t reach PostDrop.')
  assert.deepEqual(recall('u'), work)
  assert.deepEqual(went, [])
  remember(work)
  answers(t, () => Response.json({}, { status: 401 }))
  await endSession(async () => {
    // A request that is refused meanwhile doesn't lead anywhere else.
    await assert.rejects(api('/jobs'))
    return undefined
  })
  assert.equal(recall('u'), null)
  assert.match(localStorage.getItem('postdrop-session'), /^ended /)
  assert.deepEqual(went, ['/'])
})
test('signing out works when the browser blocks storage', async () => {
  const went = page()
  localStorage.blocked = sessionStorage.blocked = true
  assert.equal(await endSession(async () => undefined), undefined)
  assert.deepEqual(went, ['/'])
})
test('unsaved work comes back to its owner only, and never breaks the page', async () => {
  page()
  const work = { user: 'u', id: '1', d: { title: 'Kept' }, slot: 5 }
  remember(work)
  assert.deepEqual(recall('u'), work)
  // Someone else signed in, in the same tab. It isn't there for later either.
  remember(work)
  assert.equal(recall('v'), null)
  assert.equal(recall('u'), null)
  for (const broken of ['{', 'null', '5', '[]', '""']) {
    sessionStorage.setItem('postdrop-work', broken)
    assert.equal(recall('u'), null)
    assert.equal(sessionStorage.getItem('postdrop-work'), null)
  }
  sessionStorage.blocked = true
  remember(work)
  forget()
  assert.equal(recall('u'), null)
})

const chunk = 8 * 1024 ** 2
// A server that takes parts, and a connection that can break at one of them.
function receive(t, { have = {}, breaks, times = Infinity, refuse, tag = (part) => `"tag${part}"` } = {}) {
  const got = new Map()
  const steps = []
  const calls = answers(t, async (url, { body }) => {
    const sent = JSON.parse(body)
    steps.push(url.split('/').at(-1))
    if (url === '/api/uploads') return Response.json({ id: '1', chunk, parts: have })
    if (refuse && url.endsWith('/sign'))
      return Response.json({ error: refuse }, { status: 409 })
    if (url.endsWith('/sign')) return Response.json({ url: '/put/' + sent.part })
    return Response.json(url.endsWith('/finish') ? { id: '1', name: 'done' } : { ok: true })
  })
  define(
    'XMLHttpRequest',
    class {
      upload = {}
      open(method, url) {
        assert.equal(method, 'PUT')
        this.part = Number(url.split('/').at(-1))
      }
      getResponseHeader = () => tag(this.part)
      async send(body) {
        const bytes = new Uint8Array(await body.arrayBuffer())
        this.upload.onprogress({ loaded: bytes.length })
        if (breaks === this.part && times-- > 0) return this.onerror()
        got.set(this.part, bytes)
        this.status = 200
        this.onload()
      }
    },
  )
  return { got, steps, calls, body: (url) => calls.filter((c) => c.url.endsWith(url)).map((c) => JSON.parse(c.body)) }
}
const bytes = new Uint8Array(2 * chunk + 5).map((_, i) => (i * 7) % 251)
const file = new File([bytes], 'a.mp4')
test('a video arrives whole, part after part', async (t) => {
  page()
  const s = receive(t)
  const progress = []
  assert.deepEqual(await upload(file, (step) => progress.push(step)), { id: '1', name: 'done' })
  assert.deepEqual(Buffer.concat([1, 2, 3].map((part) => s.got.get(part))), Buffer.from(bytes))
  assert.deepEqual(s.steps, ['uploads', ...Array(3).fill(['sign', 'ack']).flat(), 'finish'])
  // R2 puts quotes around a tag, and wants it back without them.
  assert.deepEqual(s.body('/ack'), [1, 2, 3].map((part) => ({ part, etag: 'tag' + part })))
  assert.deepEqual([...new Set(progress.map((x) => x.phase))], ['reading', 'sending', 'checking'])
  const numbers = progress.map((x) => x.percent)
  assert.deepEqual(numbers, numbers.toSorted((a, b) => a - b))
  assert.equal(numbers.at(-1), 100)
})
test('an upload goes on with the parts that are missing', async (t) => {
  page()
  const s = receive(t, { have: { 1: 'tag1', 3: 'tag3' } })
  const progress = []
  await upload(file, (step) => progress.push(step))
  assert.deepEqual([...s.got.keys()], [2])
  // It begins where it was, not at nothing.
  assert.ok(progress.find((x) => x.phase === 'sending').percent >= 49)
  assert.equal(s.steps.at(-1), 'finish')
})
test('an upload that breaks says how to go on, and is never finished', async (t) => {
  page()
  // Without a tag, nobody could tell later which part this was.
  for (const how of [{ breaks: 2 }, { tag: () => null }]) {
    const s = receive(t, how)
    await assert.rejects(
      upload(file, () => {}, undefined, [0, 0]),
      /Select the same file to resume/,
    )
    assert.ok(!s.steps.includes('finish'))
    assert.equal(s.steps.filter((x) => x === 'sign').length, how.breaks ? 4 : 3)
  }
})
test('a connection that breaks for a moment doesn’t end an upload', async (t) => {
  page()
  const s = receive(t, { breaks: 2, times: 2 })
  const progress = []
  await upload(file, (step) => progress.push(step), undefined, [0, 0])
  assert.deepEqual(Buffer.concat([1, 2, 3].map((part) => s.got.get(part))), Buffer.from(bytes))
  assert.equal(progress.filter((x) => x.waiting).length, 2)
  // Trying again doesn't move it back.
  const numbers = progress.map((x) => x.percent)
  assert.deepEqual(numbers, numbers.toSorted((a, b) => a - b))
})
test('a refusal is told at once, since asking again changes nothing', async (t) => {
  page()
  const s = receive(t, { refuse: 'No' })
  await assert.rejects(upload(file, () => {}), { message: 'No' })
  assert.deepEqual(s.steps, ['uploads', 'sign'])
})
test('a canceled upload stops, also while it waits to try again', async (t) => {
  page()
  for (const when of [(x) => x.phase === 'reading', (x) => x.waiting]) {
    const s = receive(t, { breaks: 2 })
    const stop = new AbortController()
    await assert.rejects(
      upload(file, (step) => when(step) && stop.abort(), stop.signal, [60000]),
      { name: 'AbortError' },
    )
    assert.ok(!s.steps.includes('finish'))
    assert.ok(!s.got.has(2))
  }
})
test('nothing is sent once it’s canceled, not even the part being prepared', async (t) => {
  page()
  const s = receive(t)
  const stop = new AbortController()
  await assert.rejects(
    upload(file, (step) => step.phase === 'sending' && stop.abort(), stop.signal),
    { name: 'AbortError' },
  )
  assert.deepEqual(s.steps, ['uploads', 'sign'])
  assert.equal(s.got.size, 0)
})
test('a file is recognized by what is in it, not by its name', async (t) => {
  page()
  const print = async (content, name) => {
    const s = receive(t)
    await upload(new File([content], name), () => {})
    return s.body('/uploads')[0].fingerprint
  }
  const other = bytes.slice()
  other[other.length - 1] ^= 1
  const first = await print(bytes, 'a.mp4')
  assert.equal(await print(bytes, 'b.mov'), first)
  assert.notEqual(await print(other, 'a.mp4'), first)
  // It stays the same between versions, or nobody could resume after an update.
  const sha = (x) => createHash('sha256').update(x).digest()
  const parts = [0, 1, 2].map((i) => sha(bytes.subarray(i * chunk, (i + 1) * chunk)))
  assert.equal(first, sha(Buffer.concat(parts)).toString('hex'))
})

test('a post starts with the accounts picked last, for the same person', () => {
  page()
  const [ig, a, b] = [['instagram', 'ig'], ['youtube', 'a'], ['youtube', 'b']].map(
    ([provider, id]) => ({ provider, id, custom: null }),
  )
  const all = [ig, a, b]
  const starts = (user = 'me', list = all, d = empty) =>
    withUsual(d, user, list).channels.map((c) => c.id)
  assert.deepEqual(starts(), [])
  learn('me', 'youtube', [], [b])
  assert.deepEqual(starts(), ['b'])
  assert.deepEqual(starts('other'), [])
  // Each platform has its own, and picking none or only writing changes nothing.
  learn('me', 'instagram', [b], [b, ig])
  learn('me', 'youtube', [b], [])
  learn('me', 'youtube', [a], [{ ...a, custom: { title: 'Own' } }])
  assert.deepEqual(starts(), ['ig', 'b'])
  learn('me', 'youtube', [b], [b, a])
  assert.deepEqual(starts(), ['ig', 'a', 'b'])
  // One that's gone is left out, and what a draft already names stays.
  assert.deepEqual(starts('me', [ig, b]), ['ig', 'b'])
  assert.deepEqual(starts('me', all, { ...empty, channels: [b] }), ['b', 'ig'])
  assert.deepEqual(starts('me', all, { ...empty, channels: undefined }), ['ig', 'a', 'b'])
  // Anything unreadable, or nowhere to keep it, is the same as no choice.
  for (const bad of ['{', '"x"', '{"user":"me","youtube":"a"}']) {
    localStorage.setItem('postdrop-usual', bad)
    assert.deepEqual(starts(), [])
  }
  localStorage.blocked = true
  learn('me', 'youtube', [], [a])
  assert.deepEqual(starts(), [])
})
