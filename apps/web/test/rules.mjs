// What has to hold for any draft, calendar or chart, tried on many made-up ones.
// A failure prints the smallest input that breaks the rule, and a seed.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as fc from 'fast-check'
import { contentFor } from '../../api/src/media/media.ts'
import { runs, ticks } from '../src/analytics/chart.tsx'
import {
  addDays,
  bestTimes,
  dayKey,
  days,
  firstDay,
  gather,
  lanes,
  median,
  nextFree,
  nextTime,
  sameDay,
  soon,
  startOfWeek,
} from '../src/shared/dates.ts'
import { channelsFor, currentFrames, empty, settle, sharedText, textFor } from '../src/compose/draft.ts'
import { policies } from '../src/legal/policy.ts'
import { csv } from '../src/shared/csv.ts'
import { recounted } from '../src/analytics/recounts.ts'
import { together } from '../src/analytics/together.ts'

const holds = (...args) => fc.assert(fc.property(...args))
const minute = 60000
const moment = fc.integer({ min: Date.parse('2020-01-01'), max: Date.parse('2035-01-01') })

// Places where the clocks change by an hour, by half of one, at midnight, on the
// other half of the year, or never.
const zones = [
  'UTC',
  'America/New_York',
  'Europe/London',
  'Asia/Kolkata',
  'Australia/Lord_Howe',
  'America/Santiago',
]
for (const zone of zones)
  test(`dates in ${zone}`, async (t) => {
    const was = process.env.TZ
    process.env.TZ = zone
    t.after(() => {
      if (was === undefined) delete process.env.TZ
      else process.env.TZ = was
    })
    await holds(moment, fc.integer({ min: 0, max: 45 }), (at, n) => {
      const first = addDays(new Date(at), 0)
      const list = days(first, addDays(first, n))
      assert.equal(list.length, n + 1)
      assert.equal(new Set(list.map(dayKey)).size, n + 1)
      assert.ok(sameDay(at, first))
    })
    await holds(moment, (at) => {
      const d = new Date(at)
      const start = startOfWeek(d)
      // Whether it starts on a Sunday or a Monday.
      assert.equal(start.getDay(), firstDay() % 7)
      assert.ok(days(start, addDays(start, 6)).some((x) => sameDay(at, x)))
    })
    await holds(moment, fc.nat(30), (now, ahead) => {
      const day = addDays(new Date(now), ahead)
      // In the last minute of a day, nothing is left of it.
      fc.pre(now < addDays(day, 1).getTime() - minute)
      const free = nextFree(day, now)
      assert.ok(free > now && sameDay(free, day))
    })
    await holds(moment, fc.nat(6), fc.nat(23), (now, weekday, hour) => {
      const next = nextTime(weekday, hour, now)
      assert.ok(next > now + 10 * minute && next < now + 8 * 86400000)
      assert.equal(new Date(next).getDay(), weekday)
    })
    await holds(moment, (now) => {
      const times = soon(now).map((x) => x.time)
      assert.ok(times.length > 1 && times.every((x) => x > now + 15 * minute))
      assert.deepEqual(times, times.toSorted((a, b) => a - b))
    })
  })

const jobs = fc
  .array(
    fc.record({
      post: fc.constantFrom('a', 'b', 'c', 'd'),
      provider: fc.constantFrom('instagram', 'youtube'),
      title: fc.constantFrom('', 'Title'),
      due: fc.nat(600).map((n) => n * 20000),
    }),
    { maxLength: 25 },
  )
  .map((list) => list.map((j, i) => ({ ...j, id: 'j' + String(i).padStart(2, '0') })))
test('every post is in the calendar once, whatever order the API lists them in', async () => {
  await holds(jobs, fc.func(fc.nat()), (jobs, mix) => {
    const slots = gather(jobs)
    assert.deepEqual(
      slots.flatMap((s) => s.jobs.map((j) => j.id)).sort(),
      jobs.map((j) => j.id),
    )
    for (const s of slots) {
      assert.ok(s.name && s.jobs.every((j) => j.post === s.post && j.due >= s.due))
      assert.equal(s.due, s.jobs[0].due)
    }
    const due = slots.map((s) => s.due)
    assert.deepEqual(due, due.toSorted((a, b) => a - b))
    const mixed = jobs.toSorted((a, b) => mix(a.id) - mix(b.id))
    assert.deepEqual(gather(mixed), slots)
  })
})
test('posts in the calendar never cover each other, and none goes missing', async () => {
  await holds(jobs, fc.integer({ min: 1, max: 90 }), (jobs, length) => {
    const slots = gather(jobs)
    const placed = lanes(slots, length * minute)
    // One that stands for others counts itself too.
    assert.equal(placed.reduce((n, p) => n + (p.hidden || 1), 0), slots.length)
    for (const p of placed) {
      assert.ok(p.lane < p.of && p.of <= 2)
      for (const other of placed)
        if (p !== other && Math.abs(p.slot.due - other.slot.due) < length * minute) {
          assert.notEqual(p.lane, other.lane)
          assert.deepEqual([p.of, other.of], [2, 2])
        }
    }
  })
})
test('averages and medians are between the lowest and the highest', async () => {
  const views = fc.array(fc.nat(1e9), { minLength: 1 })
  await holds(views, (list) => {
    const middle = median(list)
    assert.ok(middle >= Math.min(...list) && middle <= Math.max(...list))
    assert.ok(list.filter((x) => x <= middle).length >= list.length / 2)
    assert.ok(list.filter((x) => x >= middle).length >= list.length / 2)
  })
  const post = fc.record({ at: moment, stats: fc.record({ views: fc.option(fc.nat(1e6)) }) })
  await holds(fc.array(post), (posts) => {
    const cells = [...bestTimes(posts).values()]
    const counted = posts.filter((p) => p.stats.views !== null)
    assert.equal(cells.reduce((n, c) => n + c.posts.length, 0), counted.length)
    for (const { average, posts, part } of cells) {
      const all = posts.map((p) => p.stats.views)
      assert.ok(average >= Math.min(...all) && average <= Math.max(...all))
      assert.ok(part >= 0 && part < 4)
    }
  })
})
test('a chart reaches its highest value in a few even steps', async () => {
  // Averages can have a fraction, and there can be nothing at all.
  await holds(fc.oneof(fc.nat(1e9), fc.double({ min: 0.01, max: 1e12, noNaN: true })), (max) => {
    const steps = ticks(max)
    assert.ok(steps.length > 1 && steps.length <= 6)
    assert.equal(steps[0], 0)
    assert.ok(steps.at(-1) >= max)
    // Counts are whole, so half a view would be odd.
    assert.ok(steps.every((x) => Number.isInteger(x)), String(steps))
  })
  await holds(fc.array(fc.option(fc.nat())), (values) => {
    const drawn = values.map(() => null)
    for (const run of runs(values)) {
      assert.ok(run.length)
      for (const [i, v] of run) drawn[i] = v
    }
    assert.deepEqual(drawn, values)
  })
})

// Drafts for accounts that may or may not be connected.
const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333']
const optional = (x) => fc.option(x, { nil: undefined })
const cover = fc.option(
  fc.record({ id: fc.uuid(), frame: fc.option(fc.record({ video: fc.constantFrom('old', 'new'), at: fc.nat() })) }),
)
const reel = {
  caption: fc.string(),
  cover: optional(cover),
  reel: optional(fc.constant({ trial: 'auto', feed: true, collaborators: [], ai: true })),
}
const short = {
  title: fc.string(),
  description: fc.string(),
  privacy: fc.constantFrom('', 'public'),
  audience: fc.constantFrom('', 'kids'),
  thumbnail: optional(cover),
  short: optional(fc.constant({ tags: ['a'], ai: true })),
}
const channel = (provider, custom) =>
  fc.record({
    provider: fc.constant(provider),
    id: fc.constantFrom(...ids),
    custom: fc.option(fc.record(custom)),
  })
const drafts = fc.record({
  instagram: fc.boolean(),
  youtube: fc.boolean(),
  ...reel,
  ...short,
  channels: fc.uniqueArray(fc.oneof(channel('instagram', reel), channel('youtube', short)), {
    selector: (c) => c.id,
  }),
})
const connected = fc.uniqueArray(
  fc.record({ provider: fc.constantFrom('instagram', 'youtube'), id: fc.constantFrom(...ids) }),
  { selector: (a) => a.id },
)
test('what the page shows an account gets is what the API sends it', async () => {
  await holds(drafts, fc.constantFrom(...ids), (d, id) => {
    const { channels, ...shown } = textFor(d, d.channels.find((c) => c.id === id)?.custom)
    assert.deepEqual(contentFor(d, id), shown)
    assert.equal(channels, d.channels)
  })
})
test('writing down the accounts of a draft changes nothing the next time', async () => {
  await holds(drafts, connected, (d, accounts) => {
    const once = settle(d, accounts)
    assert.deepEqual(settle(once, accounts), once)
    assert.equal(settle(d), d)
    for (const p of ['instagram', 'youtube']) {
      const before = d.channels.filter((c) => c.provider === p)
      const after = once.channels.filter((c) => c.provider === p)
      // What was chosen stays, and only an only account is added.
      if (before.length) assert.deepEqual(after, before)
      if (!d[p]) assert.equal(after.length, before.length)
      if (d[p]) assert.deepEqual(after, channelsFor(d, p, accounts))
    }
  })
})
test('a frame of a video that is gone is gone everywhere, and nothing else is', async () => {
  await holds(drafts, (d) => {
    const next = currentFrames(d, ['new', undefined])
    assert.ok(!JSON.stringify(next).includes('"old"'))
    assert.deepEqual(structuredClone(currentFrames(next, ['new'])), structuredClone(next))
    const without = (x) =>
      JSON.stringify(x, (key, value) => (['cover', 'thumbnail'].includes(key) ? null : value))
    assert.equal(without(next), without({ ...d, cover: next.cover, thumbnail: next.thumbnail }))
    // Structured clones, since the made-up ones have no prototype.
    assert.deepEqual(structuredClone(currentFrames(d, ['old', 'new'])), structuredClone(d))
  })
})
test('each platform’s text is its own, and together they are all of it', async () => {
  const ig = Object.keys(sharedText(empty, 'instagram'))
  const yt = Object.keys(sharedText(empty, 'youtube'))
  const li = Object.keys(sharedText(empty, 'linkedin'))
  const all = new Set([...ig, ...yt, ...li])
  assert.equal(all.size, ig.length + yt.length + li.length)
  for (const key of ['instagram', 'youtube', 'linkedin', 'channels']) all.add(key)
  for (const key of Object.keys(empty)) assert.ok(all.has(key), key)
})
test('the operator’s details can’t add anything to the policies but text', async () => {
  const plain = policies({ name: 'x', contact: 'x', country: 'x' })
  const tags = (html) => html.match(/<[^>]*>/g).length
  const nasty = fc
    .array(fc.constantFrom('<script>', '"', "'", '&', '>', '<img onerror=x>', 'a', '`'), { minLength: 1 })
    .map((list) => list.join(''))
  await holds(nasty, nasty, nasty, (name, contact, country) => {
    const pages = policies({ name, contact, country })
    for (const page of ['privacy', 'terms']) {
      assert.equal(tags(pages[page]), tags(plain[page]))
      assert.doesNotMatch(pages[page], /<script|<img/)
    }
  })
})

// Reads a sheet back the way a spreadsheet does.
function read(text) {
  const rows = [['']]
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted && c === '"' && text[i + 1] === '"') rows.at(-1)[rows.at(-1).length - 1] += text[i++]
    else if (c === '"') quoted = !quoted
    else if (!quoted && c === ',') rows.at(-1).push('')
    else if (!quoted && c === '\r' && text[i + 1] === '\n') {
      rows.push([''])
      i++
    } else rows.at(-1)[rows.at(-1).length - 1] += c
  }
  return rows
}
const tricky = fc.string({
  unit: fc.constantFrom('=', '+', '-', '@', '"', ',', '\r', '\n', '\t', ' ', 'a', 'é', '🎬'),
})
test('a sheet says what it was given, and nothing in it runs as a formula', () =>
  holds(fc.array(fc.array(tricky, { minLength: 1, maxLength: 4 }), { minLength: 1, maxLength: 4 }), (rows) => {
    const back = read(csv(rows))
    assert.equal(back.length, rows.length)
    back.forEach((row, i) => {
      assert.deepEqual(row.map((x) => x.replace(/^'/, '')), rows[i])
      for (const cell of row) assert.doesNotMatch(cell, /^\s*[=+\-@]/)
    })
  }))
test('posts have their newest numbers, unless those aren’t about the period', () => {
  const post = (id, at, views, rest) => ({ id, at, stats: { views, minutes: 5, ...rest } })
  const list = together(
    [post('new', 200, 10), post('old', 50, 3), post('quiet', 150, 1), { ...post('live', 160, 1), state: 'live' }],
    [
      post('just', 300, 1, { minutes: null }),
      post('new', 200, 40, { minutes: null }),
      post('live', 160, 2),
      // Everything it ever had, from years before the period.
      post('old', 50, 9000),
      post('older', 40, 8000),
    ],
    100,
  )
  assert.deepEqual(
    list.map((p) => [p.id, p.stats.views, p.stats.minutes]),
    [['just', 1, null], ['new', 40, 5], ['old', 3, 5], ['quiet', 1, 5], ['live', 2, 5]],
  )
  // One that was live has ended.
  assert.equal(list.at(-1).state, undefined)
  // Unless the newest ones were read before the others.
  const [added, both] = together(
    [{ ...post('both', 200, 5000, { likes: null }), state: undefined }],
    [post('added', 300, 1), { ...post('both', 200, 100, { likes: 4 }), state: 'live' }],
    100,
    false,
  )
  assert.deepEqual([added.id, both.stats, both.state], ['added', { views: 5000, minutes: 5, likes: 4 }, undefined])
})
test('a number in a sheet stays one, and one that isn’t known stays empty', () => {
  assert.equal(csv([['Likes', -3, null, 1.5]]), 'Likes,-3,,1.5')
})
test('a new way of counting is explained while it’s part of what is compared', () => {
  const said = (provider, from, to) => recounted(provider, { from, to }, (day) => day).join(' ')
  assert.match(said('instagram', '2026-12-13', '2026-12-14'), /interactions in another way since 2026-12-14.*can come from it/)
  assert.equal(said('instagram', '2026-12-14', '2026-12-20'), '')
  assert.equal(said('instagram', '2026-12-01', '2026-12-13'), '')
  // Half a year has both of YouTube's.
  const both = recounted('youtube', { from: '2026-07-01', to: '2026-12-21' }, (day) => day)
  assert.deepEqual([both.length, /August/.test(both[0]), /2026-11-16.*on a TV/.test(both[1])], [2, true, true])
  assert.match(said('youtube', '2026-08-26', '2026-09-30'), /August/)
  assert.equal(said('youtube', '2026-08-27', '2026-09-30'), '')
  assert.doesNotMatch(said('youtube', '2026-11-01', '2026-11-30'), /August/)
})
