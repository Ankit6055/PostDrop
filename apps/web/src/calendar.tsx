import { PlatformIcon } from './brand'
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  FileVideo,
  LoaderCircle,
  Plus,
  type LucideIcon,
} from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'
import type { Account } from './accounts'
import { api } from './api'
import { ChannelFilter, channelKey, Stuck } from './dashboard'
import { count, local, status, zone, type Job } from './delivery'
import type { Post } from './draft'
import {
  calendar,
  Head,
  Segments,
  toHeading,
  usePhone,
  useSaved,
  when,
} from './page'
import {
  addDays,
  dayKey,
  days,
  gather,
  lanes,
  nextFree,
  sameDay,
  startOfWeek,
  type Slot,
} from './dates'
import './calendar.css'

// How far down the week something is, in minutes. An entry is as tall as 50.
const dayLength = 24 * 60
const tall = 50
const down = (minutes: number) => `${(100 * minutes) / dayLength}%`
const time = (t: number) =>
  new Date(t).toLocaleTimeString(undefined, { timeStyle: 'short' })
const icons: Record<string, LucideIcon> = {
  published: CircleCheck,
  failed: CircleAlert,
  attention: CircleAlert,
  scheduled: Clock,
}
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
const endOf = (d: Date) => addDays(d, 1).getTime()
const longDay = (d: Date) =>
  d.toLocaleDateString(undefined, {
    calendar,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

// Opens itself, and is gone once closed. Closing it, even as another one takes
// its place, gives the focus back to what opened it.
function Dialog({
  name,
  close,
  children,
}: {
  name: string
  close: () => void
  children: (close: () => void) => ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.querySelector<HTMLElement>('[data-last]')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog ref={dialog} className="review" aria-label={name} onClose={close}>
      {children(() => dialog.current?.close())}
    </dialog>
  )
}

// The state that most needs to be seen.
function stateOf({ jobs }: Slot) {
  for (const s of ['failed', 'attention', 'uploading', 'processing', 'scheduled'])
    if (jobs.some((j) => j.status === s)) return s
  return 'published'
}
// The time in the reader's own way, with AM or PM apart so it can wrap.
const clock = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })
function Hour({ at }: { at: number }) {
  const parts = clock.formatToParts(at)
  const half = parts.find((p) => p.type === 'dayPeriod')
  const digits = parts.filter((p) => p !== half).map((p) => p.value)
  return (
    <>
      {/* Some languages put it first. */}
      {half && half === parts[0] && <em>{half.value}</em>}
      <time>{digits.join('').trim()}</time>
      {half && half !== parts[0] && <em>{half.value}</em>}
    </>
  )
}
function Chip({
  slot,
  open,
  drag,
  busy,
  last,
}: {
  slot: Slot
  open: (s: Slot) => void
  // Called with the post as it's picked up, and with nothing once let go.
  drag?: (s?: Slot, e?: DragEvent) => void
  busy?: boolean
  // Whether it was open just before, and gets the focus back.
  last?: boolean
}) {
  const state = stateOf(slot)
  const Icon = icons[state] ?? LoaderCircle
  const waiting = slot.jobs.some((j) => j.status === 'scheduled')
  const providers = [...new Set(slot.jobs.map((j) => j.provider))]
  return (
    <button
      type="button"
      className={'chip ' + state}
      data-last={last || undefined}
      draggable={!!drag && waiting && !busy}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', slot.name)
        e.dataTransfer.effectAllowed = 'move'
        drag?.(slot, e)
      }}
      onDragEnd={() => drag?.()}
      onClick={(e) => {
        e.stopPropagation()
        open(slot)
      }}
      title={`${time(slot.due)} · ${slot.name} · ${status({ status: state })}`}
      aria-label={`${slot.name}, ${when(slot.due)}, ${status({ status: state })}, ${count(slot.jobs.length)}`}
    >
      <span>
        <Icon />
        <Hour at={slot.due} />
        {providers.map((p) => (
          <PlatformIcon key={p} name={p} />
        ))}
        {slot.jobs.length > 1 && <small>{slot.jobs.length}</small>}
      </span>
      <b dir="auto">{slot.name}</b>
    </button>
  )
}

type View = {
  shown: Date[]
  now: number
  busy: boolean
  on: (d: Date) => Slot[]
  open: (s: Slot) => void
  list: (d: Date) => void
  pick: (at: number) => void
  drop: (s: Slot, to: number) => void
}
function Week({
  shown,
  now,
  busy,
  on,
  open,
  list,
  pick,
  drop,
}: View) {
  const scroller = useRef<HTMLDivElement>(null)
  const [dragged, hold] = useState<Slot>()
  // Where a click or a drop would land.
  const [aim, setAim] = useState<number>()
  // How many minutes below its time a post was picked up.
  const grip = useRef(0)
  // Whether a click began in free space, rather than on a post.
  const pressed = useRef(false)
  function drag(s?: Slot, e?: DragEvent) {
    if (s && e)
      grip.current = under(e, e.currentTarget.closest('.day')!) - top(s.due)
    else setAim(undefined)
    hold(s)
  }
  useLayoutEffect(() => {
    const el = scroller.current!
    // Opens on this moment, or on the first post of another week.
    const minutes = shown.some((d) => sameDay(now, d))
      ? top(now)
      : Math.min(9 * 60, ...shown.flatMap(on).map((s) => top(s.due)))
    el.scrollTop =
      (minutes / dayLength) * el.lastElementChild!.clientHeight -
      el.clientHeight / 3
    // Only once. Later on, the reader decides where it is.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Built from its parts, so days on which the clocks change stay right.
  const at = (d: Date, minutes: number) =>
    new Date(
      d.getFullYear(),
      d.getMonth(),
      d.getDate(),
      0,
      Math.max(0, minutes),
    ).getTime()
  const free = (t: number) => t > now
  // The free half hour under the pointer, if there is one.
  function gap(e: MouseEvent, d: Date) {
    const half = Math.floor(under(e, e.currentTarget) / 30) * 30
    const t = at(d, Math.min(half, dayLength - 30))
    if (e.target === e.currentTarget && free(t) && !busy) return t
  }
  // Where a post would go, if it's still ahead. One that only moves sideways
  // keeps its exact time.
  function landing(e: DragEvent, d: Date) {
    if (!dragged) return
    const start = under(e, e.currentTarget) - grip.current
    const quarter = Math.round(start / 15) * 15
    const t =
      Math.abs(start - top(dragged.due)) < 7.5
        ? sameTime(dragged.due, d)
        : at(d, Math.min(quarter, dayLength - 15))
    if (free(t)) return t
  }
  return (
    <div className="card week" ref={scroller}>
      <div className="week-head">
        <i />
        {shown.map((d) => (
          <div
            key={dayKey(d)}
            className={sameDay(now, d) ? 'today' : endOf(d) <= now ? 'past' : ''}
          >
            <small>{d.toLocaleDateString(undefined, { weekday: 'short' })}</small>
            <b aria-current={sameDay(now, d) ? 'date' : undefined}>
              {d.getDate()}
            </b>
            {endOf(d) > now && (
              <button
                type="button"
                className="menu"
                aria-label={'Add a post on ' + longDay(d)}
                disabled={busy}
                onClick={() => pick(nextFree(d, now))}
              >
                <Plus />
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="week-body">
        <div className="hours" aria-hidden>
          {Array.from({ length: 23 }, (_, i) => (
            <small key={i} style={{ top: down((i + 1) * 60) }}>
              {new Date(2026, 0, 1, i + 1).toLocaleTimeString(undefined, {
                hour: 'numeric',
              })}
            </small>
          ))}
        </div>
        {shown.map((d) => {
          const aiming = aim !== undefined && sameDay(aim, d)
          return (
            // Every day has a button for this too.
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
            <div
              key={dayKey(d)}
              className={
                'day' +
                (sameDay(now, d) ? ' today' : '') +
                (endOf(d) <= now ? ' past' : '')
              }
              onMouseMove={(e) => setAim(gap(e, d))}
              onMouseLeave={() => setAim(undefined)}
              onMouseDown={(e) => {
                pressed.current = e.target === e.currentTarget
              }}
              onClick={(e) => {
                const t = gap(e, d)
                if (t && pressed.current) pick(t)
              }}
              onDragOver={(e) => {
                const t = landing(e, d)
                if (t) e.preventDefault()
                setAim(t)
              }}
              onDragLeave={(e) => left(e) && setAim(undefined)}
              onDrop={(e) => {
                e.preventDefault()
                const t = landing(e, d)
                drag()
                if (dragged && t && t !== dragged.due) drop(dragged, t)
              }}
            >
              {sameDay(now, d) && (
                <i
                  className="now-line"
                  style={{ top: down(top(now)) }}
                  aria-hidden
                />
              )}
              {aiming && (
                <span
                  className={dragged ? 'aim dropping' : 'aim'}
                  style={{ top: down(dragged ? place(aim) : top(aim)) }}
                  aria-hidden
                >
                  <Plus />
                  {time(aim)}
                </span>
              )}
              {lanes(on(d), tall, (s) => place(s.due)).map(
                ({ slot, lane, of, hidden }) => (
                  <div
                    key={slot.key}
                    className="event"
                    style={{
                      top: down(place(slot.due)),
                      left: `${(100 * lane) / of}%`,
                      width: `${100 / of}%`,
                    }}
                  >
                    {hidden ? (
                      <button
                        type="button"
                        className="chip more"
                        aria-label={hidden + ' more'}
                        onClick={() => list(d)}
                      >
                        {hidden} <em>more</em>
                      </button>
                    ) : (
                      <Chip slot={slot} open={open} drag={drag} busy={busy} />
                    )}
                  </div>
                ),
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
function top(t: number) {
  const d = new Date(t)
  return d.getHours() * 60 + d.getMinutes()
}
// The last posts of a day still show in full.
const place = (t: number) => Math.min(top(t), dayLength - tall)
function under(e: MouseEvent, day: Element) {
  const box = day.getBoundingClientRect()
  return ((e.clientY - box.top) / box.height) * dayLength
}
// Whether a drag left this day, and not just for something inside it.
const left = (e: DragEvent) =>
  !(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)
function sameTime(time: number, d: Date) {
  const t = new Date(time)
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate(),
    t.getHours(),
    t.getMinutes(),
  ).getTime()
}

function Month({
  shown,
  now,
  busy,
  on,
  open,
  list,
  pick,
  drop,
  month,
  phone,
}: View & { month: number; phone: boolean }) {
  const [dragged, hold] = useState<Slot>()
  const [over, setOver] = useState('')
  function drag(s?: Slot) {
    hold(s)
    setOver('')
  }
  return (
    <div className="card month">
      {shown.slice(0, 7).map((d) => (
        <small key={d.getDay()} className="weekday">
          {d.toLocaleDateString(undefined, {
            weekday: phone ? 'narrow' : 'short',
          })}
        </small>
      ))}
      {shown.map((d) => {
        const slots = on(d)
        const past = endOf(d) <= now
        // Two and a count take the same room as three.
        const visible = slots.length > 3 ? slots.slice(0, 2) : slots
        const className =
          'cell' +
          (d.getMonth() === month ? '' : ' outside') +
          (past ? ' past' : '') +
          (sameDay(now, d) ? ' today' : '') +
          (over === dayKey(d) ? ' over' : '')
        if (phone)
          return (
            <button
              key={dayKey(d)}
              type="button"
              className={className}
              aria-label={
                longDay(d) +
                (slots.length
                  ? `, ${slots.length} ${slots.length === 1 ? 'post' : 'posts'}`
                  : '')
              }
              onClick={() => list(d)}
            >
              <b>{d.getDate()}</b>
              <span className="dots">
                {slots.slice(0, 3).map((s) => (
                  <i key={s.key} className={stateOf(s)} />
                ))}
              </span>
            </button>
          )
        return (
          <div
            key={dayKey(d)}
            className={className}
            onDragOver={(e) => {
              if (!dragged || sameTime(dragged.due, d) <= now)
                return setOver('')
              e.preventDefault()
              setOver(dayKey(d))
            }}
            onDragLeave={(e) => left(e) && setOver('')}
            onDrop={(e) => {
              e.preventDefault()
              drag()
              if (dragged && !sameDay(dragged.due, d))
                drop(dragged, sameTime(dragged.due, d))
            }}
          >
            <div>
              <b aria-current={sameDay(now, d) ? 'date' : undefined}>
                {d.getDate()}
              </b>
              {!past && (
                <button
                  type="button"
                  className="menu"
                  aria-label={'Add a post on ' + longDay(d)}
                  disabled={busy}
                  onClick={() => pick(nextFree(d, now))}
                >
                  <Plus />
                </button>
              )}
            </div>
            {visible.map((s) => (
              <Chip key={s.key} slot={s} open={open} drag={drag} busy={busy} />
            ))}
            {visible.length < slots.length && (
              <button type="button" className="more" onClick={() => list(d)}>
                {slots.length - visible.length} more
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

// A week on a phone, day by day.
function Agenda({ shown, now, busy, on, open, pick }: View) {
  // Past days without posts would only push today down.
  const useful = shown.filter((d) => endOf(d) > now || on(d).length)
  if (!useful.length) return null
  return (
    <div className="card list agenda">
      {useful.map((d) => (
        <div key={dayKey(d)} className={endOf(d) <= now ? 'past' : ''}>
          <div>
            <b aria-current={sameDay(now, d) ? 'date' : undefined}>
              {d.toLocaleDateString(undefined, {
                calendar,
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}
            </b>
            {endOf(d) > now && (
              <button
                type="button"
                className="menu"
                aria-label={'Add a post on ' + longDay(d)}
                disabled={busy}
                onClick={() => pick(nextFree(d, now))}
              >
                <Plus />
              </button>
            )}
          </div>
          {on(d).map((s) => (
            <Chip key={s.key} slot={s} open={open} />
          ))}
        </div>
      ))}
    </div>
  )
}

function Details({
  slot,
  accounts,
  busy,
  close,
  open,
  move,
  cancel,
}: {
  slot: Slot
  accounts?: Account[]
  busy: boolean
  close: () => void
  open: () => void
  move: () => void
  cancel: () => void
}) {
  const { jobs } = slot
  const waiting = jobs.some((j) => j.status === 'scheduled')
  const failed = jobs.some((j) => ['failed', 'attention'].includes(j.status))
  return (
    <>
      <h2 dir="auto">{slot.name}</h2>
      <p>{when(slot.due)}</p>
      <div className="review-list">
        {jobs.map((j) => (
          <div key={j.id} className="outcome">
            <PlatformIcon name={j.provider} />
            <div>
              <bdi>{j.label.trim() || 'Disconnected account'}</bdi>
              {j.reason && <small>{j.reason}</small>}
              <Stuck job={j} accounts={accounts} />
              {j.outdated && j.status === 'scheduled' && (
                <small>
                  The draft changed since. This post keeps the text, cover and
                  video you confirmed.
                </small>
              )}
              {j.link && (
                <a
                  className="link"
                  href={j.link}
                  target="_blank"
                  rel="noreferrer"
                >
                  View post
                </a>
              )}
            </div>
            <strong className={'status ' + j.status}>{status(j)}</strong>
          </div>
        ))}
      </div>
      {jobs[0].gone ? <p>The draft was deleted.</p> : null}
      {waiting && (
        <div className="changes">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={move}
          >
            Change time
          </button>
          <button
            type="button"
            className="quiet"
            disabled={busy}
            onClick={cancel}
          >
            Cancel schedule
          </button>
        </div>
      )}
      <div className="bar">
        <button type="button" className="secondary" onClick={close}>
          Close
        </button>
        {!jobs[0].gone && (
          <button
            type="button"
            className={failed ? 'primary' : 'secondary'}
            disabled={busy}
            // Closed first, so what the studio says next isn't behind it.
            onClick={() => {
              close()
              open()
            }}
          >
            {failed ? 'Review and retry' : waiting ? 'Edit post' : 'Open draft'}
          </button>
        )}
      </div>
    </>
  )
}

function TimeField({
  label,
  value,
  set,
}: {
  label: string
  value: string
  set: (value: string) => void
}) {
  return (
    <label>
      {label} · {zone}
      <input
        type="datetime-local"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {!isAhead(value) && <small>Choose a future time.</small>}
    </label>
  )
}
const isAhead = (value: string) => new Date(value).getTime() > Date.now()

// What to put in a free slot.
function Fill({
  at,
  posts,
  working,
  busy,
  close,
  create,
  open,
}: {
  at: number
  posts: Post[]
  working?: string
  busy: boolean
  close: () => void
  create: (slot: number) => void
  open: (post: string, slot: number) => void
}) {
  const [value, set] = useState(() => local(at))
  const due = new Date(value).getTime()
  const blocked = busy || !isAhead(value)
  return (
    <>
      <h2>Plan a post</h2>
      <TimeField label="Goes out" value={value} set={set} />
      {posts.length > 0 && (
        <>
          <h3>Use a draft</h3>
          <div className="day-list">
            {posts.map((p) => (
              <button
                key={p.id}
                type="button"
                className="secondary"
                title={p.draft.title.trim() || p.name}
                disabled={blocked}
                onClick={() => {
                  close()
                  open(p.id, due)
                }}
              >
                <FileVideo />
                <span dir="auto">{p.draft.title.trim() || p.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="bar">
        <button type="button" className="secondary" onClick={close}>
          Go back
        </button>
        <button
          type="button"
          className="primary"
          disabled={blocked}
          onClick={() => {
            close()
            create(due)
          }}
        >
          {working ? (
            <span dir="auto">Continue {working}</span>
          ) : (
            <>
              <Plus />
              New post
            </>
          )}
        </button>
      </div>
    </>
  )
}

// Moves a post to another time, or cancels it when there's none.
function Change({
  slot,
  to,
  busy,
  close,
  act,
}: {
  slot: Slot
  to?: number
  busy: boolean
  close: () => void
  act: (fn: () => Promise<string>) => void
}) {
  const [value, set] = useState(() => (to ? local(to) : ''))
  const due = new Date(value).getTime()
  const waiting = slot.jobs.filter((j) => j.status === 'scheduled')
  function confirm() {
    close()
    act(async () => {
      const problems: string[] = []
      // One account's failure must not hold back the others.
      for (const j of waiting)
        await api(
          '/jobs/' + j.id,
          to
            ? { action: 'move', version: j.version, due }
            : { action: 'cancel', version: j.version },
          'PATCH',
        ).catch((e) => problems.push(j.label.trim() + ': ' + e.message))
      const done = waiting.length - problems.length
      if (!done) throw Error(problems.join(' '))
      const what = to ? `Moved to ${when(due)}` : 'Schedule canceled'
      return problems.length
        ? `${what} for ${done} of ${count(waiting.length)}. ${problems.join(' ')}`
        : what + '.'
    })
  }
  return (
    <>
      <h2>{to ? 'Change time?' : 'Cancel this schedule?'}</h2>
      <p>
        <b dir="auto">{slot.name}</b>
      </p>
      <p>
        {to ? 'Was ' : 'Planned for '}
        {when(slot.due)}, on {count(waiting.length)}.{' '}
        {to
          ? 'The text, cover and video stay as you confirmed them.'
          : 'The draft stays, so you can schedule it again.'}
      </p>
      {to && (
        <TimeField label="Publishing starts" value={value} set={set} />
      )}
      <div className="bar">
        <button type="button" className="secondary" onClick={close}>
          Go back
        </button>
        <button
          type="button"
          className="primary"
          disabled={
            busy ||
            !waiting.length ||
            (!!to && (!isAhead(value) || due === slot.due))
          }
          onClick={confirm}
        >
          Confirm
        </button>
      </div>
    </>
  )
}
