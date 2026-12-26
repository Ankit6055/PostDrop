import { Plus } from 'lucide-react'
import { useState } from 'react'
import { dayKey, nextFree, sameDay, type Slot } from '../shared/dates'
import { stateOf, Chip } from './entry'
import { endOf, longDay, left, sameTime } from './time'
import type { View } from './week'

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
