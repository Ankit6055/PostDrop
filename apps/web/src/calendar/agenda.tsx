import { Plus } from 'lucide-react'
import { calendar } from '../shared/page'
import { dayKey, nextFree, sameDay } from '../shared/dates'
import { Chip } from './entry'
import { endOf, longDay } from './time'
import type { View } from './week'

// A week on a phone, day by day.
export function Agenda({ shown, now, busy, on, open, pick }: View) {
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
