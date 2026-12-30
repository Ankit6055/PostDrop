import { ChevronLeft, ChevronRight, Plus } from '../shared/icons'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Account } from '../accounts/accounts'
import { ChannelFilter, channelKey } from '../studio/dashboard'
import { useOlder, zone, type Job } from '../publishing/delivery'
import { showsDraft, showsJob, type Scope } from '../studio/scope'
import type { Post } from '../compose/draft'
import {
  calendar,
  Head,
  page,
  Segments,
  toHeading,
  usePhone,
  useSaved,
} from '../shared/page'
import {
  addDays,
  dayKey,
  days,
  gather,
  nextFree,
  startOfWeek,
  type Slot,
} from '../shared/dates'
import { Agenda } from './agenda'
import { Dialog } from '../shared/dialog'
import { Change, dayList, Details, Fill } from './dialogs'
import { Chip } from './entry'
import { Month } from './month'
import { endOf, longDay } from './time'
import { Week } from './week'

const rangeFormat = new Intl.DateTimeFormat(undefined, {
  calendar,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})
const monthTitleFormat = new Intl.DateTimeFormat(undefined, {
  calendar,
  month: 'long',
  year: 'numeric',
})
const range = (from: Date, to: Date) => rangeFormat.formatRange(from, to)

function useNow() {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const tick = () => {
      if (!document.hidden) set(Date.now())
    }
    const timer = setInterval(tick, 30000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

export function Calendar({
  jobs,
  loaded,
  posts,
  accounts,
  scope,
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
  scope: Scope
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
  const { first, last, from, to, shown } = useMemo(() => {
    const start = month
      ? startOfWeek(new Date(day.getFullYear(), day.getMonth(), 1))
      : startOfWeek(day)
    // Only as many weeks as the month touches.
    const end = month
      ? addDays(
          startOfWeek(new Date(day.getFullYear(), day.getMonth() + 1, 0)),
          6,
        )
      : addDays(start, 6)
    return {
      first: start,
      last: end,
      from: start.getTime(),
      to: addDays(end, 1).getTime(),
      shown: days(start, end),
    }
  }, [day, month])
  const older = useOlder(jobs, `from=${from}&to=${to}`)
  const { problem } = older
  const complete = loaded && older.complete
  const all = useMemo(
    () => older.jobs.filter((j) => j.status !== 'canceled'),
    [older.jobs],
  )
  const mine = useMemo(
    () => all.filter((j) => showsJob(scope, j, accounts)),
    [all, scope, accounts],
  )
  const current = mine.some((j) => channelKey(j) === filter) ? filter : ''
  const here = (j: Job) => j.due >= from && j.due < to
  const slots = useMemo(
    () =>
      gather(
        mine.filter(
          (j) =>
            j.due >= from &&
            j.due < to &&
            (!current || channelKey(j) === current),
        ),
        new Map(posts.map((p) => [p.id, p.draft.title.trim()])),
      ),
    [mine, from, to, current, posts],
  )
  const byDay = useMemo(() => {
    const map = new Map<string, Slot[]>()
    for (const s of slots) {
      const k = dayKey(new Date(s.due))
      let list = map.get(k)
      if (!list) map.set(k, (list = []))
      list.push(s)
    }
    return map
  }, [slots])
  const emptySlots = useMemo<Slot[]>(() => [], [])
  const on = useCallback(
    (d: Date) => byDay.get(dayKey(d)) ?? emptySlots,
    [byDay, emptySlots],
  )

  // One of its posts, since its time can change while it's open.
  const [detail, setDetail] = useState<string>()
  // The post that was opened from a day, to return to in its list.
  const seen = useRef('')
  const [listed, setListed] = useState<Date>()
  // Nothing can be added to a day that's over, so its list offers today.
  const over = listed && endOf(listed) <= now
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
  const root = useRef<HTMLElement>(null)
  const changed = useRef(false)
  useEffect(() => {
    if (busy || !changed.current) return
    changed.current = false
    if (document.activeElement === document.body) toHeading(root.current!)
  }, [busy])
  const ask = (slot: Slot, to?: number) => {
    setDetail(undefined)
    setListed(undefined)
    setChange({ slot, to })
  }
  // Anything that already went somewhere, to any account, is opened from the
  // drafts instead.
  const unsent = useMemo(() => {
    const used = new Set(all.map((j) => j.post))
    return posts.filter((p) => showsDraft(scope, p.draft) && !used.has(p.id))
  }, [all, posts, scope])
  const step = (n: number) =>
    go(
      month
        ? new Date(day.getFullYear(), day.getMonth() + n, 1)
        : addDays(day, 7 * n),
    )
  const title = month ? monthTitleFormat.format(day) : range(first, last)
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
    <section ref={root} className={page + 'md:pb-6!'}>
      <Head title="Calendar">
        <ChannelFilter
          jobs={mine}
          some={scope.length > 0}
          value={current}
          choose={choose}
        />
        {!phone && (
          <button className="primary" onClick={() => create()}>
            <Plus />
            New post
          </button>
        )}
      </Head>
      <div className="calendar relative grid grid-cols-1 gap-3.5 [--room:calc(100svh-170px)]">
        {/* --room is what the window leaves for the grid below the bars. */}
        <div className="calendar-bar flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex gap-1">
            <button
              className="secondary w-8.5 px-0 max-md:min-w-10.5"
              aria-label={month ? 'Previous month' : 'Previous week'}
              onClick={() => step(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              className="secondary max-md:min-w-10.5"
              onClick={() => go(new Date())}
            >
              Today
            </button>
            <button
              className="secondary w-8.5 px-0 max-md:min-w-10.5"
              aria-label={month ? 'Next month' : 'Next week'}
              onClick={() => step(1)}
            >
              <ChevronRight />
            </button>
          </div>
          <h2
            className="max-md:-order-1 max-md:flex-[1_1_120px]"
            aria-live="polite"
          >
            {title}
          </h2>
          <small
            className="min-w-0 max-md:flex-[1_1_100%] max-md:sideways:flex-initial"
            title="Times are in this time zone">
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
          // Sits over an empty grid without covering what can be clicked.
          <p className="nothing pointer-events-none absolute bottom-4.5 left-1/2 z-2 w-max max-w-[calc(100%-32px)] -translate-x-1/2 rounded-control bg-control px-3.5 py-2 text-center text-ink shadow-float max-md:static max-md:w-auto max-md:max-w-none max-md:translate-none max-md:bg-transparent max-md:px-0 max-md:py-1 max-md:text-muted max-md:shadow-none">
            {all.some(here) && !mine.some(here)
              ? 'Only your other accounts have posts here.'
              : to <= now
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
              done={posts.find((p) => p.id === opened.post)?.done}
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
              <div className={dayList}>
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
              {over && <small>This day is over, so a new post goes on today.</small>}
              <div className="bar">
                <button type="button" className="secondary" onClick={close}>
                  Close
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    setListed(undefined)
                    pick(nextFree(over ? new Date(now) : listed, now))
                  }}
                >
                  <Plus />
                  {over ? 'Post today' : 'Add a post'}
                </button>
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
              // If they were shown, they would be part of it.
              others={
                all.filter(
                  (j) =>
                    j.post === change.slot.post &&
                    Math.abs(j.due - change.slot.due) < 60000 &&
                    j.status === 'scheduled' &&
                    !change.slot.jobs.some((x) => x.id === j.id),
                ).length
              }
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
