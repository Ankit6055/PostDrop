import { Plus } from '../shared/icons'
import {
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
} from 'react'
import { dayKey, lanes, nextFree, sameDay, type Slot } from '../shared/dates'
import { Chip, chip, today } from './entry'
import {
  dayLength,
  tall,
  down,
  time,
  endOf,
  longDay,
  top,
  place,
  under,
  left,
  sameTime,
} from './time'

export type View = {
  shown: Date[]
  now: number
  busy: boolean
  on: (d: Date) => Slot[]
  open: (s: Slot) => void
  list: (d: Date) => void
  pick: (at: number) => void
  drop: (s: Slot, to: number) => void
}
const columns = 'grid grid-cols-[3.625rem_repeat(7,minmax(0,1fr))] '
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
const hourFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric' })
const hourLabels = Array.from({ length: 23 }, (_, i) => ({
  i,
  top: down((i + 1) * 60),
  label: hourFormat.format(new Date(2026, 0, 1, i + 1)),
}))
export function Week({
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
    <div className="week card max-h-[max(min(420px,100svh-24px),var(--room))] overflow-y-auto" ref={scroller}>
      <div className={columns + 'sticky top-0 z-2 border-b border-line bg-surface'}>
        <i />
        {shown.map((d) => (
          <div
            key={dayKey(d)}
            className={
              'flex min-h-10.5 min-w-0 flex-wrap content-center items-center gap-x-1.5 pr-1 pl-2.5 whitespace-nowrap max-lg:gap-1 max-lg:pr-0.5 max-lg:pl-1.5 ' +
              (endOf(d) <= now ? 'text-muted' : '')
            }
          >
            <small>{weekdayFormat.format(d)}</small>
            <b
              className={today}
              aria-current={sameDay(now, d) ? 'date' : undefined}>
              {d.getDate()}
            </b>
            {endOf(d) > now && (
              <button
                type="button"
                // Narrow days leave it no more than its icon.
                className="menu tap ml-auto h-6.5 w-6.5 max-w-6.5 flex-[1_1_16px] rounded-[7px]"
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
      {/* Three rem an hour, so that larger text gets more room. */}
      <div className={columns + 'relative h-[72rem]'}>
        <div className="hours relative" aria-hidden>
          {hourLabels.map(({ i, top: y, label }) => (
            <small
              key={i}
              className="absolute right-2 -translate-y-1/2 text-2xs leading-none whitespace-nowrap"
              style={{ top: y }}>
              {label}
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
                // A line for every hour.
                'day relative border-l border-line bg-[repeating-linear-gradient(#0000_0_calc(3rem-1px),color-mix(in_srgb,var(--line)_60%,transparent)_calc(3rem-1px)_3rem)] ' +
                (endOf(d) <= now ? 'bg-main' : '')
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
                  className="pointer-events-none absolute inset-x-0 z-1 h-0.5 bg-action before:absolute before:-top-0.75 before:-left-1 before:size-2 before:rounded-full before:bg-action"
                  style={{ top: down(top(now)) }}
                  aria-hidden
                />
              )}
              {aiming && (
                <span
                  className={
                    'aim pointer-events-none absolute inset-x-0.5 flex items-center gap-1 overflow-hidden rounded-[7px] border border-dashed px-1.5 text-xs whitespace-nowrap ' +
                    (dragged
                      ? 'z-1 h-[2.5rem] border-accent bg-tint text-ink'
                      : 'h-[1.5rem] border-muted text-muted')
                  }
                  style={{ top: down(dragged ? place(aim) : top(aim)) }}
                  aria-hidden
                >
                  <Plus className="size-3" />
                  {time(aim)}
                </span>
              )}
              {lanes(on(d), tall, (s) => place(s.due)).map(
                ({ slot, lane, of, hidden }) => (
                  <div
                    key={slot.key}
                    className="event @container absolute h-[2.5rem] px-0.5 py-px"
                    style={{
                      top: down(place(slot.due)),
                      left: `${(100 * lane) / of}%`,
                      width: `${100 / of}%`,
                    }}
                  >
                    {hidden ? (
                      <button
                        type="button"
                        className={
                          chip +
                          'more grid place-content-center border-line px-0 text-center wrap-normal whitespace-normal text-muted hover:text-ink'
                        }
                        aria-label={hidden + ' more'}
                        onClick={() => list(d)}
                      >
                        {hidden} <em className="not-italic @max-[2.2rem]:hidden">more</em>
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
