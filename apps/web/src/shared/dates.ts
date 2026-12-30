import type { Post } from '../../../api/src/insights/statistics'
import type { Job } from '../publishing/delivery'

// The start of another day, or of this one with 0. It goes by the calendar,
// since a day can have 23 or 25 hours.
export const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
let cachedLang: string | undefined
let cachedFirstDay = 1
// The day a week starts on where the reader lives, counted from Sunday.
export function firstDay() {
  const lang = navigator.language
  if (lang === cachedLang) return cachedFirstDay
  const locale = new Intl.Locale(lang) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number }
    weekInfo?: { firstDay: number }
  }
  // Browsers without this get Monday.
  cachedLang = lang
  cachedFirstDay = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1
  return cachedFirstDay
}
export const startOfWeek = (d: Date) =>
  addDays(d, -((d.getDay() - firstDay() + 7) % 7))
export const sameDay = (t: number, d: Date) => {
  const x = new Date(t)
  return (
    x.getDate() === d.getDate() &&
    x.getMonth() === d.getMonth() &&
    x.getFullYear() === d.getFullYear()
  )
}
export const dayKey = (d: Date) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-')
export function days(first: Date, last: Date) {
  const list = []
  for (let d = first; d <= last; d = addDays(d, 1)) list.push(d)
  return list
}
// Early evening, or the next full hour once that's over.
export function nextFree(d: Date, now: number) {
  const evening = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 18)
  if (evening.getTime() > now) return evening.getTime()
  const next = new Date(now)
  next.setHours(next.getHours() + 1, 0, 0, 0)
  // An hour from now can already be tomorrow.
  return sameDay(next.getTime(), d)
    ? next.getTime()
    : Math.min(addDays(d, 1).getTime() - 60000, now + 600000)
}

// Times people often post at, that are still ahead.
export function soon(now = Date.now()) {
  const today = new Date(now)
  return [
    [0, 12],
    [0, 18],
    [1, 9],
    [1, 12],
    [1, 18],
  ]
    .map(([days, hour]) => {
      const d = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() + days,
        hour,
      )
      return {
        time: d.getTime(),
        label:
          (days ? 'Tomorrow ' : 'Today ') +
          d.toLocaleTimeString(undefined, { timeStyle: 'short' }),
      }
    })
    .filter((t) => t.time > now + 15 * 60000)
    .slice(0, 3)
}

// One post at one time, for all the accounts it goes to.
export type Slot = {
  key: string
  post: string
  due: number
  name: string
  jobs: Job[]
}
export function gather(
  jobs: Job[],
  // What a draft is called now, by its ID.
  titles = new Map<string, string>(),
): Slot[] {
  const slots: Slot[] = []
  const latest = new Map<string, Slot>()
  // Those at the same moment keep their order, whichever changed last.
  for (const j of jobs.toSorted(
    (a, b) => a.due - b.due || (a.id < b.id ? -1 : 1),
  )) {
    const slot = latest.get(j.post)
    // "Publish now" reaches each account a moment later than the last.
    if (slot && j.due - slot.due < 60000) {
      slot.jobs.push(j)
      continue
    }
    const next = { key: j.id, post: j.post, due: j.due, name: '', jobs: [j] }
    latest.set(j.post, next)
    slots.push(next)
  }
  for (const s of slots) {
    // Only YouTube has titles. Instagram's jobs are named after their file.
    const title = s.jobs.find((j) => j.provider === 'youtube')?.title
    s.name =
      title ||
      titles.get(s.post) ||
      s.jobs.find((j) => j.title)?.title ||
      'Video'
  }
  return slots
}

type Placed = {
  slot: Slot
  lane: number
  // How many share the width.
  of: number
  // For the last lane, how many posts it stands for when they don't fit.
  hidden: number
}
// Puts posts that would cover each other side by side, two at most. Where a
// post is shown can differ from its time, as at the very end of a day.
export function lanes(
  slots: Slot[],
  length: number,
  place = (s: Slot) => s.due,
): Placed[] {
  const placed: Placed[] = []
  let group: Placed[] = []
  let end0 = 0,
    end1 = 0,
    twoLanes = false
  let lastLane1: Placed | undefined
  for (const slot of slots) {
    const start = place(slot)
    if (start >= (end0 > end1 ? end0 : end1)) {
      group = []
      end0 = 0
      end1 = 0
      twoLanes = false
      lastLane1 = undefined
    }
    const lane = start >= end0 ? 0 : start >= end1 ? 1 : -1
    if (lane === -1) {
      lastLane1!.hidden = (lastLane1!.hidden || 1) + 1
      continue
    }
    if (lane === 0) end0 = start + length
    else end1 = start + length
    const next = { slot, lane, of: twoLanes ? 2 : 1, hidden: 0 }
    group.push(next)
    placed.push(next)
    if (lane === 1) {
      lastLane1 = next
      if (!twoLanes) {
        twoLanes = true
        for (const p of group) p.of = 2
      }
    }
  }
  return placed
}

// The next time it's that weekday and hour.
export function nextTime(weekday: number, hour: number, now = Date.now()) {
  const today = new Date(now)
  const day = addDays(today, (weekday - today.getDay() + 7) % 7)
  const at = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour).getTime()
  // Leaves a moment to finish the post.
  return at(day) > now + 600000 ? at(day) : at(addDays(day, 7))
}
// When posts did best, by the reader's own clock.
export function bestTimes(posts: Post[]) {
  const cells = new Map<
    string,
    { weekday: number; part: number; posts: Post[]; average: number }
  >()
  for (const p of posts) {
    if (p.stats.views === null) continue
    const d = new Date(p.at)
    const [weekday, part] = [d.getDay(), Math.floor(d.getHours() / 6)]
    const key = weekday + ' ' + part
    const cell = cells.get(key) ?? { weekday, part, posts: [], average: 0 }
    cell.posts.push(p)
    cells.set(key, cell)
  }
  for (const c of cells.values())
    c.average =
      c.posts.reduce((sum, p) => sum + p.stats.views!, 0) / c.posts.length
  return cells
}
export function median(list: number[]) {
  const sorted = [...list].sort((a, b) => a - b)
  const half = sorted.length >> 1
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
}
