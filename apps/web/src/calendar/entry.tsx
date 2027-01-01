import { PlatformIcon } from '../shared/brand'
import {
  CircleAlert,
  CircleCheck,
  Clock,
  LoaderCircle,
  type IconComponent,
} from '../shared/icons'
import type { DragEvent } from 'react'
import { count, status } from '../publishing/delivery'
import { brief } from '../shared/brief'
import { when } from '../shared/page'
import type { Slot } from '../shared/dates'
import { time, clock } from './time'

const icons: Record<string, IconComponent> = {
  published: CircleCheck,
  failed: CircleAlert,
  attention: CircleAlert,
  scheduled: Clock,
}

// The state that most needs to be seen.
export function stateOf({ jobs }: Slot) {
  for (const s of ['failed', 'attention', 'uploading', 'processing', 'scheduled'])
    if (jobs.some((j) => j.status === s)) return s
  return 'published'
}

function Hour({ at }: { at: number }) {
  const parts = clock.formatToParts(at)
  const half = parts.find((p) => p.type === 'dayPeriod')
  const digits = parts.filter((p) => p !== half).map((p) => p.value)
  return (
    <>
      {/* Some languages put it first. */}
      {half && half === parts[0] && <em className="not-italic">{half.value}</em>}
      <time className="@max-[4.5rem]:-order-1 @max-[4.5rem]:w-full">{digits.join('').trim()}</time>
      {half && half !== parts[0] && <em className="not-italic">{half.value}</em>}
    </>
  )
}
// The number of a day. Today's stands out.
export const today = 'tabular-nums aria-[current=date]:text-accent'
// A post at a time. In the week it sits beside others: first there's only room
// for the time and its state, then AM or PM moves to a line of its own, the one
// that the name had, and at last the time stands above its state. In the month
// the title gets a line of its own.
export const chip =
  'chip w-full min-w-0 grid-cols-1 gap-px overflow-hidden rounded-[7px] border bg-control py-0.75 text-xs leading-[1.35] hover:enabled:bg-[linear-gradient(var(--soft),var(--soft))] in-[.event]:h-full '
const place =
  'grid justify-stretch px-1.5 text-left @max-[3rem]:px-0.5 in-[.day-list]:px-2.5 in-[.day-list]:py-2 in-[.month]:flex in-[.month]:gap-1.25 @max-[7rem]:in-[.month]:grid max-md:in-[.agenda]:min-h-12 max-md:in-[.agenda]:w-[calc(100%-8px)] max-md:in-[.agenda]:px-2.5 max-md:in-[.agenda]:py-1.75 max-md:in-[.agenda]:text-caption max-md:in-[.day-list]:min-h-12 max-md:in-[.day-list]:py-1.75 max-md:in-[.day-list]:text-caption [&[draggable=true]]:cursor-grab '
const tones: Record<string, string> = {
  published: 'text-success',
  failed: 'text-danger',
  attention: 'text-danger',
}
export function Chip({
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
      className={
        chip +
        place +
        state +
        (tones[state] === 'text-danger'
          ? ' border-[color-mix(in_srgb,var(--danger)_40%,transparent)]'
          : ' border-line')
      }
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
      <span className="flex min-w-0 items-center gap-1 whitespace-nowrap text-muted in-[.month]:flex-none @max-[5.25rem]:flex-wrap @max-[5.25rem]:gap-x-1 @max-[5.25rem]:gap-y-0 @max-[4.5rem]:text-2xs @max-[3rem]:gap-x-0.5 @max-[3rem]:text-[0.625rem]">
        <Icon
          className={
            'size-3 @max-[3rem]:size-2.5 ' +
            (tones[state] ?? 'text-accent') +
            (Icon === LoaderCircle ? ' motion-safe:animate-turn' : '')
          }
        />
        <Hour at={slot.due} />
        {providers.map((p) => (
          <PlatformIcon
            key={p}
            name={p}
            className="size-3 in-[.month]:hidden @max-[8.25rem]:hidden"
          />
        ))}
        {slot.jobs.length > 1 && (
          <small className="text-2xs in-[.month]:hidden @max-[8.25rem]:hidden">
            {slot.jobs.length}
          </small>
        )}
      </span>
      <b
        className="truncate in-[.agenda]:tabular-nums in-[.day-list]:block in-[.month]:min-w-0 in-[.month]:tabular-nums @max-[5.25rem]:in-[.event_.chip:has(em)]:hidden @max-[4.5rem]:hidden"
        dir="auto"
      >
        {brief(slot.name)}</b>
    </button>
  )
}
