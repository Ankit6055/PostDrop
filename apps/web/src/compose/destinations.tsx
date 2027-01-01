import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from '@ui-sdk/react/popover'
import { Compose, ChevronDown, TriangleAlert } from '../shared/icons'
import { useRef, useState, type RefObject } from 'react'
import { expired, type Account, type Platform } from '../accounts/accounts'
import { Name } from '../shared/choice'
import { Email } from '../shared/email'
import { parts, useLeaving, useTouch } from '../shared/page'
import { platformName, type Channel } from './draft'

const warning = (
  <TriangleAlert
    className="size-3.5 text-danger"
    role="img"
    aria-label="Reconnect needed"
  />
)

// Beside the name in a card's heading, or below it where the card is too narrow.
// In ems, so that large text gets the room it needs.
const place =
  'min-w-0 @max-[26em]:order-2 @max-[26em]:basis-full @max-[26em]:justify-start '

// An only account needs no choosing.
export const OnlyAccount = ({ account: a }: { account: Account }) => (
  <span className={place + 'flex items-center gap-1.5'}>
    {expired(a) && warning}
    <small title={a.label.trim()}>
      <bdi>{a.label.trim()}</bdi>
    </small>
  </span>
)

// The title alone, unless another channel has the same one.
function shortName(a: Account, mine: Account[]) {
  const { title } = parts(a.label)
  return mine.some((x) => x.id !== a.id && parts(x.label).title === title)
    ? a.label.trim()
    : title
}
export function Several({ of, mine }: { of: Account[]; mine: Account[] }) {
  return (
    <>
      <bdi className="truncate">{shortName(of[0], mine)}</bdi>
      {of.length > 1 && (
        <span className="flex-none text-muted">+{of.length - 1}</span>
      )}
    </>
  )
}

// Which accounts of a platform a post goes to.
export function Destinations({
  p,
  mine,
  picked,
  trigger,
  toggle,
  toggleAll,
  customize,
  toText,
}: {
  p: Platform
  mine: Account[]
  picked: Channel[]
  trigger: RefObject<HTMLButtonElement | null>
  toggle: (id: string, on: boolean) => void
  toggleAll: (on: boolean) => void
  // Gives an account text of its own.
  customize: (id: string) => void
  // Moves the focus to that text.
  toText: (id: string) => void
}) {
  const [open, show] = useState(false)
  const touch = useTouch()
  useLeaving(() => show(false))
  // Followed once the list is gone, since closing it moves the focus too.
  const next = useRef<string>(undefined)
  const channel = (a: Account) => picked.find((c) => c.id === a.id)
  // In the order of the list, so that the first name doesn't depend on which
  // was ticked last.
  const chosen = mine.filter(channel)
  const stuck = chosen.some(expired)
  const all = chosen.length === mine.length
  const names = chosen.map((a) => a.label.trim())
  return (
    // On touch screens, a tap beside it would otherwise also press what's there.
    <Popover
      open={open}
      onOpenChange={show}
      modal={touch}
      onOpenChangeComplete={(open) => {
        if (open || !next.current) return
        toText(next.current)
        next.current = undefined
      }}
    >
      <PopoverTrigger
        ref={trigger}
        className={
          place +
          'group -my-1 flex h-8 justify-start gap-1.5 rounded-control border border-line bg-control px-2.5 py-0 text-sm font-[480] text-ink shadow-lift hover:bg-linear-to-r hover:from-soft hover:to-soft data-open:bg-linear-to-r data-open:from-soft data-open:to-soft max-md:h-9.5 @max-[26em]:my-0'
        }
        title={names.join('\n') || undefined}
        aria-label={
          // Begins with what can be read on it, for people who say its name.
          (chosen.length
            ? shortName(chosen[0], mine) +
              (chosen.length > 1 ? ` +${chosen.length - 1}` : '')
            : 'Choose accounts') +
          `, ${platformName[p]} accounts` +
          (names.length > 1 ? `: ${names.join(', ')}` : '') +
          (stuck ? '. Reconnect needed' : '')
        }
      >
        {stuck && warning}
        {chosen.length ? (
          <Several of={chosen} mine={mine} />
        ) : (
          <span className="truncate text-muted">Choose accounts</span>
        )}
        <ChevronDown className="ml-auto text-muted transition-transform group-data-open:rotate-180" />
      </PopoverTrigger>
      <PopoverContent
        aria-label={platformName[p] + ' accounts'}
        align="start"
        sideOffset={6}
        collisionPadding={12}
        className="picks block max-h-[min(var(--available-height),480px)] w-[min(380px,calc(100vw-24px))] max-w-none origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-card border-0 bg-surface p-1.25 text-sm font-[450] text-ink shadow-float [&_small]:whitespace-normal transition-[opacity,scale] duration-120 ease-out data-ending-style:scale-97 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0"
      >
        <div className="flex min-h-8.5 items-center justify-between gap-2 pl-2.25">
          <small className="text-xs">Post to</small>
          {mine.length > 2 && (
            <button
              type="button"
              className="quiet"
              onClick={() => toggleAll(!all)}
            >
              {all ? 'Clear all' : 'Select all'}
            </button>
          )}
        </div>
        {mine.map((a) => {
          const c = channel(a)
          const label = a.label.trim()
          const twin = mine.some(
            (x) => x.id !== a.id && x.label.trim() === label,
          )
          return (
            <div
              key={a.id}
              className="flex items-center rounded-lg hover:bg-soft"
            >
              <label className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-1.5 pl-2.25 leading-[1.4] pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  className="m-0 size-3.75 flex-none accent-ink pointer-coarse:size-4.5"
                  aria-label={label}
                  checked={!!c}
                  onChange={(e) => toggle(a.id, e.target.checked)}
                />
                <span className="grid min-w-0 wrap-anywhere">
                  <span>
                    <Name>{label}</Name>
                  </span>
                  {twin && (
                    <small className="font-[420]">
                      {a.email ? <Email address={a.email} /> : a.external}
                    </small>
                  )}
                  {c?.custom && <small>Has its own text</small>}
                  {expired(a) && (
                    <small className="error">Reconnect needed</small>
                  )}
                </span>
              </label>
              {/* With one account, the text is its own already. */}
              {c && !c.custom && chosen.length > 1 && (
                <button
                  type="button"
                  className="quiet ml-1 flex-none"
                  aria-label={'Customize ' + label}
                  onClick={() => {
                    next.current = a.id
                    customize(a.id)
                    show(false)
                  }}
                >
                  <Compose />
                  Customize
                </button>
              )}
            </div>
          )
        })}
        {(touch || chosen.length > 1) && (
          <div className="sticky -bottom-1.25 mt-1.25 -mb-1.25 grid gap-2 border-t border-line bg-surface px-2.25 pt-2 pb-2.25">
            {chosen.length > 1 && (
              <small className="text-xs">
                Accounts share the same text. Customize one to write something
                different for it.
              </small>
            )}
            {touch && <PopoverClose className="secondary">Done</PopoverClose>}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
