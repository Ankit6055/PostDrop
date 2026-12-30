import {
  Menu,
  MenuContent,
  MenuItem,
  MenuItemIcon,
  MenuSeparator,
  MenuTrigger,
} from '@ui-sdk/react/menu'
import {
  CircleCheck,
  Ellipsis,
  ExternalLink,
  RefreshCw,
  TriangleAlert,
  Unlink,
} from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { platformName } from '../compose/draft'
import { isActive, type Job } from '../publishing/delivery'
import { addDays, sameDay } from '../shared/dates'
import { Email } from '../shared/email'
import { calendar, initial, when } from '../shared/page'
import { Photo } from '../shared/photo'
import { accountGrid, Bone, factGrid } from '../shared/skeleton'
import { stopped } from '../studio/attention'
import { ending, expired, type Account } from './accounts'

// On phones, each fact is a line with its label in front.
const fact =
  'grid min-w-0 content-start max-md:grid-cols-[minmax(108px,2fr)_4fr] max-md:gap-x-3 wrap-anywhere '

const Mark = ({ label, picture }: { label: string; picture?: string }) => (
  <span
    aria-hidden
    className="grid size-9 flex-none place-items-center overflow-hidden rounded-full bg-soft text-[min(0.875rem,18px)] font-[580]"
  >
    <Photo src={picture}>{initial(label)}</Photo>
  </span>
)

// A channel's label is its title and then its handle.
function parts(label: string) {
  const [, title, handle] = /^(.+?)\s+(\u200e?@\S+)$/.exec(label.trim()) ?? []
  return handle ? { title, handle } : { title: label.trim(), handle: '' }
}
type Named = Pick<Account, 'provider' | 'label' | 'external' | 'email'>
export function Identity({
  account: a,
  twin,
  picture,
  children,
}: {
  account: Named
  // Whether another one has the same name, so that only the ID tells them apart.
  twin: boolean
  picture?: string
  children?: ReactNode
}) {
  const { title, handle } = parts(a.label)
  const id = twin || (a.provider === 'youtube' && !handle && !a.email)
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Mark label={title} picture={picture} />
      <div className="grid min-w-0 wrap-anywhere">
        <b>
          <bdi>{title}</bdi>
        </b>
        {handle && (
          <small>
            <bdi>{handle}</bdi>
          </small>
        )}
        {a.email && <Email as="small" address={a.email} />}
        {id && <small>{a.external}</small>}
        {children}
      </div>
    </div>
  )
}

function moment(at: number) {
  const now = new Date()
  const time = new Date(at).toLocaleTimeString(undefined, { timeStyle: 'short' })
  for (const [name, days] of [
    ['Yesterday', -1],
    ['Today', 0],
    ['Tomorrow', 1],
  ] as const)
    if (sameDay(at, addDays(now, days))) return `${name}, ${time}`
  return new Date(at).toLocaleString(undefined, {
    calendar,
    day: 'numeric',
    month: 'short',
    // The year only matters when it's far away, and the time only when it isn't.
    ...(Math.abs(at - now.getTime()) < 180 * 86400000
      ? { hour: 'numeric', minute: '2-digit' }
      : { year: 'numeric' }),
  })
}
const Moment = ({ at }: { at: number }) => (
  <time dateTime={new Date(at).toISOString()} title={when(at)}>
    {moment(at)}
  </time>
)

const allowed = (a: Account) =>
  new Intl.ListFormat('en').format(
    [
      'Posting',
      a.insights !== false && 'statistics',
      a.extras?.includes('manage') && 'managing videos',
      a.extras?.includes('revenue') && 'revenue',
    ].filter((x) => typeof x === 'string'),
  )
const posts = (n: number) => (n === 1 ? '1 scheduled post' : n + ' scheduled posts')

// What stops working, and for which posts, unless it's reconnected.
function warning(a: Account, scheduled: Job[]) {
  if (expired(a))
    return scheduled.length
      ? `PostDrop can’t post here anymore. ${posts(scheduled.length)} won’t publish unless you reconnect first.`
      : 'PostDrop can’t post here anymore. Reconnect to keep posting.'
  if (!ending(a)) return ''
  const late = scheduled.filter((j) => j.due >= a.expires).length
  return (
    `Access ends ${when(a.expires)}. ` +
    (late
      ? `${posts(late)} after that won’t publish unless you reconnect.`
      : 'Reconnect to keep posting.')
  )
}

const item =
  'min-h-8.5 cursor-pointer gap-2.5 rounded-lg px-2.25 py-1.5 leading-[1.4] font-[450] data-highlighted:bg-soft pointer-coarse:min-h-11 '
const profile = (a: Account) =>
  a.provider === 'instagram'
    ? 'https://www.instagram.com/' + encodeURIComponent(a.label.trim().slice(1))
    : 'https://www.youtube.com/channel/' + encodeURIComponent(a.external)

function Options({
  account: a,
  demo,
  busy,
  renew,
  leave,
}: {
  account: Account
  demo: boolean
  busy: boolean
  renew: () => void
  leave: () => void
}) {
  // Runs once the menu is gone, with the focus on its button, which is where a
  // dialog gives it back.
  const next = useRef<() => void>(undefined)
  const button = useRef<HTMLButtonElement>(null)
  return (
    <Menu
      onOpenChangeComplete={(open) => {
        if (open || !next.current) return
        button.current?.focus()
        next.current()
        next.current = undefined
      }}
    >
      <MenuTrigger
        ref={button}
        className="menu border-0 bg-transparent p-0 data-open:bg-soft data-open:text-ink"
        disabled={busy}
        aria-label={'Options for ' + a.label.trim()}
      >
        <Ellipsis />
      </MenuTrigger>
      <MenuContent
        align="end"
        sideOffset={6}
        collisionPadding={12}
        className="min-w-48 origin-(--transform-origin) rounded-card border-0 bg-surface p-1.25 text-sm text-ink shadow-float transition-[opacity,scale] duration-120 ease-out data-ending-style:scale-97 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0"
      >
        {/* Sample accounts have no page, and their names may be someone's. */}
        {!demo && (
          <MenuItem
            className={item}
            render={
              <a href={profile(a)} target="_blank" rel="noreferrer" />
            }
          >
            <MenuItemIcon>
              <ExternalLink />
            </MenuItemIcon>
            Open on {platformName[a.provider]}
          </MenuItem>
        )}
        <MenuItem className={item} onSelect={() => void (next.current = renew)}>
          <MenuItemIcon>
            <RefreshCw />
          </MenuItemIcon>
          Reconnect
        </MenuItem>
        <MenuSeparator className="-mx-1.25 my-1.25 h-px bg-line" />
        <MenuItem
          className={item + 'text-danger'}
          destructive
          onSelect={() => void (next.current = leave)}
        >
          <MenuItemIcon>
            <Unlink />
          </MenuItemIcon>
          Disconnect
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

export function AccountRow({
  account: a,
  twin,
  picture,
  jobs,
  complete,
  demo,
  busy,
  renew,
  leave,
}: {
  account: Account
  twin: boolean
  picture?: string
  // Missing until they're known.
  jobs?: Job[]
  // Whether those are all the posts there ever were.
  complete: boolean
  demo: boolean
  busy: boolean
  renew: () => void
  leave: () => void
}) {
  const mine = (jobs ?? []).filter(
    (j) => j.provider === a.provider && j.external === a.external,
  )
  const scheduled = mine
    .filter((j) => j.status === 'scheduled')
    .toSorted((x, y) => x.due - y.due)
  const moving = mine.some((j) => isActive(j) && j.status !== 'scheduled')
  const last = mine
    .filter((j) => j.status === 'published')
    .toSorted((x, y) => y.updated - x.updated)[0]
  const review = mine.filter(stopped).length
  const over = expired(a)
  const trouble = warning(a, scheduled)
  const waiting = (
    <span className="flex h-[1lh] items-center" role="img" aria-label="Loading">
      <Bone className="h-2.5 w-24" />
    </span>
  )
  const facts: { name: string; value: ReactNode; note?: ReactNode }[] = [
    {
      name: 'Access',
      value: (
        <span
          className={
            'flex items-center gap-1.5 ' +
            (trouble ? 'text-danger' : '')
          }
        >
          {trouble ? (
            <TriangleAlert className="size-3.5" />
          ) : (
            <CircleCheck className="size-3.5 text-success" />
          )}
          {over ? 'Reconnect needed' : trouble ? 'Ends soon' : 'Connected'}
        </span>
      ),
      note:
        !over &&
        (a.insights === false ? (
          <>
            Posting only.{' '}
            <button
              type="button"
              className="link inline text-left"
              disabled={busy}
              aria-label={'Add statistics for ' + a.label.trim()}
              onClick={renew}
            >
              Add statistics
            </button>
          </>
        ) : (
          allowed(a)
        )),
    },
    {
      name: 'Next post',
      value: !jobs ? (
        waiting
      ) : moving ? (
        'Publishing now'
      ) : scheduled[0] ? (
        <Moment at={scheduled[0].due} />
      ) : (
        <span className="font-[450] text-muted">Nothing scheduled</span>
      ),
      note: scheduled.length > 0 && (
        <a className="tap font-[450] hover:underline" href="#scheduled">
          {scheduled.length} scheduled
        </a>
      ),
    },
    {
      name: 'Last published',
      value: !jobs ? (
        waiting
      ) : last ? (
        <Moment at={last.updated} />
      ) : (
        <span className="font-[450] text-muted">
          {complete ? 'Nothing yet' : 'Not recently'}
        </span>
      ),
      note: review > 0 && (
        <a className="tap font-[450] text-danger hover:text-danger hover:underline" href="#history">
          {review} to review
        </a>
      ),
    },
  ]
  return (
    <div>
      <div className={accountGrid}>
        <Identity account={a} twin={twin} picture={picture}>
          {!over && a.provider === 'youtube' && a.email == null && (
            <small>Reconnect to see which email it uses.</small>
          )}
        </Identity>
        <dl className={factGrid}>
          {facts.map(({ name, value, note }) => (
            <div key={name} className={fact}>
              <dt className="text-xs leading-[1.6] text-muted max-md:row-span-2 max-md:text-caption">
                {name}
              </dt>
              <dd className="text-sm font-[520] tabular-nums">{value}</dd>
              {note && (
                <dd className="text-caption text-muted max-md:col-start-2">
                  {note}
                </dd>
              )}
            </div>
          ))}
        </dl>
        <div className="self-center max-lg:[grid-area:1/2]">
          <Options {...{ account: a, demo, busy, renew, leave }} />
        </div>
      </div>
      {trouble && (
        <div className="mx-4 mb-4 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-control bg-soft py-2 pr-2 pl-3">
          <p className="min-w-0 flex-[1_1_240px] text-caption text-ink">
            {trouble}
          </p>
          <button
            type="button"
            className="primary"
            disabled={busy}
            aria-label={'Reconnect ' + a.label.trim()}
            onClick={renew}
          >
            Reconnect
          </button>
        </div>
      )}
    </div>
  )
}
