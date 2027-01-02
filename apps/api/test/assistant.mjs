// The assistant as the page meets it: what OpenAI is told, what becomes of its
// answers, and what it can't do. OpenAI itself is made up.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { registerHooks } from 'node:module'
import { database } from './d1.mjs'

registerHooks({
  resolve: (name, context, next) =>
    name === 'cloudflare:workers'
      ? { url: 'data:text/javascript,export class WorkflowEntrypoint{}', shortCircuit: true }
      : next(name, context),
})
const { default: worker } = await import('../src/index.ts')
const { daily, total } = await import('../src/assistant/chat.ts')
const { most } = await import('../src/assistant/memories.ts')
const { settlePlan } = await import('../src/assistant/plan.ts')
const { clock } = await import('../src/assistant/prompt.ts')

const origin = 'http://localhost:5173'
const secret = 'fixture-secret-that-is-long-enough-to-use'
const uuid = (n) => `${n}`.repeat(8) + '-1111-4111-8111-111111111111'
const [ig, yt, theirs, video] = [1, 2, 3, 4].map(uuid)
const facts =
  '{"measured":2,"width":180,"height":320,"duration":4,"codec":"avc","fps":30,"audio":null}'

// One answer of OpenAI, as its stream sends it.
function answer(...parts) {
  const id = 'resp_' + Math.random()
  const output = parts.map((p, i) =>
    typeof p === 'string'
      ? { type: 'message', id: 'msg_' + i, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: p, annotations: [] }] }
      : { type: 'function_call', id: 'fc_' + i, call_id: `call_${id}_${i}`, name: p[0], arguments: JSON.stringify(p[1]), status: 'completed' },
  )
  const events = [
    { type: 'response.created', response: { id, created_at: 0, model: 'gpt-6-luna' } },
    ...output.flatMap((item, output_index) => [
      { type: 'response.output_item.added', output_index, item: { ...item, arguments: '', content: [] } },
      ...(item.type === 'message'
        ? [{ type: 'response.output_text.delta', item_id: item.id, output_index, content_index: 0, delta: item.content[0].text }]
        : []),
      { type: 'response.output_item.done', output_index, item },
    ]),
    { type: 'response.completed', response: { id, usage: { input_tokens: 10, output_tokens: 5 } } },
  ]
  return new Response(
    events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''),
    { headers: { 'content-type': 'text/event-stream' } },
  )
}
function world(t, answers = [], extra = {}) {
  const { db, DB } = database()
  db.exec('PRAGMA foreign_keys=ON')
  const logs = []
  t.mock.method(console, 'error', (line) => logs.push(line))
  const now = Date.now()
  for (const user of ['owner', 'other']) {
    db.prepare('INSERT INTO user(id,name,email,email_verified) VALUES(?,?,?,1)').run(user, user, user + '@example.org')
    db.prepare('INSERT INTO session(id,token,user_id,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?)').run('s-' + user, 'token-' + user, user, now + 86400000, now, now)
  }
  for (const [id, owner, provider, label] of [
    [ig, 'owner', 'instagram', '@mine'],
    [yt, 'owner', 'youtube', 'My channel @mine'],
    [theirs, 'other', 'youtube', 'Private channel'],
  ])
    db.prepare("INSERT INTO connected_accounts(id,owner,updated,provider,mode,external,label,secret,expires) VALUES(?,?,?,?,'demo',?,?,'sealed-secret',?)").run(id, owner, now, provider, id, label, now + 86400000)
  db.prepare("INSERT INTO media_assets(id,owner,updated,name,size,upload,fingerprint,status,info) VALUES(?,'owner',?,'chai.mp4',4,'up','f','ready',?)").run(video, now, facts)
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(String(url), 'https://api.openai.com/v1/responses')
    sent.push({ ...JSON.parse(init.body), key: new Headers(init.headers).get('authorization') })
    const next = answers.shift()
    assert.ok(next, 'OpenAI was asked once too often')
    return typeof next === 'function' ? next() : next
  })
  const env = {
    DB,
    MODE: 'demo',
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: secret,
    TRUSTED_ORIGINS: origin,
    OPENAI_API_KEY: 'sk-fixture',
    ...extra,
  }
  const call = async (user, route, body) => {
    const [method, path] = route.split(' ')
    const signature = createHmac('sha256', secret).update('token-' + user).digest('base64')
    const r = await worker.fetch(
      new Request(origin + path, {
        method,
        body: JSON.stringify(body),
        headers: { origin, cookie: 'better-auth.session_token=' + encodeURIComponent(`token-${user}.${signature}`) },
      }),
      env,
      { waitUntil() {}, passThroughOnException() {} },
    )
    const text = await r.text()
    const stream = r.headers.get('content-type')?.includes('event-stream')
    const events = stream
      ? text.split('\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)))
      : []
    return {
      status: r.status,
      text,
      json: stream ? null : JSON.parse(text),
      outputs: events.filter((e) => e.type === 'tool-output-available').map((e) => e.output),
      errors: events.filter((e) => /error/.test(e.type)).map((e) => e.errorText),
    }
  }
  const chat = (said, rest = {}, user = 'owner') =>
    call(user, 'POST /api/chat', {
      messages: [{ role: 'user', text: said + ' some day' }],
      zone: 'Asia/Kolkata',
      accounts: [ig, yt],
      usual: [yt],
      video: null,
      plan: null,
      scheduled: false,
      ...rest,
    })
  // What the newest message told OpenAI.
  const told = (i = 0) => {
    const last = sent[i].input.findLast((m) => m.role === 'user')
    return last.content.map((c) => c.text).join('')
  }
  return { db, env, logs, sent, call, chat, told }
}
const to = (account, at, said = 'other') => ({
  account,
  said,
  words: said === 'other' ? 'some day' : said,
  at,
})
const heard = { said: 'Some  day, today or tonight', last: '', saved: new Map([['m1', { text: 'Post to both' }]]) }
const proposed = (rest = {}) => ({
  named: [],
  memory: null,
  removed: [],
  destinations: [to('a1', '2999-01-02T22:00'), to('a2', '2999-01-02T23:00')],
  caption: 'Chai',
  title: 'Chai',
  description: '',
  tags: [],
  visibility: null,
  kids: null,
  ai: false,
  paid: false,
  collaborators: [],
  note: '',
  ...rest,
})
const memories = async (w, user = 'owner') => (await w.call(user, 'GET /api/memories')).json.memories.map((m) => m.text)

test('a message becomes a plan for the creator’s own accounts, and nothing else', async (t) => {
  const w = world(t, [answer(['plan_post', proposed({ named: ['instagram', 'youtube'], note: ' No LinkedIn. ' })])])
  const { status, outputs } = await w.chat('instagram at 10 pm, youtube at 11 pm', {
    video: { id: video, name: 'x' },
  })
  assert.equal(status, 200)
  assert.equal(outputs.length, 1)
  assert.equal(outputs[0].note, 'No LinkedIn.')
  assert.deepEqual(outputs[0].plan.destinations, [
    { account: ig, at: '2999-01-02T22:00' },
    { account: yt, at: '2999-01-02T23:00' },
  ])
  // A plan that was accepted ends it, without paying for more.
  assert.equal(w.sent.length, 1)
  for (const table of ['posts', 'publish_jobs'])
    assert.equal(w.db.prepare(`SELECT count(*) n FROM ${table}`).get().n, 0)
  const [request] = w.sent
  assert.equal(request.key, 'Bearer sk-fixture')
  assert.equal(request.model, 'gpt-6-luna')
  assert.equal(request.store, false)
  assert.equal(request.reasoning.effort, 'low')
  assert.match(w.told(), /a1: instagram "@mine"\na2: youtube "My channel @mine" \(default\)/)
  assert.match(w.told(), /Video: "chai.mp4", 4 seconds/)
  // Nothing that identifies or opens an account.
  const whole = JSON.stringify(request)
  for (const secret of [ig, yt, video, 'sealed-secret', 'owner@example.org', 'Private channel'])
    assert.ok(!whole.includes(secret), secret)
})
test('a plan that can’t be is sent back with the reason', async (t) => {
  const w = world(t, [
    answer(['plan_post', proposed({ destinations: [to('a1', '2020-01-01T09:00')] })]),
    answer('What time instead?'),
  ])
  const { outputs, text, errors } = await w.chat('instagram on January 1st 2020 at 9')
  assert.deepEqual(outputs, [])
  assert.match(text, /What time instead\?/)
  assert.match(JSON.stringify(w.sent[1].input), /has passed/)
  // The page isn't told what was said between the two.
  assert.ok(errors.every((e) => !/has passed/.test(e)))
})
test('every limit of the platforms holds for a plan', () => {
  const accounts = new Map([['a1', { id: ig, provider: 'instagram', label: '@Mine', usual: true }], ['a2', { id: yt, provider: 'youtube', label: 'My channel', usual: true }]])
  const now = '2027-01-02T14:10'
  const settle = (rest) => settlePlan(proposed(rest), accounts, now, heard)
  const only = (at, account = 'a1') => ({ destinations: [to(account, at)] })
  for (const [rest, why] of [
    [{ destinations: [] }, /at least one account/],
    [only(null, 'a9'), /no account a9/],
    [{ destinations: [to('a1', null, null), to('a1', null, null)] }, /twice/],
    [{ destinations: [to('a1', '2027-01-03T09:00', 'today')] }, /said today/],
    [{ destinations: [to('a1', '2027-01-03T02:00', 'today')] }, /said today/],
    [{ destinations: [to('a1', '2027-01-03T06:00', 'tonight')] }, /said tonight/],
    [{ destinations: [to('a1', null, 'today')] }, /named the day/],
    [only(null), /named the day/],
    [only('tomorrow'), /isn’t a time/],
    [only('2027-02-30T10:00'), /isn’t a time/],
    [only('2027-01-02T25:00'), /isn’t a time/],
    [only('2027-01-02T14:09'), /has passed/],
    [{ caption: 'a'.repeat(2201) }, /2200/],
    [{ caption: '#a '.repeat(31) }, /30 hashtags/],
    [{ title: 'a'.repeat(101) }, /100 characters/],
    [{ title: '<b>' }, /no < or >/],
    [{ description: 'é'.repeat(2501) }, /too long/],
    [{ tags: Array.from({ length: 60 }, (_, i) => 'longer tag ' + i) }, /tags/],
    [{ collaborators: ['a', 'b', 'c', 'd'] }, /up to 3/],
    [{ collaborators: ['not a name'] }, /username/],
  ])
    assert.throws(() => settle(rest), why)
  for (const [at, said] of [['2027-01-03T00:00', 'today'], ['2027-01-03T00:00', 'tonight'], ['2027-01-03T01:00', 'tonight'], ['2027-01-02T23:00', 'today']])
    assert.equal(settle({ destinations: [to('a1', at, said)] }).destinations[0].at, at)
  // An hour alone is the next one, and a day has to come from the creator.
  for (const [at, next] of [
    ['2027-01-03T22:00', '2027-01-02T22:00'],
    ['2027-01-02T09:00', '2027-01-03T09:00'],
    ['2027-01-04T05:00', '2027-01-03T05:00'],
  ]) {
    assert.equal(settle({ destinations: [to('a1', next, null)] }).destinations[0].at, next)
    assert.throws(() => settle({ destinations: [to('a1', at, null)] }), /has passed|means/)
  }
  // A day that nobody said can't be quoted.
  for (const words of ['tomorrow', '10', '', null])
    assert.throws(
      () => settle({ destinations: [{ ...to('a1', '2027-01-03T22:00'), words }] }),
      /means 2027-01-02T22:00/,
    )
  // This minute means right away.
  assert.equal(settle(only(now)).destinations[0].at, null)
  assert.equal(settle(only('2027-01-02T14:11')).destinations[0].at, '2027-01-02T14:11')
  const tidy = settle({ tags: ['#chai', ' chai ', ''], collaborators: ['@Second.Creator'] })
  assert.deepEqual([tidy.tags, tidy.collaborators], [['chai'], ['second.creator']])
})
test('a date counts in digits, and an hour is no day', () => {
  const accounts = new Map([['a1', { id: ig, provider: 'instagram', label: '@Mine', usual: true }]])
  const settle = (said, words) =>
    settlePlan(
      proposed({ destinations: [{ account: 'a1', said: 'other', words, at: '2027-01-10T18:00' }] }),
      accounts,
      '2027-01-02T14:10',
      { said, last: said, saved: new Map() },
    ).destinations[0].at
  for (const date of ['2027-01-10', '10/1', '10.1.', '10.1.2027'])
    assert.equal(settle(`post ${date} at 6 pm`, date), '2027-01-10T18:00')
  for (const date of ['10.01.', 'am 10.01', 'in 192h'])
    assert.equal(settle(`post ${date} um 18 Uhr`, date), '2027-01-10T18:00')
  // A day without a time is no reason to post right away, however it's written.
  for (const date of ['10.01.', '10.1.'])
    assert.throws(() => settlePlan(proposed({ destinations: [{ account: 'a1', said: 'other', words: date, at: null }] }), accounts, '2027-01-02T14:10', { said: `Post this on ${date}`, last: `Post this on ${date}`, saved: new Map(), asked: new Set() }), /named the day/)
  for (const hour of ['6 pm', '6.30 pm', '18:00', '18.00', '18h', '6'])
    for (const words of [`at ${hour}`, `post at ${hour}`])
      assert.throws(() => settle(words, words), /gave no day/)
})
test('an hour that was given never turns into right away', () => {
  const accounts = new Map([['a1', { id: ig, provider: 'instagram', label: '@Mine', usual: true }], ['a2', { id: yt, provider: 'youtube', label: 'My channel', usual: true }]])
  const settle = (last, words, current) =>
    settlePlan(
      proposed({ destinations: [{ account: 'a1', said: null, words, at: null }] }),
      accounts,
      '2027-01-02T14:10',
      { said: last, last, saved: new Map() },
      current,
    ).destinations[0].at
  for (const last of ['Post this at 6 p.m.', 'on insta at 339pm', 'um 18:30', '6 baje', 'Post this at 6', 'at noon', 'at 18h', 'at 18.30', 'Instagram at 10, YouTube at 11'])
    for (const words of [null, last, 'now'])
      assert.throws(() => settle(last, words), /would go out right away/)
  assert.equal(settle('Instagram now, YouTube at 6 pm', 'now'), null)
  assert.equal(settle('Post the 5 best ones', null), null)
  // Written on the post, and not when it goes out.
  const text = { caption: 'Meet at 6 pm', destinations: [{ account: 'a1', said: null, words: null, at: null }] }
  const post = (last) =>
    settlePlan(proposed({ ...text, named: ['instagram'] }), accounts, '2027-01-02T14:10', { said: last, last, saved: new Map() })
  assert.equal(post('Post this. Caption: Meet at 6 pm').destinations[0].at, null)
  for (const hour of ['6 PM', '6 p.m.', '6pm', '6:00 pm'])
    assert.equal(post(`Post this. Caption: Meet at ${hour}`).destinations[0].at, null)
  for (const hour of ['7 pm', '6 pm'])
    assert.throws(() => post(`Post this at ${hour}. Caption: Meet at 6 pm`), /right away/)
  // Anything else that looks like an hour gets a second look, and no more.
  const asked = new Set()
  const last = 'Post this now-ish, it is about a $12.50 lunch'
  const look = () => settlePlan(proposed({ ...text, named: ['instagram'] }), accounts, '2027-01-02T14:10', { said: last, last, saved: new Map(), asked }).destinations[0].at
  assert.throws(look, /right away/)
  assert.equal(look(), null)
  // An order to post at an hour is never given up, however often it's left out.
  const again = (last, words = null) => {
    const asked = new Set()
    const plan = () =>
      settlePlan(
        proposed({ ...text, named: ['instagram'], destinations: [{ account: 'a1', said: null, words, at: null }] }),
        accounts, '2027-01-02T14:10', { said: last, last, saved: new Map(), asked },
      ).destinations[0].at
    assert.throws(plan, /right away/)
    return plan
  }
  for (const last of ['Post this at 6 pm', 'post it on insta and youtube at 6', 'Post this at 6.', 'Post this video in 2h', 'post this in 30 minutes', 'hey, can you do one thing for me? post this video on instagram at 10 p.m.', 'Please post this at 18:30 today', 'Post this at noon', 'Can we post this at 6 pm?', 'Hi there, I need you to post this at 6 pm', 'Post this at 1800'])
    assert.throws(again(last), /right away/)
  assert.throws(again('Post this in 2h', 'in 2h'), /right away/)
  for (const last of ['Post this 6 pm workout reel', 'Post this, we go live in 2h', 'Post this with a line on meeting at 6 pm',
    'Post this. It’s about why I post at 6 am every day',
    'Post this reel about the best time to post on Instagram at 6 pm',
    'Post this. Mention my last post at 6 pm',
    'Post this with a caption about why people post at 6 pm',
    'Post this. Title it how to post in 5 minutes',
    'Post this with the title Why I post at 6 am'])
    assert.equal(again(last)(), null)
  // No hour at all for certain, so one question at most.
  for (const last of ['Upload this to YouTube at 60 fps', 'Upload this at 24 fps', 'Post this on insta at 50% off', 'Post this at 10 % off', 'Upload this at 9:16', 'Upload this to YouTube at 1080', 'Upload this at 720']) {
    const asked = new Set()
    const plan = () => settlePlan(proposed({ ...text, named: ['instagram'] }), accounts, '2027-01-02T14:10', { said: last, last, saved: new Map(), asked }).destinations[0].at
    try { plan() } catch {}
    assert.equal(plan(), null, last)
  }
  // On the card it goes out right away, which an order changes.
  const open = new Set()
  const change = () => {
    const last = 'Shorter please. Post it at 6 pm'
    settlePlan(proposed({ ...text, named: ['instagram'] }), accounts, '2027-01-02T14:10', { said: last, last, saved: new Map(), asked: open }, { destinations: [{ account: ig, at: null }] })
  }
  for (let i = 0; i < 2; i++) assert.throws(change, /right away/)
  // The hour may be for the other account only.
  const two = new Map([...accounts, ['a2', { id: 'yt', provider: 'youtube', label: 'Mine too', usual: true }]])
  const split = (kept, asked = new Set()) => {
    const last = 'Post this to Instagram and schedule YouTube at 6 pm'
    return () =>
      settlePlan(
        proposed({ ...text, destinations: [{ account: 'a1', said: null, words: null, at: null }, { account: 'a2', said: null, words: null, at: '2027-01-02T18:00' }] }),
        two, '2027-01-02T14:10', { said: last, last, saved: new Map(), asked }, kept,
      ).destinations.map((d) => d.at)
  }
  const fresh = split(null)
  assert.throws(fresh, /right away/)
  assert.deepEqual(fresh(), [null, '2027-01-02T18:00'])
  const carded = split({ destinations: [{ account: ig, at: null }, { account: 'yt', at: '2027-01-02T20:00' }] })
  assert.throws(carded, /right away/)
  assert.deepEqual(carded(), [null, '2027-01-02T18:00'])
  // A plan that names nothing has all defaults, unless the model insists.
  const some = new Set()
  const part = () =>
    settlePlan(proposed(text), two, '2027-01-02T14:10', { said: 'my usual ones', last: 'my usual ones', saved: new Map(), asked: some }).destinations.length
  assert.throws(part, /a2 isn’t in destinations/)
  assert.equal(part(), 1)
  // Then come the hours, for all accounts at once.
  const both = new Set()
  const lunch = (...refs) =>
    settlePlan(
      proposed({ destinations: refs.map((account) => ({ account, said: null, words: null, at: null })) }),
      two, '2027-01-02T14:10', { said: last, last, saved: new Map(), asked: both },
    ).destinations.length
  assert.throws(() => lunch('a1'), /a2 isn’t in destinations/)
  assert.throws(() => lunch('a1', 'a2'), /none for a1 and a2/)
  assert.equal(lunch('a1', 'a2'), 2)
  // Nor does it matter if the other one had that hour before.
  const same = split({ destinations: [{ account: ig, at: null }, { account: 'yt', at: '2027-01-02T18:00' }] })
  assert.throws(same, /right away/)
  assert.deepEqual(same(), [null, '2027-01-02T18:00'])
  // All accounts are asked about at once, as an answer has only a few tries.
  const many = new Map([1, 2, 3, 4].map((n) => [`a${n}`, { id: `id${n}`, provider: 'youtube', label: `C${n}`, usual: true }]))
  const once = new Set()
  const everywhere = () =>
    settlePlan(
      proposed({ destinations: [...many.keys()].map((account) => ({ account, said: null, words: null, at: null })) }),
      many, '2027-01-02T14:10', { said: last, last, saved: new Map(), asked: once },
    ).destinations.length
  assert.throws(everywhere, /a1 and a2 and a3 and a4/)
  assert.equal(everywhere(), 4)
  // The model's own words are no excuse.
  assert.throws(() => post('Post this at 6 pm'), /right away/)
  const card = (at) => ({ destinations: [{ account: ig, at }] })
  assert.throws(() => settle('make it 6 pm', null, card('2027-01-02T22:00')), /right away/)
  assert.equal(settle('YouTube at 6 pm', null, card(null)), null)
})
test('a new plan goes where the creator said, and a changed one keeps the rest', () => {
  const accounts = new Map([['a1', { id: ig, provider: 'instagram', label: '@Mine', usual: true }], ['a2', { id: yt, provider: 'youtube', label: 'My channel', usual: true }]])
  const settle = (rest, current) =>
    settlePlan(proposed(rest), accounts, '2027-01-02T14:10', heard, current).destinations
  const [first, second] = [{ account: ig, at: '2999-01-02T22:00' }, { account: yt, at: '2999-01-02T23:00' }]
  assert.deepEqual(settle({}), [first, second])
  // The model has to say which is wrong, since leaving one out could be too.
  assert.throws(() => settle({ named: ['other', 'instagram'] }), /The plan has youtube, and named doesn’t/)
  assert.throws(() => settle({ named: ['other'] }), /The plan has instagram and youtube, and named doesn’t/)
  assert.deepEqual(settle({ named: ['other', 'instagram'], destinations: [to('a1', first.at)] }), [first])
  // By its name, unless two have the same.
  assert.deepEqual(settle({ destinations: [to('@mine', first.at)] }), [first])
  const twins = new Map([...accounts].map(([ref, a]) => [ref, { ...a, label: 'Same' }]))
  assert.throws(
    () => settlePlan(proposed({ destinations: [to('Same', first.at)] }), twins, '2027-01-02T14:10', heard),
    /no account Same/,
  )
  // What is switched off needs to be named.
  const off = new Map([...accounts, ['a1', { id: ig, provider: 'instagram', label: '@Mine', usual: false }]])
  const pick = (rest) => settlePlan(proposed(rest), off, '2027-01-02T14:10', heard).destinations
  for (const rest of [{}, { memory: 'm9' }, { destinations: [to('a1', first.at)] }])
    assert.throws(() => pick(rest), /a1 isn’t a default/)
  assert.deepEqual(pick({ destinations: [to('a2', second.at)] }), [second])
  for (const rest of [{ named: ['instagram', 'youtube'] }, { memory: 'm1' }, { memory: 'post to both' }])
    assert.deepEqual(pick(rest), [first, second])
  // Platforms named for an earlier post don't count for this one.
  const again = new Set()
  const next = (lately) =>
    settlePlan(proposed({ named: ['instagram', 'youtube'] }), off, '2027-01-02T14:10', { ...heard, lately, asked: again }).destinations.length
  assert.equal(next('on insta and youtube'), 2)
  assert.throws(() => next('post this at 6 pm'), /switched off a1/)
  assert.equal(next('post this on both'), 2)
  // One that only says the other platform gets a second look, and no more.
  const none = new Map([...off].map(([ref, a]) => [ref, { ...a, usual: false }]))
  const by = (text, asked = new Set()) =>
    settlePlan(proposed({ memory: 'm1' }), none, '2027-01-02T14:10', {
      ...heard,
      saved: new Map([['m1', { text }], ['m2', { text: 'YouTube videos are public.' }]]),
      asked,
    }).destinations.length
  for (const text of ['Always post to @mine on Instagram', 'हमेशा इंस्टाग्राम और YouTube पर']) {
    const asked = new Set()
    assert.throws(() => by(text, asked), /say to post to a\d/)
    assert.equal(by(text, asked), 2)
  }
  for (const text of ['Always post to both', 'Always post to @mine and My channel'])
    assert.equal(by(text), 2)
  // What is named now wins over what was saved.
  assert.throws(() => pick({ named: ['youtube'], memory: 'm1' }), /The plan has instagram/)
  // Only the destinations tell which account was named.
  assert.deepEqual(settle({ named: ['account', 'youtube'] }), [first, second])
  const later = to('a2', '2999-01-03T00:00')
  const moved = { account: yt, at: later.at }
  // Already out, and left out by the model.
  const old = { destinations: [{ account: ig, at: '2020-01-01T09:00' }, second] }
  assert.deepEqual(settle({ named: ['youtube'], destinations: [later] }, old), [moved, old.destinations[0]])
  assert.deepEqual(settle({ removed: ['a1'], destinations: [later] }, old), [moved])
  assert.deepEqual(settle({ removed: ['a1'] }, { destinations: [first, second] }), [second])
  assert.throws(() => settle({ removed: ['a1', 'a2'] }, old), /at least one/)
  assert.throws(() => settle({ removed: ['instagram'] }, old), /no account instagram/)
})
test('a post that is out keeps its time while another one moves', async (t) => {
  const out = to('a1', '2020-01-01T09:00')
  const moved = to('a2', '2999-01-02T23:30')
  const { note: _, named: __, removed: ___, memory: ____, ...plan } = proposed()
  const w = world(t, [answer(['plan_post', proposed({ destinations: [out, moved] })])])
  const { outputs } = await w.chat('youtube at 11:30', {
    plan: { ...plan, destinations: [{ account: ig, at: out.at }, { account: yt, at: '2999-01-02T23:00' }] },
    scheduled: true,
  })
  assert.deepEqual(outputs[0].plan.destinations, [{ account: ig, at: out.at }, { account: yt, at: moved.at }])
})
test('a default that can’t take the video may be left out', async (t) => {
  const only = ['plan_post', proposed({ note: 'YouTube takes 3 minutes at most.', destinations: [to('a1', null, null)] })]
  const long = world(t, [answer(only)])
  long.db.prepare('UPDATE media_assets SET info=?').run(facts.replace('"duration":4', '"duration":240'))
  const { outputs } = await long.chat('Post this', { usual: [ig, yt], video: { id: video, name: 'chai.mp4' } })
  assert.match(long.told(), /can’t go to YouTube/)
  assert.deepEqual(outputs[0].plan.destinations, [{ account: ig, at: null }])
})
test('the card says which default is left out, and why', async (t) => {
  const attach = { usual: [ig, yt], video: { id: video, name: 'chai.mp4' } }
  const ask = async (text, long, fields) => {
    const only = () => answer(['plan_post', proposed({ destinations: [to('a1', null, null)], ...fields })])
    const w = world(t, [only, only])
    if (long) w.db.prepare('UPDATE media_assets SET info=?').run(facts.replace('"duration":4', '"duration":240'))
    const { outputs } = await w.chat(text, attach)
    return [outputs.at(-1).note, w.sent.length]
  }
  const [bare, calls] = await ask('Post this', true, { note: ' ' })
  assert.match(bare, /^Left out: .+ \(YouTube\)\. .*3 minutes.*\.$/)
  assert.equal(calls, 1)
  assert.match((await ask('Post this', true, { note: 'Too long.' }))[0], /^Too long\. Left out: [^.]+ \(YouTube\)\.$/)
  assert.match((await ask('Post this on both', true, { named: ['instagram', 'youtube'] }))[0], /^Left out: .+YouTube/)
  assert.match((await ask('Post this on both', false, { named: ['instagram', 'youtube'] }))[0], /^Left out: .+YouTube/)
  // The model stood by it.
  assert.match((await ask('Post this', false, {}))[0], /^Left out: .+ \(YouTube\)\.$/)
  attach.usual = [ig]
  assert.match((await ask('Post this on both', true, { named: ['instagram', 'youtube'] }))[0], /^Left out: .+YouTube/)
  assert.equal((await ask('Post this on Instagram', false, { named: ['instagram'] }))[0], '')
})
test('a preference about something else doesn’t decide where a post goes', async (t) => {
  const plan = (memory, ...refs) => () => answer(['plan_post', proposed({ memory, destinations: refs.map((a) => to(a, null, null)) })])
  const ask = async (text, long, usual, answers) => {
    const w = world(t, answers)
    for (const [i, x] of [text].flat().entries())
      w.db.prepare("INSERT INTO memories(id,owner,updated,text) VALUES(?,'owner',?,?)").run(uuid(7 + i), 9 - i, x)
    if (long) w.db.prepare('UPDATE media_assets SET info=?').run(facts.replace('"duration":4', '"duration":240'))
    const { outputs } = await w.chat('Post this', { usual, video: { id: video, name: 'chai.mp4' } })
    return { ...outputs.at(-1), sent: w.sent }
  }
  const label = 'Always label my videos as made with AI.'
  // The line comes without another call.
  const long = await ask(label, true, [ig, yt], [plan('m1', 'a1')])
  assert.match(long.note, /^Left out: .+YouTube/)
  const missing = await ask(label, false, [ig, yt], [plan('m1', 'a1'), plan(null, 'a1', 'a2')])
  assert.match(JSON.stringify(missing.sent[1].input), /say to post to a1/)
  assert.equal(missing.plan.destinations.length, 2)
  const off = await ask(label, false, [ig], [plan('m1', 'a1', 'a2'), plan(null, 'a1')])
  assert.deepEqual(off.plan.destinations, [{ account: ig, at: null }])
  // The words can be in any language, so the model may stand by it.
  const hindi = await ask('हमेशा दोनों पर पोस्ट करो', false, [ig], [plan('m1', 'a1', 'a2'), plan('m1', 'a1', 'a2')])
  assert.equal(hindi.plan.destinations.length, 2)
  // One that does say where is not asked about.
  const both = await ask('Always post to Instagram and YouTube.', true, [ig], [plan('m1', 'a1')])
  assert.match(both.note, /^Left out: .+YouTube.+3 minutes/)
  assert.match((await ask('Always post to both.', true, [ig, yt], [plan('m1', 'a1')])).note, /^Left out: .+YouTube/)
  for (const text of ['Always post to Instagram only.', 'Never post to YouTube.'])
    for (const long of [false, true]) {
      const only = await ask(text, long, [ig, yt], [plan('m1', 'a1')])
      assert.equal(only.note, '')
      assert.equal(only.sent.length, 1)
    }
  // A "no" about something else, or an "only" that has the platform, hides nothing.
  for (const text of ['Only post to Instagram and YouTube.', 'Always post to both, no hashtags.', 'Always post to Instagram and YouTube, not for kids.'])
    assert.match((await ask(text, true, [ig, yt], [plan('m1', 'a1')])).note, /^Left out: .+YouTube.+3 minutes/, text)
  for (const text of ['Post everywhere except YouTube.', 'Post to Instagram instead of YouTube.', 'Don’t post my videos to YouTube, only share on Instagram.'])
    assert.equal((await ask(text, true, [ig, yt], [plan('m1', 'a1')])).note, '', text)
  // Standing by an account for one preference doesn't count for another.
  const other = await ask([label, 'Always post to Instagram.'], false, [ig], [plan('m1', 'a1', 'a2'), plan('m2', 'a1', 'a2'), plan('m2', 'a1')])
  assert.match(JSON.stringify(other.sent[2].input), /say to post to a2 too/)
  assert.deepEqual(other.plan.destinations, [{ account: ig, at: null }])
  // What Remember saves names a platform too.
  for (const text of ['YouTube videos are public.', 'YouTube videos are not made for kids.']) {
    const kept = await ask(text, false, [ig], [plan('m1', 'a1', 'a2'), plan(null, 'a1')])
    assert.match(JSON.stringify(kept.sent[1].input), /say to post to a1/)
    assert.equal(kept.plan.destinations.length, 1)
  }
})
test('a change to the card survives a platform that can’t take the video', async (t) => {
  const card = Object.fromEntries(Object.entries(proposed()).filter(([k]) => !['named', 'memory', 'removed', 'note'].includes(k)))
  const w = world(t, [
    answer(['plan_post', proposed({ caption: 'Short', named: ['youtube'], destinations: [to('a1', null, null), to('a2', null, null)] })]),
    answer(['plan_post', proposed({ caption: 'Short', note: 'Too long for YouTube.', destinations: [to('a1', null, null)] })]),
  ])
  w.db.prepare('UPDATE media_assets SET info=?').run(facts.replace('"duration":4', '"duration":240'))
  const first = await w.chat('Shorter caption, and also post it on YouTube', {
    usual: [ig, yt],
    video: { id: video, name: 'chai.mp4' },
    plan: { ...card, destinations: [{ account: ig, at: null }] },
  })
  assert.match(JSON.stringify(w.sent[1].input), /Plan only a1/)
  assert.equal(first.outputs.at(-1).plan.caption, 'Short')
  assert.equal(first.outputs.at(-1).note, 'Too long for YouTube.')
})
test('the last try isn’t lost to a question about what the card shows', async (t) => {
  const save = (text) => answer(['save_memory', { text, replaces: null }])
  const plan = (at, ...refs) => answer(['plan_post', proposed({ destinations: refs.map((a) => to(a, at, null)) })])
  const attach = { usual: [ig, yt], video: { id: video, name: 'chai.mp4' } }
  const late = world(t, [save('One.'), save('Two.'), save('Three.'), plan(null, 'a1')])
  late.db.prepare('UPDATE media_assets SET info=?').run(facts.replace('"duration":4', '"duration":240'))
  const { outputs } = await late.chat('Post this', attach)
  assert.deepEqual(outputs.at(-1).plan.destinations, [{ account: ig, at: null }])
  assert.match(outputs.at(-1).note, /^Left out: .+YouTube/)
  // A post that would go out early is still refused.
  const early = world(t, [save('One.'), save('Two.'), save('Three.'), plan(null, 'a1', 'a2')])
  const last = await early.chat('', { ...attach, messages: [{ role: 'user', text: 'Post this at 6 pm' }] })
  assert.equal(last.outputs.filter((x) => x.plan).length, 0)
})
test('only what was named is kept when the rest can’t take the video', async (t) => {
  const w = world(t, [
    answer(['plan_post', proposed({ named: ['youtube'], destinations: [to('a1', null, null), to('a2', null, null)] })]),
    answer('It is too long for YouTube.'),
  ])
  w.db.prepare('UPDATE media_assets SET info=?').run(facts.replace('"duration":4', '"duration":240'))
  await w.chat('Post this on YouTube', { usual: [ig, yt], video: { id: video, name: 'chai.mp4' } })
  assert.match(JSON.stringify(w.sent[1].input), /Don’t plan, and say why in text/)
})
test('an account that can’t take the video is taken out again', async (t) => {
  const plan = (...refs) => answer(['plan_post', proposed({ destinations: refs.map((a) => to(a, null, null)) })])
  const w = world(t, [plan('a1', 'a2'), plan('a1')])
  w.db.prepare('UPDATE media_assets SET info=?').run(facts.replace('"duration":4', '"duration":240'))
  const { outputs } = await w.chat('Post this', { usual: [ig, yt], video: { id: video, name: 'chai.mp4' } })
  assert.deepEqual(outputs[0].plan.destinations, [{ account: ig, at: null }])
})
test('no other platform takes the place of one that can’t take the video', async (t) => {
  const plan = (ref) => answer(['plan_post', proposed({ named: ['youtube'], destinations: [to(ref, null, null)] })])
  const w = world(t, [plan('a2'), plan('a1'), answer('YouTube can’t take this video.')])
  w.db.prepare('UPDATE media_assets SET info=?').run(facts.replace('"duration":4', '"duration":240'))
  const { outputs } = await w.chat('Post this on YouTube', { usual: [ig, yt], video: { id: video, name: 'chai.mp4' } })
  assert.deepEqual(outputs, [])
  assert.match(JSON.stringify(w.sent[1].input), /Don’t plan, and say why in text/)
})
test('a default that can take the video is asked about', async (t) => {
  const plan = (...refs) => answer(['plan_post', proposed({ destinations: refs.map((a) => to(a, null, null)) })])
  const w = world(t, [plan('a1'), plan('a1', 'a2')])
  const { outputs } = await w.chat('Post this', { usual: [ig, yt], video: { id: video, name: 'chai.mp4' } })
  assert.equal(outputs[0].plan.destinations.length, 2)
})
test('times go by the creator’s clock', () => {
  const time = Date.parse('2026-12-31T20:00Z')
  assert.equal(clock('Asia/Kolkata', time), '2027-01-01T01:30')
  assert.equal(clock('America/Los_Angeles', time), '2026-12-31T12:00')
  assert.equal(clock('UTC', Date.parse('2027-01-01T00:05Z')), '2027-01-01T00:05')
  assert.throws(() => clock('Mars/Olympus'))
})
test('a preference is saved first, and then used for the plan', async (t) => {
  const w = world(t, [
    answer(['save_memory', { text: ' Always label as AI. ', replaces: null }]),
    answer(['plan_post', proposed({ ai: true, destinations: [to('a2', null, null)] })]),
  ])
  const { outputs } = await w.chat('remember my videos are AI. post this')
  assert.equal(outputs[0].text, 'Always label as AI.')
  assert.equal(outputs[1].plan.ai, true)
  assert.deepEqual(await memories(w), ['Always label as AI.'])
  assert.deepEqual(await memories(w, 'other'), [])
})
test('accounts chosen for good count for the plan in the same answer', async (t) => {
  const text = 'Always post to Instagram and YouTube'
  const w = world(t, [
    answer(
      ['save_memory', { text, replaces: null }],
      ['plan_post', proposed({ memory: text })],
    ),
  ])
  const { outputs } = await w.chat(text + '. Post this some day', { usual: [ig] })
  assert.equal(outputs.find((x) => x.plan).plan.destinations.length, 2)
})
test('a preference that could not be saved is told to the page', async (t) => {
  const text = 'Always post to Instagram'
  const w = world(t, [
    answer(
      ['save_memory', { text, replaces: null }],
      ['plan_post', proposed({ named: ['instagram'], destinations: [to('a1', '2999-01-02T22:00')] })],
    ),
  ])
  for (let i = 0; i < 50; i++) await w.call('owner', 'POST /api/memories', { text: 'Preference ' + i })
  const { text: stream } = await w.chat(text + ', as in this one')
  assert.match(stream, /up to 50 things/)
})
test('the assistant replaces and forgets only what it was shown', async (t) => {
  const w = world(t, [
    answer(['save_memory', { text: 'Never label as AI.', replaces: 'm1' }]),
    answer('Done.'),
    answer(['forget_memory', { id: 'm1', rest: null }], ['forget_memory', { id: 'm7', rest: null }], ['save_memory', { text: 'x', replaces: 'm7' }], ['save_memory', { text: 'x'.repeat(301), replaces: null }]),
    answer('Done.'),
  ])
  await w.call('owner', 'POST /api/memories', { text: 'Always label as AI.' })
  await w.call('other', 'POST /api/memories', { text: 'Private preference' })
  await w.chat('never label as AI again')
  assert.match(w.told(), /m1: "Always label as AI."/)
  assert.doesNotMatch(JSON.stringify(w.sent), /Private preference/)
  assert.deepEqual(await memories(w), ['Never label as AI.'])
  const { outputs } = await w.chat('forget that')
  assert.equal(outputs.length, 1)
  assert.deepEqual(await memories(w), [])
  assert.deepEqual(await memories(w, 'other'), ['Private preference'])
})
test('forgetting one thing keeps what else the memory says', async (t) => {
  const w = world(t, [answer(['forget_memory', { id: 'm1', rest: ' YouTube is public. ' }]), answer('Done.')])
  await w.call('owner', 'POST /api/memories', { text: 'Label as AI. YouTube is public.' })
  w.db.exec('UPDATE memories SET updated=5')
  await w.chat('forget that my videos are AI')
  // What is left keeps its age, so it doesn't win over something newer.
  const [left] = w.db.prepare('SELECT text,updated FROM memories').all()
  assert.deepEqual({ ...left }, { text: 'YouTube is public.', updated: 5 })
})
test('memories have a limit, and need something in them', async (t) => {
  const w = world(t)
  for (const text of ['', '  ', 'x'.repeat(301)])
    assert.equal((await w.call('owner', 'POST /api/memories', { text })).status, 400)
  for (let i = 0; i < most; i++)
    assert.equal((await w.call('owner', 'POST /api/memories', { text: 'm' + i })).status, 200)
  const full = await w.call('owner', 'POST /api/memories', { text: 'one more' })
  assert.equal(full.status, 409)
  assert.match(full.json.error, /up to 50/)
  const { json } = await w.call('owner', 'GET /api/memories')
  assert.equal(json.memories.length, most)
  assert.equal(json.ready, true)
})
test('the plan on the card goes along, with the edits made by hand', async (t) => {
  const w = world(t, [answer(['plan_post', proposed()])])
  const { note: _, named: __, removed: ___, memory: ____, ...plan } = proposed({ title: 'Edited by hand' })
  await w.chat('an hour later', {
    messages: [
      { role: 'user', text: 'youtube at 11' },
      { role: 'assistant', text: '(Showed a plan.)' },
      { role: 'user', text: 'an hour later' },
    ],
    plan: { ...plan, destinations: [{ account: yt, at: '2999-01-02T23:00' }, { account: uuid(9), at: null }] },
    scheduled: true,
    video: { name: 'chai.mp4' },
  })
  assert.match(w.told(), /already scheduled.*"account":"a2","at":"2999-01-02T23:00".*Edited by hand/)
  assert.match(w.told(), /still uploading/)
  assert.doesNotMatch(w.told(), new RegExp(uuid(9)))
  assert.equal(w.sent[0].input.filter((m) => m.role === 'assistant').length, 1)
})
test('a change that changes nothing is asked for again', async (t) => {
  const at = '2999-01-02T23:00',
    later = '2999-01-03T00:00'
  const w = world(t, [
    answer(['plan_post', proposed({ destinations: [to('a2', at, null)] })]),
    answer(['plan_post', proposed({ destinations: [to('a2', later, null)] })]),
  ])
  const { note: _, named: __, removed: ___, memory: ____, ...plan } = proposed()
  const { outputs } = await w.chat('an hour later', {
    plan: { ...plan, destinations: [{ account: yt, at }] },
  })
  assert.equal(w.sent.length, 2)
  assert.deepEqual(outputs.at(-1).plan.destinations, [{ account: yt, at: later }])
})
test('accounts and videos of others stay out of it', async (t) => {
  const w = world(t, [answer('Where?')])
  await w.chat('post it', { accounts: [theirs], usual: [theirs] })
  assert.match(w.told(), /instagram: no account connected\nyoutube: no account connected/)
  const { status } = await w.chat('post it', { video: { id: video, name: 'x' } }, 'other')
  assert.equal(status, 404)
  assert.equal(w.sent.length, 1)
})
test('a platform that isn’t open yet is called that', async (t) => {
  const w = world(t, [answer('Soon.')], { MODE: 'live', YT_CLIENT_ID: 'x', YT_CLIENT_SECRET: 'x' })
  await w.chat('instagram at 7')
  assert.match(w.told(), /instagram: coming soon to PostDrop\nyoutube: no account connected/)
})
test('messages are counted for each creator and for everyone', async (t) => {
  const w = world(t, [answer('Hi.'), answer('Hi.')])
  await w.chat('hi')
  const today = new Date().toISOString().slice(0, 10)
  w.db.exec(`UPDATE assistant_days SET used=${daily}; INSERT INTO assistant_days VALUES('2020-01-01','owner',5)`)
  const mine = await w.chat('hi')
  assert.equal(mine.status, 429)
  assert.match(mine.json.error, /100 messages today/)
  assert.equal((await w.chat('hi', {}, 'other')).status, 200)
  // Older days are gone by then.
  assert.equal(w.db.prepare("SELECT count(*) n FROM assistant_days WHERE day='2020-01-01'").get().n, 0)
  w.db.prepare('UPDATE assistant_days SET used=? WHERE day=? AND owner=?').run(total - daily, today, 'other')
  const all = await w.chat('hi', {}, 'other')
  assert.equal(all.status, 429)
  w.db.exec("UPDATE assistant_days SET used=1 WHERE owner='other'")
  w.db.prepare("INSERT INTO assistant_days VALUES(?,'third',?)").run(today, total)
  assert.match((await w.chat('hi', {}, 'other')).json.error, /all creators together/)
  assert.equal(w.sent.length, 2)
})
test('without a key, or with a broken request, nothing is asked', async (t) => {
  const w = world(t, [], { OPENAI_API_KEY: undefined })
  const { status, json } = await w.chat('hi')
  assert.equal(status, 503)
  assert.match(json.error, /isn’t available yet/)
  assert.equal((await w.call('owner', 'GET /api/memories')).json.ready, false)
  w.env.OPENAI_API_KEY = 'sk-fixture'
  for (const rest of [
    { zone: 'Mars/Olympus' },
    { messages: [] },
    { messages: [{ role: 'system', text: 'x' }] },
    { messages: [{ role: 'assistant', text: 'x' }] },
    { messages: [{ role: 'user', text: 'x'.repeat(4001) }] },
  ])
    assert.equal((await w.chat('hi', rest)).status, 400)
  assert.equal(w.sent.length, 0)
  assert.equal(w.db.prepare('SELECT count(*) n FROM assistant_days').get().n, 0)
})
test('a failure at OpenAI is logged here, and explained there', async (t) => {
  const w = world(t, [Response.json({ error: { message: 'Bad key sk-fixture', type: 'x', code: 'x' } }, { status: 401 })])
  const { errors, text } = await w.chat('hi')
  assert.deepEqual(errors, ['The assistant didn’t answer. Try again in a moment.'])
  assert.doesNotMatch(text, /sk-fixture/)
  assert.equal(JSON.parse(w.logs[0]).where, 'assistant')
})
