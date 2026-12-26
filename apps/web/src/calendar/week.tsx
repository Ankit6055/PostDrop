import { Plus } from 'lucide-react'
import {
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
} from 'react'
import { dayKey, lanes, nextFree, sameDay, type Slot } from '../shared/dates'
import { Chip } from './entry'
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
