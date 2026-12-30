// What has to hold for any input, tried on many made-up ones. A failure prints
// the smallest input that breaks the rule, and a seed to run it again with.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as fc from 'fast-check'
import { seal, unseal } from '../src/accounts/accounts.ts'
import { jpegSize } from '../src/media/images.ts'
import { draft } from '../src/media/media.ts'
import * as sample from '../src/insights/sample.ts'
import { report } from '../src/shared.ts'
import { dayOf, daysIn, midnight, shares, shift, spans } from '../src/insights/statistics.ts'
import { crowded, hashtags, mentions, tagLength } from '../src/publishing/text.ts'
import { indexFirst, judge, picture } from '../src/media/video.ts'

const holds = (...args) => fc.assert(fc.property(...args))
const moment = fc.integer({
  min: Date.parse('2015-01-01'),
  max: Date.parse('2040-01-01'),
})
const provider = fc.constantFrom('instagram', 'youtube')
const period = fc.constantFrom(7, 30, 90)

test('every moment is in the one Pacific day whose midnights are around it', async () => {
  await holds(moment, (t) => {
    const day = dayOf(t)
    assert.ok(midnight(day) <= t && t < midnight(shift(day, 1)))
    assert.equal(dayOf(midnight(day)), day)
    assert.equal(dayOf(midnight(day) - 1), shift(day, -1))
  })
})
test('a period has all of its days, and follows right after the one before', async () => {
  await holds(provider, period, moment, (p, days, t) => {
    const { now, before } = spans(p, days, t)
    assert.equal(daysIn(now).length, days)
    assert.equal(daysIn(before).length, days)
    assert.equal(new Set([...daysIn(before), ...daysIn(now)]).size, 2 * days)
    assert.equal(shift(before.to, 1), now.from)
    // Today isn't over, so it doesn't count yet.
    assert.ok(now.to < dayOf(t))
  })
})
test('shares add up to 100, or there are none', async () => {
  const rows = fc.array(fc.record({ key: fc.string(), value: fc.nat() }))
  await holds(rows, (rows) => {
    const sum = shares(rows).reduce((a, r) => a + r.value, 0)
    assert.ok(sum === 0 || Math.abs(sum - 100) < 1e-6)
  })
})

test('tags count as YouTube would write them down', async () => {
  await holds(fc.array(fc.string({ minLength: 1 })), (tags) => {
    const written = tags.map((t) => (/\s/.test(t) ? `"${t}"` : t)).join(',')
    assert.equal(tagLength(tags), written.length)
  })
})
test('hashtags and mentions are counted in any script, and addresses aren’t', async () => {
  const word = fc.constantFrom('reel', 'सूरज', '日の出', 'été', 'a1_b', 'ışık')
  const name = fc.constantFrom('someone', 'a.b_c', 'X9')
  const other = fc.constantFrom('hello', 'me@example.org', '#', '@', '100%', '🏔️')
  await holds(fc.array(word), fc.array(name), fc.array(other), (tags, names, rest) => {
    const caption = [...tags.map((t) => '#' + t), ...rest, ...names.map((n) => '@' + n)].join(' ')
    assert.equal(hashtags(caption), tags.length)
    assert.equal(mentions(caption), names.length)
    assert.equal(crowded(caption), tags.length > 30 || names.length > 20)
  })
})

test('a stored token opens only for its own account, and only untouched', async () => {
  const env = { TOKEN_KEY: btoa('k'.repeat(32)) }
  const token = fc.record(
    { access: fc.string({ unit: 'binary' }), refresh: fc.string() },
    { noNullPrototype: true },
  )
  await fc.assert(
    fc.asyncProperty(token, fc.string(), fc.string(), fc.nat(), async (token, a, b, n) => {
      const sealed = await seal(env, a, token)
      assert.deepEqual(await unseal(env, a, sealed), token)
      if (a !== b) await assert.rejects(unseal(env, b, sealed))
      const bytes = Buffer.from(sealed, 'base64')
      bytes[n % bytes.length] ^= 1 + (n % 255)
      await assert.rejects(unseal(env, a, bytes.toString('base64')))
      // The same token never looks the same twice.
      assert.notEqual(await seal(env, a, token), sealed)
    }),
  )
})
test('no token or address reaches the log, wherever it is in an error', async (t) => {
  let line = ''
  t.mock.method(console, 'error', (text) => (line = text))
  const letters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.+/='
  const token = fc.string({ unit: fc.constantFrom(...letters.split('')), minLength: 30, maxLength: 200 })
  const around = fc.string({ maxLength: 40 })
  await holds(token, around, around, fc.boolean(), (token, before, after, thrown) => {
    const text = `${before} ${token} https://x.example/?t=${token.slice(0, 9)} ${after}`
    report('test', thrown ? Error(text) : text)
    assert.equal(typeof JSON.parse(line).error, 'string')
    assert.ok(!line.includes(token) && !line.includes('x.example'))
  })
})

const bytes = (max) => fc.uint8Array({ maxLength: max })
test('any file at all can be looked at without an error', async () => {
  const chromas = [null, '4:0:0', '4:2:0', '4:2:2', '4:4:4']
  await holds(fc.constantFrom('avc', 'hevc', 'av1'), bytes(300), (codec, header) => {
    const { chroma, interlaced } = picture(codec, header)
    assert.ok(chromas.includes(chroma) || (codec === 'hevc' && header.length < 17))
    assert.equal(typeof interlaced, 'boolean')
  })
  // Most made-up bytes stop at the first ones, so these begin like a header.
  await holds(fc.constantFrom(66, 77, 100, 110, 122, 244), bytes(200), (profile, rest) => {
    const sps = [0x67, profile, 0, 31, ...rest]
    const header = Uint8Array.from([1, 0, 0, 0, 0, 0xe1, 0, sps.length, ...sps])
    assert.ok(chromas.includes(picture('avc', header).chroma))
  })
  await holds(bytes(300), fc.boolean(), (raw, begins) => {
    const size = jpegSize(begins ? Uint8Array.from([0xff, 0xd8, 0xff, ...raw]) : raw)
    assert.ok(size === null || (size.width > 0 && size.height > 0))
  })
  await fc.assert(
    fc.asyncProperty(bytes(400), async (raw) => {
      const first = await indexFirst(raw.length, async (a, b) => raw.slice(a, b))
      assert.equal(typeof first, 'boolean')
    }),
  )
})
test('the size of a JPEG is found behind any other segments', async () => {
  const side = fc.integer({ min: 1, max: 65535 })
  const word = (n) => [n >> 8, n & 255]
  // Comments and what cameras add, whose content can look like a marker.
  const extra = fc.array(
    fc.record({ marker: fc.constantFrom(0xe0, 0xe1, 0xfe, 0xdb, 0xc4), data: bytes(50) }),
  )
  await holds(extra, fc.constantFrom(0xc0, 0xc1, 0xc2), side, side, (extra, frame, width, height) => {
    const file = [0xff, 0xd8]
    for (const { marker, data } of extra)
      file.push(0xff, marker, ...word(data.length + 2), ...data)
    file.push(0xff, frame, ...word(11), 8, ...word(height), ...word(width), 1, 1, 17, 0)
    assert.deepEqual(jpegSize(Uint8Array.from(file)), { width, height })
  })
})
test('whether a video starts fast depends only on what comes first', async () => {
  const box = fc.record({
    type: fc.constantFrom('ftyp', 'free', 'uuid', 'moov', 'mdat'),
    length: fc.integer({ min: 16, max: 2 ** 34 }),
    long: fc.boolean(),
  })
  await fc.assert(
    fc.asyncProperty(fc.array(box, { maxLength: 60 }), async (boxes) => {
      const heads = new Map()
      let size = 0
      for (const { type, length, long } of boxes) {
        const head = new DataView(new ArrayBuffer(16))
        // Longer than 32 bits can say, it has to use the long form.
        const wide = long || length >= 2 ** 32
        head.setUint32(0, wide ? 1 : length)
        for (let i = 0; i < 4; i++) head.setUint8(4 + i, type.charCodeAt(i))
        if (wide) head.setBigUint64(8, BigInt(length))
        heads.set(size, new Uint8Array(head.buffer))
        size += length
      }
      const first = boxes.find((b) => ['moov', 'mdat'].includes(b.type))
      assert.equal(await indexFirst(size, async (at) => heads.get(at)), first?.type !== 'mdat')
    }),
  )
})
test('a verdict is a sentence or nothing, and a bigger file is never better', async () => {
  const facts = fc.record(
    {
      width: fc.integer({ min: 1, max: 8000 }),
      height: fc.integer({ min: 1, max: 8000 }),
      duration: fc.double({ min: 0.01, max: 5000, noNaN: true }),
      codec: fc.constantFrom('avc', 'hevc', 'vp9', 'av1'),
      fps: fc.double({ min: 0, max: 240 }),
      audio: fc.option(
        fc.record({
          codec: fc.constantFrom('aac', 'opus', null),
          rate: fc.constantFrom(44100, 48000, 96000),
          channels: fc.integer({ min: 1, max: 8 }),
        }),
      ),
      bitrate: fc.nat(50e6),
      chroma: fc.constantFrom('4:2:0', '4:2:2', null),
      interlaced: fc.boolean(),
      front: fc.boolean(),
    },
    // What older videos are missing.
    { requiredKeys: ['width', 'height', 'duration', 'codec', 'fps'] },
  )
  await holds(facts, fc.nat(4e9), fc.nat(4e9), (facts, a, b) => {
    const [small, large] = [a, b].sort((x, y) => x - y).map((size) => judge(facts, size))
    for (const text of Object.values(small)) assert.match(text, /^$|^[A-Z].+\.$/s)
    if (small.instagram) assert.ok(large.instagram)
    assert.equal(small.youtube, large.youtube)
  })
})

test('a draft is written down the same way, whatever order it arrives in', async () => {
  // Confirming a post compares the text of both, so this may never differ.
  const image = fc.option(
    fc.record({ id: fc.uuid(), frame: fc.option(fc.record({ video: fc.uuid(), at: fc.nat() })) }),
  )
  const reel = {
    caption: fc.string({ maxLength: 2200 }),
    cover: image,
    reel: fc.record({
      trial: fc.constantFrom('', 'manual', 'auto'),
      feed: fc.boolean(),
      collaborators: fc.array(fc.constantFrom('a', 'b.c', 'd_1'), { maxLength: 3 }),
      ai: fc.boolean(),
    }),
  }
  const short = {
    title: fc.string({ maxLength: 100 }),
    description: fc.string({ maxLength: 500 }),
    privacy: fc.constantFrom('', 'private', 'public', 'unlisted'),
    audience: fc.constantFrom('', 'kids', 'general'),
    thumbnail: image,
    short: fc.record(
      {
        tags: fc.array(fc.string({ minLength: 1 }), { maxLength: 9 }),
        ai: fc.boolean(),
        paid: fc.boolean(),
        partner: fc.constantFrom('', '@brand'),
      },
      // Drafts from before promotions stay as they were.
      { requiredKeys: ['tags', 'ai'] },
    ),
  }
  const channel = fc.oneof(
    fc.record({ provider: fc.constant('instagram'), id: fc.uuid(), custom: fc.option(fc.record(reel)) }),
    fc.record({ provider: fc.constant('youtube'), id: fc.uuid(), custom: fc.option(fc.record(short)) }),
  )
  const any = fc.record({
    original: fc.uuid(),
    alternate: fc.option(fc.uuid()),
    instagram: fc.constant(true),
    youtube: fc.boolean(),
    ...reel,
    ...short,
    channels: fc.uniqueArray(channel, { maxLength: 4, selector: (c) => c.id }),
  })
  const reversed = (x) =>
    Array.isArray(x)
      ? x.map(reversed)
      : x && typeof x === 'object'
        ? Object.fromEntries(Object.entries(x).reverse().map(([k, v]) => [k, reversed(v)]))
        : x
  await holds(any, (d) => {
    const stored = JSON.stringify(draft.parse(d))
    assert.equal(JSON.stringify(draft.parse(reversed(d))), stored)
    assert.equal(JSON.stringify(draft.parse(JSON.parse(stored))), stored)
    assert.deepEqual(JSON.parse(stored), JSON.parse(JSON.stringify(d)))
  })
})
test('made-up statistics are whole for any account', async () => {
  await holds(provider, fc.string(), period, (provider, external, days) => {
    const account = { provider, external }
    const { totals, daily, followers } = sample.overview(account, days)
    assert.ok(followers > 0)
    for (const list of Object.values(daily)) assert.equal(list.length, days)
    for (const { now, before } of Object.values(totals))
      for (const n of [now, before]) assert.ok(n === null || (Number.isFinite(n) && n >= 0))
    const { posts } = sample.posts(account, days)
    assert.equal(new Set(posts.map((p) => p.id)).size, posts.length)
    // The newest is always among them, whatever the period.
    const { posts: newest } = sample.latest(account)
    assert.ok(posts.some((p) => p.id === newest[0].id))
  })
})
