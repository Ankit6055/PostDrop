// Days with 23 or 25 hours are where date code goes wrong, so this runs in a
// time zone that has them. In 2026 they are 8 March and 1 November.
process.env.TZ = 'America/New_York'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runs, ticks } from '../src/analytics/chart.tsx'
import {
  addDays,
  bestTimes,
  dayKey,
  days,
  gather,
  lanes,
  median,
  nextFree,
  nextTime,
  soon,
  startOfWeek,
} from '../src/shared/dates.ts'

const at = (...parts) => new Date(...parts).getTime()
const hour = 3600000
const job = (id, post, due, rest) => ({ id, post, due, status: 'scheduled', ...rest })

test('weeks and months count days, not hours', () => {
  const week = days(new Date(2026, 2, 8), new Date(2026, 2, 14)).map(dayKey)
  assert.deepEqual(week, [8, 9, 10, 11, 12, 13, 14].map((d) => '2026-3-' + d))
  assert.equal(addDays(new Date(2026, 9, 31), 1).getHours(), 0)
  assert.equal(addDays(new Date(2026, 10, 1), 1).getDate(), 2)
  assert.equal(days(new Date(2026, 9, 26), new Date(2026, 11, 6)).length, 42)
})

test('a week starts on the day it does where the reader lives', () => {
  const language = (value) =>
    Object.defineProperty(navigator, 'language', { value, configurable: true })
  const was = navigator.language
  // Sunday 25 October to Sunday 1 November, over the end of a month.
  const starts = () => days(new Date(2026, 9, 25), new Date(2026, 10, 1)).map((d) => dayKey(startOfWeek(d)))
  language('en-US')
  assert.deepEqual(starts(), [...Array(7).fill('2026-10-25'), '2026-11-1'])
  language('en-GB')
  assert.deepEqual(starts(), ['2026-10-19', ...Array(7).fill('2026-10-26')])
  language(was)
})

test('a free time is always ahead, and on the day asked for', () => {
  const day = new Date(2026, 5, 10)
  assert.equal(nextFree(day, at(2026, 5, 1)), at(2026, 5, 10, 18))
  assert.equal(nextFree(day, at(2026, 5, 10, 18)), at(2026, 5, 10, 19))
  assert.equal(nextFree(day, at(2026, 5, 10, 21, 20)), at(2026, 5, 10, 22))
  const late = nextFree(day, at(2026, 5, 10, 23, 20))
  assert.equal(late, at(2026, 5, 10, 23, 30))
})

test('suggested times leave out the ones that are over', () => {
  const now = at(2026, 5, 10, 17, 50)
  assert.deepEqual(
    soon(now).map((t) => t.time),
    [at(2026, 5, 11, 9), at(2026, 5, 11, 12), at(2026, 5, 11, 18)],
  )
  assert.ok(soon(now).every((t) => t.label.startsWith('Tomorrow')))
  assert.equal(soon(at(2026, 5, 10, 8))[0].time, at(2026, 5, 10, 12))
})

test('one post to several accounts is one entry', () => {
  const now = at(2026, 5, 10, 9)
  const slots = gather([
    job('c', 'one', now + 4000),
    job('a', 'one', now),
    job('b', 'two', now),
    // The same post again, later on.
    job('d', 'one', now + hour),
  ])
  assert.deepEqual(
    slots.map((s) => s.jobs.map((j) => j.id).join()),
    ['a,c', 'b', 'd'],
  )
  assert.equal(new Set(slots.map((s) => s.key)).size, 3)
  // The latest change comes first from the API, which mustn't rename an entry.
  const pair = [job('a', 'one', now), job('b', 'one', now)]
  assert.equal(gather(pair)[0].key, gather(pair.toReversed())[0].key)
  // Its name doesn't depend on which account comes first.
  const named = (...jobs) =>
    gather(jobs, new Map([['one', 'Draft title']])).map((s) => s.name)
  const file = job('a', 'one', now, { provider: 'instagram', title: 'a.mp4' })
  const title = job('b', 'one', now, { provider: 'youtube', title: 'Title' })
  assert.deepEqual(named(file, title), ['Title'])
  assert.deepEqual(named(title, file), ['Title'])
  assert.deepEqual(named(file), ['Draft title'])
  assert.deepEqual(named({ ...file, post: 'two' }), ['a.mp4'])
  assert.deepEqual(named(job('c', 'two', now)), ['Video'])
})

test('posts that would cover each other sit side by side', () => {
  const now = at(2026, 5, 10, 9)
  const place = (...minutes) =>
    lanes(
      gather(minutes.map((m, i) => job('j' + i, 'p' + i, now + m * 60000))),
      50 * 60000,
    ).map((p) => [p.lane, p.of, p.hidden])
  assert.deepEqual(place(0, 60), [[0, 1, 0], [0, 1, 0]])
  assert.deepEqual(place(0, 20), [[0, 2, 0], [1, 2, 0]])
  // The second place stands for itself and the two that don't fit.
  assert.deepEqual(place(0, 5, 10, 15), [[0, 2, 0], [1, 2, 3]])
  assert.deepEqual(place(0, 5, 10, 200), [[0, 2, 0], [1, 2, 2], [0, 1, 0]])
  // At the end of a day they are shown higher up, where they can meet.
  const late = gather([job('a', 'a', now), job('b', 'b', now + hour)])
  assert.deepEqual(lanes(late, 50 * 60000).map((p) => p.of), [1, 1])
  assert.deepEqual(lanes(late, 50 * 60000, () => 0).map((p) => p.of), [2, 2])
})

test('the best time comes from what was posted then', () => {
  const post = (time, views) => ({ at: time, stats: { views } })
  const cells = bestTimes([
    post(at(2026, 5, 10, 18), 100),
    post(at(2026, 5, 17, 23, 59), 300),
    post(at(2026, 5, 11, 0), 50),
    post(at(2026, 5, 11, 1), null),
  ])
  // Both Wednesdays, 10 and 17 June, were evenings.
  assert.equal(cells.get('3 3').average, 200)
  assert.equal(cells.get('4 0').posts.length, 1)
  assert.equal(nextTime(3, 18, at(2026, 5, 10, 9)), at(2026, 5, 10, 18))
  assert.equal(nextTime(3, 18, at(2026, 5, 10, 17, 55)), at(2026, 5, 17, 18))
  assert.equal(nextTime(0, 18, at(2026, 2, 7, 20)), at(2026, 2, 8, 18))
  assert.equal(median([5, 1, 3]), 3)
  assert.equal(median([4, 1, 3, 2]), 2.5)
})

test('a chart has round steps, and gaps where numbers are missing', () => {
  assert.deepEqual(ticks(0), [0, 1])
  assert.deepEqual(ticks(NaN), [0, 1])
  assert.deepEqual(ticks(3), [0, 1, 2, 3])
  assert.deepEqual(ticks(5050), [0, 2000, 4000, 6000])
  for (const max of [1, 7, 99, 101, 12345, 9.9e9]) {
    const steps = ticks(max)
    assert.ok(steps.at(-1) >= max && steps.length <= 6, String(max))
  }
  assert.deepEqual(runs([1, null, 2, 3, null, null]), [[[0, 1]], [[2, 2], [3, 3]]])
  assert.deepEqual(runs([null]), [])
})
