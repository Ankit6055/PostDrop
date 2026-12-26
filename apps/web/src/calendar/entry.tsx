import { PlatformIcon } from '../shared/brand'
import {
  CircleAlert,
  CircleCheck,
  Clock,
  LoaderCircle,
  type LucideIcon,
} from 'lucide-react'
import type { DragEvent } from 'react'
import { count, status } from '../publishing/delivery'
import { when } from '../shared/page'
import type { Slot } from '../shared/dates'
import { time, clock } from './time'

const icons: Record<string, LucideIcon> = {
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
      {half && half === parts[0] && <em>{half.value}</em>}
      <time>{digits.join('').trim()}</time>
      {half && half !== parts[0] && <em>{half.value}</em>}
    </>
  )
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
