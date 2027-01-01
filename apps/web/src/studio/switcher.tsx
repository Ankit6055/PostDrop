import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from '@ui-sdk/react/popover'
import { Accounts, AllAccounts, Check, ChevronsUpDown } from '../shared/icons'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Account } from '../accounts/accounts'
import { platformName, platforms } from '../compose/draft'
import { PlatformIcon } from '../shared/brand'
import { Email } from '../shared/email'
import { toHeading, useLeaving, useTouch } from '../shared/page'
import { Bone } from '../shared/skeleton'
import { sidebarCaption } from './sidebar'
import { has, keyOf, parseScope, tidy, toggle, type Scope } from './scope'

const key = 'postdrop-accounts'
const stores = ['sessionStorage', 'localStorage'] as const
// This tab's own choice comes first, so that two tabs can show different
// accounts. A new tab starts with the last choice made anywhere.
function recall(user: string) {
  for (const store of stores)
    try {
      const scope = parseScope(window[store].getItem(key), user)
      if (scope) return scope
    } catch {
      // It starts with all accounts when storage is blocked.
    }
}
function store(user: string, scope?: Scope) {
  for (const store of stores)
    try {
      if (scope) window[store].setItem(key, JSON.stringify({ user, scope }))
      else window[store].removeItem(key)
    } catch {
      // The choice still works on this page.
    }
}

// The accounts the studio shows, and whether there are several to choose from.
export function useScope(user: string, accounts?: Account[]) {
  const [kept, keep] = useState(() => recall(user))
  // Until the accounts are known, it goes by the last choice.
  const scope = useMemo(
    () => (accounts ? tidy(kept ?? [], accounts) : (kept ?? [])),
    [accounts, kept],
  )
  const several = accounts ? accounts.length > 1 : !!kept
  // An account that's gone also leaves the choice. Otherwise, connecting it
  // again would suddenly hide all the others.
  const stale =
    !!accounts && (several ? kept?.join() !== scope.join() : !!kept)
  useEffect(() => {
    if (!stale) return
    const next = several ? scope : undefined
    keep(next)
    store(user, next)
  }, [stale, several, scope, user])
  function choose(next: Scope) {
    keep(next)
    store(user, next)
  }
  return { scope, several, choose }
}

const everyone = (
  <span className="grid size-5 flex-none place-items-center text-muted">
    <AllAccounts />
  </span>
)
// The name of what's shown, with its icon, for the button.
function describe(scope: Scope, accounts: Account[]) {
  const shown = accounts.filter((a) => has(scope, a))
  if (!scope.length) return { icons: everyone, name: 'All accounts', more: 0 }
  const used = platforms.filter((p) => shown.some((a) => a.provider === p))
  return {
    icons: (
      <span className="flex flex-none -space-x-1.5">
        {used.map((p) => (
          <PlatformIcon key={p} name={p} />
        ))}
      </span>
    ),
    ...(scope.length === 1 && scope[0] === used[0]
      ? { name: platformName[used[0]], more: 0 }
      : { name: shown[0].label.trim(), more: shown.length - 1 }),
  }
}

const row =
  'flex w-full min-w-0 items-center rounded-lg hover:bg-soft in-[:root:not([data-pointer])]:has-[button:focus-visible]:bg-soft '
const press =
  'min-h-9 min-w-0 flex-1 justify-start gap-2.5 rounded-lg py-1.5 pl-2.25 text-left text-sm leading-[1.4] font-[450] focus-visible:-outline-offset-2 aria-[current=true]:font-[550] pointer-coarse:min-h-11 '
const end = 'grid size-9 flex-none place-items-center pointer-coarse:size-11 '

export function Switcher({
  accounts,
  scope,
  choose,
  notes,
  loose,
  elsewhere,
  rail,
  tag,
}: {
  // Missing until they're known.
  accounts?: Account[]
  scope: Scope
  choose: (scope: Scope) => void
  // What needs attention, by the account's ID.
  notes: Record<string, string>
  // The same for posts whose account is no longer connected.
  loose: string
  // Whether any of that is about something that isn't shown.
  elsewhere: boolean
  // Only has room for its icon.
  rail: boolean
  // The look of a name beside an icon of the collapsed sidebar.
  tag: string
}) {
  const [open, show] = useState(false)
  const touch = useTouch()
  useLeaving(() => show(false))
  if (!accounts)
    return (
      <div className={frame} role="img" aria-label="Loading accounts">
        <Bone className="size-5 rounded-md" />
        <Bone className="h-2.5 w-24 in-[.narrow]:hidden" after={1} />
      </div>
    )
  const { icons, name, more } = describe(scope, accounts)
  const shown = accounts.filter((a) => has(scope, a))
  const used = platforms.filter((p) => accounts.some((a) => a.provider === p))
  const whole = (
    next: Scope,
    icon: ReactNode,
    label: string,
    note?: string,
  ) => {
    const current = next.join() === scope.join()
    return (
      <div className={row}>
        <button
          type="button"
          className={press + 'pr-2.25'}
          aria-current={current}
          onClick={() => choose(next)}
        >
          {icon}
          <span className="grid min-w-0">
            {label}
            {note && <small className="error font-[450]">{note}</small>}
          </span>
        </button>
        {current && (
          <span className={end}>
            <Check />
          </span>
        )}
      </div>
    )
  }
  return (
    // It stays open while choosing. A tap beside it to close it would otherwise
    // also press what's there.
    <Popover open={open} onOpenChange={show} modal={touch}>
      <PopoverTrigger
        className={'group ' + frame}
        title={
          rail || !scope.length
            ? undefined
            : shown.map((a) => a.label.trim()).join('\n')
        }
        aria-label={
          // Begins with what can be read on it, for people who say its name.
          `Accounts shown: ${name}` +
          (more
            ? ` +${more} (${shown
                .slice(1)
                .map((a) => a.label.trim())
                .join(', ')})`
            : '') +
          (elsewhere ? '. Another account needs your attention' : '')
        }
      >
        <span className="flex flex-none justify-center in-[.narrow]:w-10.5">
          {icons}
        </span>
        <span className={'flex min-w-0 flex-1 items-center gap-1 text-left ' + sidebarCaption}>
          <bdi className="truncate">{name}</bdi>
          {more > 0 && <span className="flex-none text-muted">+{more}</span>}
          <ChevronsUpDown className="ml-auto text-muted" />
        </span>
        {elsewhere && (
          <i className="elsewhere absolute -top-0.75 -right-0.75 size-2.5 rounded-full bg-alarm shadow-[0_0_0_2px_var(--paper)]" />
        )}
        {rail && !open && (
          <span className={tag}>
            <bdi>{name}</bdi>
            {more > 0 && ' +' + more}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        aria-label="Accounts shown"
        side={rail ? 'right' : 'bottom'}
        align="start"
        sideOffset={6}
        collisionPadding={12}
        className="switcher block max-h-[min(var(--available-height),560px)] w-[min(320px,calc(100vw-24px))] max-w-none origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-card border-0 bg-surface p-1.25 text-sm tracking-normal text-ink shadow-float transition-[opacity,scale] duration-120 ease-out data-ending-style:scale-97 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0"
      >
        {whole([], everyone, 'All accounts', loose)}
        {used.map((p) => {
          const mine = accounts.filter((a) => a.provider === p)
          return (
            <div
              key={p}
              role="group"
              aria-label={platformName[p]}
              className="mt-1.25 border-t border-line pt-1.25"
            >
              {used.length > 1 && (mine.length > 1 || scope.includes(p)) ? (
                whole(
                  [p],
                  <PlatformIcon name={p} />,
                  `All ${platformName[p]} accounts`,
                )
              ) : (
                <small className="block px-2.25 pt-1 pb-0.5 text-xs">
                  {platformName[p]}
                </small>
              )}
              {mine.map((a) => {
                const on = has(scope, a)
                // Something has to be shown.
                const last = on && shown.length === 1
                const label = a.label.trim()
                const twin = mine.some(
                  (x) => x.id !== a.id && x.label.trim() === label,
                )
                return (
                  <div key={a.id} className={row}>
                    <button
                      type="button"
                      className={press}
                      aria-current={scope.length === 1 && scope[0] === keyOf(a)}
                      onClick={() => choose(tidy([keyOf(a)], accounts))}
                    >
                      <PlatformIcon name={p} />
                      <span className="grid min-w-0 wrap-anywhere">
                        <bdi>{label}</bdi>
                        {twin && (
                          <small className="font-[420]">
                            {a.email ? <Email address={a.email} /> : a.external}
                          </small>
                        )}
                        {notes[a.id] && (
                          <small className="error font-[450]">
                            {notes[a.id]}
                          </small>
                        )}
                      </span>
                    </button>
                    <label className={end + 'cursor-pointer has-aria-disabled:cursor-default'}>
                      <input
                        type="checkbox"
                        className="m-0 size-3.75 accent-ink pointer-coarse:size-4.5"
                        aria-label={'Include ' + label}
                        checked={on}
                        // Not disabled, which would gray out the only tick.
                        aria-disabled={last}
                        onChange={() => {
                          if (!last) choose(toggle(scope, a, accounts))
                        }}
                      />
                    </label>
                  </div>
                )
              })}
            </div>
          )
        })}
        <div className="sticky -bottom-1.25 -mb-1.25 mt-1.25 grid gap-2 border-t border-line bg-surface px-2.25 pt-2 pb-2.25">
          <small className="text-xs">
            Choose a name to see only that account, or tick several to see them
            together.
          </small>
          {touch && <PopoverClose className="secondary">Done</PopoverClose>}
        </div>
      </PopoverContent>
    </Popover>
  )
}
// The button, and what stands in for it.
const frame =
  'switcher-button relative mb-1 flex h-10 w-full min-w-0 flex-none items-center gap-2.5 rounded-control border border-line bg-control px-2.75 text-sm font-[520] text-ink shadow-lift hover:bg-linear-to-r hover:from-soft hover:to-soft data-open:bg-linear-to-r data-open:from-soft data-open:to-soft folding:transition-[height,margin-bottom,border-radius] in-[.narrow]:m-0 in-[.narrow]:h-11 in-[.narrow]:justify-start in-[.narrow]:gap-0 in-[.narrow]:rounded-card in-[.narrow]:p-0 max-md:m-0 max-md:ml-2.5 max-md:w-auto max-md:max-w-60 max-md:flex-1 short:in-[.narrow]:h-10 '

// Says that something is about accounts that aren't shown, and shows them.
export function Elsewhere({
  show,
  className = '',
  children,
}: {
  show: () => void
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={
        'elsewhere-note fleeting flex items-start gap-2.5 rounded-card border border-line bg-surface p-2 pl-4 text-sm text-ink ' +
        className
      }
    >
      {/* As tall as the button, so that both line up with the first line. */}
      <Accounts className="h-8.5 text-muted max-md:h-9.5" />
      <span className="min-w-0 flex-1 py-1.75 leading-5 wrap-anywhere max-md:py-2.25">
        {children}
      </span>
      <button
        type="button"
        className="secondary flex-none"
        // Short, so that it fits beside the text on a phone.
        aria-label="Show all accounts"
        onClick={(e) => {
          toHeading(e.currentTarget)
          show()
        }}
      >
        Show all
      </button>
    </div>
  )
}
