import { Plus } from '../shared/icons'
import { useState } from 'react'
import { dayKey, nextFree, sameDay, type Slot } from '../shared/dates'
import { stateOf, today, Chip } from './entry'
import { endOf, longDay, left, sameTime } from './time'
import type { View } from './week'

const cell =
  'flex min-w-0 flex-col border-t border-line not-nth-[7n+1]:border-l '
// Told apart by shape too.
const dots: Record<string, string> = {
  published: 'rounded-full bg-success',
  failed: 'rotate-45 rounded-[1px] bg-danger',
  attention: 'rotate-45 rounded-[1px] bg-danger',
}
const shortWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
const narrowWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'narrow' })

export function Month({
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
    <div className="month card grid auto-rows-[minmax(116px,1fr)] grid-cols-7 grid-rows-[auto] min-h-(--room) max-md:min-h-0 max-md:auto-rows-[54px]">
      {shown.slice(0, 7).map((d) => (
        <small key={d.getDay()} className="px-2.5 py-2 text-xs max-md:px-0 max-md:text-center">
          {(phone ? narrowWeekday : shortWeekday).format(d)}
        </small>
      ))}
      {shown.map((d) => {
        const slots = on(d)
        const past = endOf(d) <= now
        // Two and a count take the same room as three.
        const visible = slots.length > 3 ? slots.slice(0, 2) : slots
        const className =
          cell +
          (over === dayKey(d) ? 'bg-tint' : past ? 'bg-main' : '')
        const outside =
          d.getMonth() === month ? '' : ' font-[420] text-muted'
        if (phone)
          return (
            <button
              key={dayKey(d)}
              type="button"
              className={
                className + ' items-center justify-start gap-1.25 pt-2'
              }
              aria-label={
                longDay(d) +
                (slots.length
                  ? `, ${slots.length} ${slots.length === 1 ? 'post' : 'posts'}`
                  : '')
              }
              onClick={() => list(d)}
            >
              <b
                className={
                  'tabular-nums ' + (sameDay(now, d) ? 'text-accent' : outside)
                }
              >
                {d.getDate()}
              </b>
              <span className="flex gap-0.75">
                {slots.slice(0, 3).map((s) => (
                  <i
                    key={s.key}
                    className={
                      'size-1.5 ' +
                      (dots[stateOf(s)] ?? 'rounded-full bg-accent')
                    }
                  />
                ))}
              </span>
            </button>
          )
        return (
          <div
            key={dayKey(d)}
            className={className + ' @container gap-0.75 px-1 pt-0.75 pb-1.25'}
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
            <div className="flex min-h-6.5 items-center pl-1.5">
              <b
                className={today + outside}
                aria-current={sameDay(now, d) ? 'date' : undefined}>
                {d.getDate()}
              </b>
              {!past && (
                <button
                  type="button"
                  className="menu tap ml-auto size-6.5 rounded-[7px]"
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
              <button
                type="button"
                className="min-h-5.5 justify-start rounded-md px-1.75 text-xs text-muted hover:bg-soft hover:text-ink"
                onClick={() => list(d)}>
                {slots.length - visible.length} more
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
