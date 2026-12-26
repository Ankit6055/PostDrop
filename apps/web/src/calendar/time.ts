import type { DragEvent, MouseEvent } from 'react'
import { calendar } from '../shared/page'
import { addDays } from '../shared/dates'

// How far down the week something is, in minutes. An entry is as tall as 50.
export const dayLength = 24 * 60
export const tall = 50
export const down = (minutes: number) => `${(100 * minutes) / dayLength}%`
export const time = (t: number) =>
  new Date(t).toLocaleTimeString(undefined, { timeStyle: 'short' })

export const endOf = (d: Date) => addDays(d, 1).getTime()
export const longDay = (d: Date) =>
  d.toLocaleDateString(undefined, {
    calendar,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

// The time in the reader's own way, with AM or PM apart so it can wrap.
export const clock = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })

export function top(t: number) {
  const d = new Date(t)
  return d.getHours() * 60 + d.getMinutes()
}
// The last posts of a day still show in full.
export const place = (t: number) => Math.min(top(t), dayLength - tall)
export function under(e: MouseEvent, day: Element) {
  const box = day.getBoundingClientRect()
  return ((e.clientY - box.top) / box.height) * dayLength
}
// Whether a drag left this day, and not just for something inside it.
export const left = (e: DragEvent) =>
  !(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)
export function sameTime(time: number, d: Date) {
  const t = new Date(time)
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate(),
    t.getHours(),
    t.getMinutes(),
  ).getTime()
}

export const isAhead = (value: string) => new Date(value).getTime() > Date.now()
