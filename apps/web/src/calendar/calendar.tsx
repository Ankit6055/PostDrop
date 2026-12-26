import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Account } from '../accounts/accounts'
import { api } from '../shared/api'
import { ChannelFilter, channelKey } from '../studio/dashboard'
import { zone, type Job } from '../publishing/delivery'
import type { Post } from '../compose/draft'
import {
  calendar,
  Head,
  Segments,
  toHeading,
  usePhone,
  useSaved,
} from '../shared/page'
import {
  addDays,
  days,
  gather,
  nextFree,
  sameDay,
  startOfWeek,
  type Slot,
} from '../shared/dates'
import { Agenda } from './agenda'
import { Dialog, Details, Fill, Change } from './dialogs'
import { Chip } from './entry'
import { Month } from './month'
import { endOf, longDay } from './time'
import { Week } from './week'
import './calendar.css'

const range = (from: Date, to: Date) =>
  new Intl.DateTimeFormat(undefined, {
    calendar,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).formatRange(from, to)

function useNow() {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  return now
}

export function Calendar({
  jobs,
  loaded,
  posts,
  accounts,
  busy,
  working,
  open,
  create,
  act,
}: {
  jobs: Job[]
  loaded: boolean
  posts: Post[]
  accounts?: Account[]
  busy: boolean
  // The name of the unsaved post in the composer, if there is one.
  working?: string
  // These open a draft or the composer, for a time if one was picked.
  open: (post: string, slot?: number) => void
  create: (slot?: number) => void
  // Runs a change, then shows its message and the latest posts.
  act: (fn: () => Promise<string>) => void
}) {
  const phone = usePhone()
  const now = useNow()
  const [mode, show] = useSaved('postdrop-calendar', ['week', 'month'], 'week')
  const [day, go] = useState(() => new Date())
  const [filter, choose] = useState('')
  const month = mode === 'month'
  const first = month
    ? startOfWeek(new Date(day.getFullYear(), day.getMonth(), 1))
    : startOfWeek(day)
  // Only as many weeks as the month touches.
  const last = month
    ? addDays(
        startOfWeek(new Date(day.getFullYear(), day.getMonth() + 1, 0)),
        6,
      )
    : addDays(first, 6)
  const shown = days(first, last)
  const from = first.getTime(),
    to = addDays(last, 1).getTime()
  // The studio only follows the latest posts, so ask when there may be more.
  const crowded = jobs.length >= 500
  const [older, setOlder] = useState<{ from: number; to: number; jobs: Job[] }>()
  const [problem, setProblem] = useState('')
  // New posts can change the others too, so they are asked for again.
  const latest = crowded && jobs
  useEffect(() => {
    if (!latest) return
    let stale = false
    api(`/jobs?from=${from}&to=${to}`).then(
      (jobs) => {
        if (stale) return
        setOlder({ from, to, jobs })
        setProblem('')
      },
      (e) => stale || setProblem(e.message),
    )
    return () => {
      stale = true
    }
  }, [latest, from, to])
  // Until then, an empty week may only look like one.
  const complete =
    loaded &&
    (!crowded || (!problem && older?.from === from && older.to === to))
  const known = new Set(jobs.map((j) => j.id))
  const all = [
    ...jobs,
    ...((crowded && older?.jobs) || []).filter((j) => !known.has(j.id)),
  ].filter((j) => j.status !== 'canceled')
  const current = all.some((j) => channelKey(j) === filter) ? filter : ''
  const slots = gather(
    all.filter(
      (j) =>
        j.due >= from && j.due < to && (!current || channelKey(j) === current),
    ),
    new Map(posts.map((p) => [p.id, p.draft.title.trim()])),
  )
  const on = (d: Date) => slots.filter((s) => sameDay(s.due, d))

  // One of its posts, since its time can change while it's open.
  const [detail, setDetail] = useState<string>()
  // The post that was opened from a day, to return to in its list.
  const seen = useRef('')
  const [listed, setListed] = useState<Date>()
  const [picking, pick] = useState<number>()
  const [change, setChange] = useState<{ slot: Slot; to?: number }>()
  const opened =
    detail && slots.find((s) => s.jobs.some((j) => j.id === detail))
  const gone = !opened
  useEffect(() => {
    // It left this week, and shouldn't open again when that one is shown.
    if (gone) setDetail(undefined)
  }, [gone])
  // A post that moves to another day or is canceled takes the focus with it.
  const page = useRef<HTMLElement>(null)
  const changed = useRef(false)
  useEffect(() => {
    if (busy || !changed.current) return
    changed.current = false
    if (document.activeElement === document.body) toHeading(page.current!)
  }, [busy])
  const ask = (slot: Slot, to?: number) => {
    setDetail(undefined)
    setListed(undefined)
    setChange({ slot, to })
  }
  // Anything that already went somewhere is opened from the drafts instead.
  const unsent = posts.filter((p) => !all.some((j) => j.post === p.id))
  const step = (n: number) =>
    go(
      month
        ? new Date(day.getFullYear(), day.getMonth() + n, 1)
        : addDays(day, 7 * n),
    )
  const title = month
    ? day.toLocaleDateString(undefined, {
        calendar,
        month: 'long',
        year: 'numeric',
      })
    : range(first, last)
  const view = {
    shown,
    now,
    on,
    busy,
    open: (s: Slot) => {
      seen.current = s.key
      setDetail(s.key)
    },
    list: (d: Date) => {
      seen.current = ''
      setListed(d)
    },
    pick,
    drop: ask,
  }
  return (
    <section ref={page}>
      <Head title="Calendar">
        <ChannelFilter jobs={all} value={current} choose={choose} />
        {!phone && (
          <button className="primary" onClick={() => create()}>
            <Plus />
            New post
          </button>
        )}
      </Head>
      <div className="calendar">
        <div className="calendar-bar">
          <div className="steps">
            <button
              className="secondary"
              aria-label={month ? 'Previous month' : 'Previous week'}
              onClick={() => step(-1)}
            >
              <ChevronLeft />
            </button>
            <button className="secondary" onClick={() => go(new Date())}>
              Today
            </button>
            <button
              className="secondary"
              aria-label={month ? 'Next month' : 'Next week'}
              onClick={() => step(1)}
            >
              <ChevronRight />
            </button>
          </div>
          <h2 aria-live="polite">{title}</h2>
          <small title="Times are in this time zone">
            {zone.replaceAll('_', ' ')}
          </small>
          <Segments
            label="Calendar view"
            choices={{ week: 'Week', month: 'Month' }}
            value={mode}
            choose={show}
          />
        </div>
        {problem && (
          <p className="error">Some older posts are missing. {problem}</p>
        )}
        {month ? (
          <Month {...view} month={day.getMonth()} phone={phone} />
        ) : phone ? (
          <Agenda {...view} />
        ) : (
          <Week key={from} {...view} />
        )}
        {complete && !slots.length && (
          <p className="nothing">
            {to <= now
              ? 'Nothing was posted here.'
              : 'Nothing planned yet. Pick a day to add a post.'}
          </p>
        )}
      </div>
      {opened && (
        <Dialog name="Post details" close={() => setDetail(undefined)}>
          {(close) => (
            <Details
              slot={opened}
              accounts={accounts}
              busy={busy}
              close={close}
              open={() => {
                // The day it was opened from would cover the next question.
                setListed(undefined)
                open(opened.post)
              }}
              move={() => ask(opened, opened.due)}
              cancel={() => ask(opened)}
            />
          )}
        </Dialog>
      )}
      {listed && !opened && (
        <Dialog name="Posts on this day" close={() => setListed(undefined)}>
          {(close) => (
            <>
              <h2>{longDay(listed)}</h2>
              <div className="day-list">
                {on(listed).map((s) => (
                  <Chip
                    key={s.key}
                    slot={s}
                    open={view.open}
                    last={s.key === seen.current}
                  />
                ))}
                {!on(listed).length && <p>Nothing on this day.</p>}
              </div>
              <div className="bar">
                <button type="button" className="secondary" onClick={close}>
                  Close
                </button>
                {endOf(listed) > now && (
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() => {
                      setListed(undefined)
                      pick(nextFree(listed, now))
                    }}
                  >
                    <Plus />
                    Add a post
                  </button>
                )}
              </div>
            </>
          )}
        </Dialog>
      )}
      {picking !== undefined && (
        <Dialog name="Plan a post" close={() => pick(undefined)}>
          {(close) => (
            <Fill
              at={picking}
              posts={unsent}
              working={working}
              busy={busy}
              close={close}
              create={create}
              open={open}
            />
          )}
        </Dialog>
      )}
      {change && (
        <Dialog
          name={change.to ? 'Change time' : 'Cancel schedule'}
          close={() => setChange(undefined)}
        >
          {(close) => (
            <Change
              {...change}
              busy={busy}
              close={close}
              act={(fn) => {
                changed.current = true
                act(fn)
              }}
            />
          )}
        </Dialog>
      )}
    </section>
  )
}
