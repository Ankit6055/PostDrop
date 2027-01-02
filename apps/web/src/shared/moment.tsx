import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
} from '@ui-sdk/react/calendar'
import { Listbox, ListboxItem } from '@ui-sdk/react/listbox'
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover'
import { CalendarDays, ChevronLeft, ChevronRight } from './icons'
import { useId, useState, type ReactNode } from 'react'
import { local, zone } from '../publishing/delivery'
import { firstDay, nextFree } from './dates'
import { useTouch } from './page'

const halfHours = Array.from(
  { length: 48 },
  (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
)
const clock = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })
const turn =
  'size-8 rounded-lg border-0 bg-transparent p-0 text-muted not-disabled:hover:bg-soft disabled:opacity-35'

// A date and time to type, or to choose from a calendar that opens below it.
export function MomentField({
  label,
  value,
  set,
  late,
}: {
  label: ReactNode
  // As in 2026-12-31T18:00, or nothing yet.
  value: string
  set: (value: string) => void
  late: boolean
}) {
  const [open, show] = useState(false)
  const touch = useTouch()
  const id = useId()
  const now = Date.now()
  const today = local(now).slice(0, 10)
  const [day = '', hour = ''] = value ? value.split('T') : []
  const on = day || today
  const ahead = (d: string, t: string) => new Date(d + 'T' + t).getTime() > now
  return (
    <div className="mt-3.5">
      <div className="relative">
        <label className="m-0!">
          {label} · {zone}
          <input
            type="datetime-local"
            className="pr-11 [&::-webkit-calendar-picker-indicator]:hidden"
            value={value}
            aria-describedby={late ? id : undefined}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        {/* On touch screens, a tap beside it would otherwise also press what's there. */}
        <Popover open={open} onOpenChange={show} modal={touch}>
          <PopoverTrigger
            aria-label="Choose date and time"
            className="absolute right-1 bottom-1 size-7 min-w-0 rounded-lg border-0 bg-transparent p-0 text-muted hover:bg-soft data-open:bg-soft data-open:text-ink max-md:size-8.5"
          >
            <CalendarDays />
          </PopoverTrigger>
          <PopoverContent
            aria-label="Choose date and time"
            align="end"
            sideOffset={10}
            collisionPadding={12}
            // Always on top. The order is for accessibility checkers, which can’t tell.
            className="z-1 flex max-w-none origin-(--transform-origin) flex-row gap-0 overflow-hidden rounded-card border-0 bg-surface p-0 text-sm text-ink shadow-float transition-[opacity,scale] duration-120 ease-out data-ending-style:scale-97 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0"
          >
            <Calendar
              className="block w-auto overflow-y-auto overscroll-contain border-0 bg-transparent p-2.5"
              value={day || null}
              onValueChange={(next) => {
                if (typeof next !== 'string') return
                set(
                  hour && ahead(next, hour)
                    ? next + 'T' + hour
                    : local(nextFree(new Date(next + 'T00:00'), now)),
                )
              }}
              min={today}
              locale={navigator.language}
              weekStartsOn={firstDay() % 7}
              weekdayFormat="narrow"
              fixedWeeks
            >
              <div className="mb-1 flex items-center justify-between">
                <CalendarPrevious className={turn}>
                  <ChevronLeft />
                </CalendarPrevious>
                <CalendarHeading className="m-0! text-sm! font-[550]" />
                <CalendarNext className={turn}>
                  <ChevronRight />
                </CalendarNext>
              </div>
              <CalendarGrid>
                <CalendarWeekdays>
                  {(index) => (
                    <CalendarWeekday
                      index={index}
                      className="h-7 w-[min(34px,calc((100vw-148px)/7))] max-[321px]:w-[calc((100vw-128px)/7)] text-xs text-muted"
                    />
                  )}
                </CalendarWeekdays>
                <CalendarWeeks>
                  {(cell) => (
                    <CalendarDay
                      value={cell.date}
                      className="h-8.5 w-[min(34px,calc((100vw-148px)/7))] max-[321px]:w-[calc((100vw-128px)/7)] rounded-lg text-caption hover:bg-soft focus-visible:-outline-offset-2 data-disabled:opacity-40 data-today:no-underline data-today:shadow-[inset_0_0_0_1px_var(--line)] data-selected:bg-ink! data-selected:font-[600] data-selected:text-surface!"
                    />
                  )}
                </CalendarWeeks>
              </CalendarGrid>
            </Calendar>
            <div className="relative w-25 border-l max-[321px]:w-20 border-line">
              <Listbox
                aria-label="Time"
                activation="manual"
                value={halfHours.includes(hour) ? hour : null}
                onValueChange={(next) => {
                  if (typeof next !== 'string') return
                  set(on + 'T' + next)
                  show(false)
                }}
                className="absolute inset-0 block max-h-none w-auto min-w-0 scroll-py-30 overflow-y-auto overscroll-contain rounded-none border-0 bg-transparent p-1.25"
              >
                {halfHours.map((t) => (
                  <ListboxItem
                    key={t}
                    value={t}
                    disabled={!ahead(on, t)}
                    className="min-h-8.5 cursor-pointer justify-center rounded-lg px-1.5 text-caption whitespace-nowrap tabular-nums hover:bg-soft focus-visible:-outline-offset-2 data-disabled:cursor-default data-disabled:opacity-40 data-selected:bg-ink! data-selected:font-[600] data-selected:text-surface!"
                    onClick={() => show(false)}
                  >
                    {clock.format(new Date(on + 'T' + t))}
                  </ListboxItem>
                ))}
              </Listbox>
            </div>
          </PopoverContent>
        </Popover>
      </div>
      {late && <small id={id}>Choose a future time.</small>}
    </div>
  )
}
