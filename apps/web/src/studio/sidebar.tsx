import {
  Scheduled,
  CalendarDays,
  ChartColumn,
  Drafts,
  History,
  Accounts,
  PanelLeftClose,
  PanelLeftOpen,
  Chat,
  Compose,
  type IconComponent,
} from '../shared/icons'
import {
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react'
import { usePhone, useSlide, useTablet } from '../shared/page'

export const views = {
  chat: 'Chat',
  create: 'Create',
  calendar: 'Calendar',
  scheduled: 'Scheduled',
  drafts: 'Drafts',
  analytics: 'Analytics',
  history: 'History',
  connections: 'Accounts',
  account: 'Your account',
}
export type View = keyof typeof views
const icons: Partial<Record<View, IconComponent>> = {
  chat: Chat,
  create: Compose,
  calendar: CalendarDays,
  scheduled: Scheduled,
  drafts: Drafts,
  analytics: ChartColumn,
  history: History,
  connections: Accounts,
}
const named = (hash: string): View => {
  const key = hash.slice(1)
  return Object.hasOwn(views, key) ? (key as View) : 'create'
}
const current = () => named(location.hash)
export const go = (view: View) => {
  location.hash = view
}
// The view scrolls on its own on wide screens, and the page does on phones. The
// page would glide there, past things that belong to the view before.
export function toTop(top = 0) {
  document.querySelector('.view')?.scrollTo(0, 0)
  scrollTo({ top, behavior: 'instant' })
}
// How far down each view was left. Only the tab bar goes back there. Links and
// the browser's own buttons open a view at its top.
const places = new Map<View, number>()
let tapped: View | undefined
export function useView() {
  const [view, set] = useState(current)
  useEffect(() => {
    const change = ({ oldURL }: HashChangeEvent) => {
      places.set(named(new URL(oldURL).hash), scrollY)
      set(current())
    }
    addEventListener('hashchange', change)
    return () => removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    // Views stay mounted, so a hidden video would keep playing.
    document.querySelectorAll('video').forEach((v) => v.pause())
    toTop(tapped === view ? places.get(view) : 0)
    tapped = undefined
  }, [view])
  // Going back can hide one that is open, which would still block the page. This
  // runs before the next view opens one of its own.
  useLayoutEffect(
    () => () =>
      document.querySelectorAll('dialog').forEach((el) => el.close()),
    [view],
  )
  return view
}

// Eight tabs don't fit on a phone, so these sit together under Create and under
// Calendar.
const making: View[] = ['chat', 'create']
const planning: View[] = ['calendar', 'scheduled', 'history']
type Badge = { text: string; label: string; alert?: boolean }
type Badges = Partial<Record<View, Badge | false | 0>>
// Names appear beside the icons of a collapsed sidebar. Fixed, so the rail
// can't cut them off.
const name =
  'in-[.narrow]:pointer-events-none in-[.narrow]:fixed in-[.narrow]:left-18 in-[.narrow]:z-5 in-[.narrow]:hidden in-[.narrow]:rounded-lg in-[.narrow]:bg-control in-[.narrow]:px-2.5 in-[.narrow]:py-1.25 in-[.narrow]:text-caption in-[.narrow]:font-[510] in-[.narrow]:whitespace-nowrap in-[.narrow]:text-ink in-[.narrow]:shadow-float in-[.narrow]:data-note:after:ml-2 in-[.narrow]:data-note:after:text-muted in-[.narrow]:data-note:after:content-[attr(data-note)] in-[.narrow]:group-focus-visible:block mouse:in-[.narrow]:group-hover:block'
// Keep text on one line while the workspace takes its space. Hide it early
// when closing and wait for room before bringing it back.
export const sidebarCaption =
  'whitespace-nowrap md:overflow-hidden md:text-ellipsis folding:text-clip folding:transition-[opacity,visibility] folding:in-[.sidebar:not(.narrow)]:delay-75 folding:duration-100 in-[.narrow]:invisible in-[.narrow]:opacity-0'
// A link in the sidebar, in its rail of icons, and in the tab bar of phones.
// Five labels have to fit there, however large the text is set. What's behind the
// bar shines through, so its labels are stronger than muted text. They are solid,
// or the lines of an icon would show where they cross.
const side = {
  tab: 'relative min-h-10 min-w-0 justify-start gap-2.75 rounded-control px-2.75 text-md font-[510] text-muted hover:bg-soft hover:text-ink folding:transition-[min-height,border-radius,background-color,color] in-[.narrow]:min-h-11 in-[.narrow]:pr-0 in-[.narrow]:rounded-card aria-[current=page]:bg-transparent aria-[current=page]:text-ink max-md:m-0 max-md:min-h-13 max-md:flex-col max-md:justify-center max-md:gap-0.75 max-md:not-aria-[current=page]:text-[color-mix(in_oklab,var(--ink)_70%,var(--control))] max-md:rounded-full max-md:p-0 max-md:text-[min(0.6875rem,max(11px,3vw))] max-md:leading-none max-md:whitespace-nowrap max-md:select-none max-md:[-webkit-touch-callout:none] max-md:hover:bg-transparent max-md:sideways:min-h-10 max-md:sideways:flex-row max-md:sideways:gap-1.5 short:in-[.narrow]:min-h-10',
  pill: 'group-aria-[current=page]:shadow-[var(--lift),inset_0_0_0_1px_var(--line)] max-md:group-aria-[current=page]:bg-ink/10 max-md:group-aria-[current=page]:shadow-none',
  // Gives way under a finger, before the next view is there.
  icon: 'size-5.5 shrink-0 max-md:transition-[scale] max-md:group-active:scale-85',
  name: sidebarCaption,
  badge:
    'ml-auto flex-none whitespace-nowrap max-md:absolute max-md:top-1 max-md:left-[calc(50%+9px)] max-md:m-0 max-md:text-[0.625rem] max-md:sideways:static',
  // A count would cover its icon, so it's with the name instead.
  count: 'in-[.narrow]:hidden max-md:text-[color-mix(in_oklab,var(--ink)_70%,var(--control))] ',
  alert:
    'in-[.narrow]:absolute in-[.narrow]:top-1 in-[.narrow]:right-0.75 in-[.narrow]:min-w-4 in-[.narrow]:rounded-lg in-[.narrow]:px-1 in-[.narrow]:text-[10px] in-[.narrow]:leading-4 in-[.narrow]:shadow-[0_0_0_2px_var(--paper)] max-md:min-w-3.75 max-md:px-1 max-md:leading-[15px] ',
}
// The same links in the switcher that phones have under Calendar.
const switcher: typeof side = {
  tab: 'relative min-h-10 min-w-0 flex-[1_1_0] gap-1.25 max-[321px]:flex-auto rounded-lg text-caption font-[520] text-muted hover:text-ink aria-[current=page]:text-ink',
  pill: 'group-aria-[current=page]:shadow-lift',
  icon: 'hidden',
  name: '',
  badge: '',
  count: '',
  alert: '',
}
function Tab({
  to,
  current,
  look,
  badge,
  rail,
  onClick,
}: {
  to: View
  onClick?: () => void
  rail?: boolean
  current: boolean
  look: typeof side
  badge?: Badge | false | 0
}) {
  const Icon = icons[to]!
  return (
    <a
      href={'#' + to}
      onClick={onClick}
      className={'group ' + look.tab}
      aria-current={current ? 'page' : undefined}
      aria-label={views[to] + (badge ? ', ' + badge.label : '')}
    >
      <i
        className={
          'pill pointer-events-none absolute inset-0 -z-1 rounded-[inherit] group-aria-[current=page]:bg-control ' +
          look.pill
        }
      />
      <Icon className={look.icon} />
      <span className={look.name}>{views[to]}</span>
      {rail && (
        <span className={name} data-note={badge ? badge.label : undefined}>
          {views[to]}
        </span>
      )}
      {!!badge && (
        <i
          className={
            'badge text-xs font-[510] tabular-nums not-italic ' +
            (badge.alert
              ? 'alert min-w-4.5 rounded-[9px] bg-alarm px-1.25 text-center leading-[18px] text-white ' +
                look.alert
              : 'text-muted ' + look.count) +
            look.badge
          }
        >
          {badge.text}
        </i>
      )}
    </a>
  )
}
// Quick to answer and slow to settle, since it can go the whole width of a phone.
const glide = { duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
// The bar is drawn a little smaller while someone reads on down the page, and
// gets its size back when they turn around or open another view, as Instagram's
// does. In pixels, so a finger that only trembles changes nothing.
const shrinkAfter = 24
const growAfter = 12
function useShrunk(view: View, phone: boolean) {
  const [shrunk, set] = useState(false)
  useEffect(() => {
    set(false)
    if (!phone) return
    let last: number | undefined
    let gone = 0
    const scrolled = () => {
      // Safari goes past both ends and springs back, which isn't turning around.
      const end = document.documentElement.scrollHeight - innerHeight
      const now = Math.max(0, Math.min(scrollY, end))
      // The first one can be the view going back to where it was left.
      const moved = now - (last ?? now)
      last = now
      if (!moved) return
      gone = moved > 0 === gone > 0 ? gone + moved : moved
      if (gone > shrinkAfter) set(true)
      else if (gone < -growAfter) set(false)
    }
    addEventListener('scroll', scrolled, { passive: true })
    return () => removeEventListener('scroll', scrolled)
  }, [view, phone])
  return shrunk
}
export function Planning({ view, badges }: { view: View; badges: Badges }) {
  const phone = usePhone()
  const group = [making, planning].find((list) => list.includes(view))
  const shown = phone && !!group
  const nav = useSlide<HTMLElement>(view, shown)
  if (!shown) return null
  return (
    <nav ref={nav} className="planning isolate mx-4 mt-3 flex gap-0.5 rounded-control bg-soft p-0.5" aria-label={group === making ? 'Chat and Create' : 'Calendar and lists'}>
      {group.map((key) => (
        <Tab
          key={key}
          to={key}
          look={switcher}
          current={view === key}
          badge={badges[key]}
        />
      ))}
    </nav>
  )
}
export function Sidebar({
  view,
  badges,
  switcher,
  children,
}: {
  view: View
  badges: Badges
  // Gets whether there's only room for icons, and how a name beside one looks.
  switcher?: (rail: boolean, name: string) => ReactNode
  children: ReactNode
}) {
  const phone = usePhone()
  const tablet = useTablet()
  const nav = useSlide<HTMLElement>(
    view,
    phone ? 'bar' : 'side',
    phone ? glide : undefined,
  )
  const shrunk = useShrunk(view, phone)
  const [narrow, setNarrow] = useState(() => {
    try {
      return localStorage.getItem('postdrop-sidebar') === 'narrow'
    } catch {
      return false
    }
  })
  // Only icons, spread over the whole height.
  const rail = !phone && (narrow || tablet)
  // Only a deliberate toggle should move the workspace. A resize can
  // replace this whole layout with the phone's two bars.
  const [folding, setFolding] = useState(false)
  useLayoutEffect(() => {
    if (tablet) setFolding(false)
  }, [tablet])
  function toggle() {
    setFolding(!matchMedia('(prefers-reduced-motion: reduce)').matches)
    setNarrow(!narrow)
    try {
      localStorage.setItem('postdrop-sidebar', narrow ? 'wide' : 'narrow')
    } catch {
      // It still collapses on this page when storage is blocked.
    }
  }
  // A tab in the bar goes back to where its view was left, or up to the top of
  // the view that's open.
  const tap = (to: View) => () => {
    if (to === view) scrollTo(0, 0)
    else tapped = to
  }
  const link = (key: View) => (
    <Tab
      key={key}
      rail={rail}
      to={key}
      onClick={phone ? tap(key) : undefined}
      look={side}
      current={view === key}
      badge={badges[key]}
    />
  )
  const label = narrow ? 'Expand sidebar' : 'Collapse sidebar'
  const collapse = !phone && !tablet && (
    <button
      type="button"
      className="group menu absolute top-2 right-1 size-9 folding:transition-[top,right,width,height,background-color] in-[.narrow]:top-13 in-[.narrow]:right-0 in-[.narrow]:size-11 in-[.narrow]:flex-none in-[.narrow]:rounded-card short:in-[.narrow]:top-10 short:in-[.narrow]:h-10"
      aria-label={label}
      aria-expanded={!rail}
      title={rail ? undefined : label}
      onClick={toggle}
    >
      {narrow ? (
        <PanelLeftOpen className="size-5" />
      ) : (
        <PanelLeftClose className="size-5" />
      )}
      {rail && <span className={name}>{label}</span>}
    </button>
  )
  return (
    // The icons share one column with the logo and the photo, and stay in it when
    // the sidebar collapses. The screens come first, the rest is at the bottom.
    // On phones it's a bar at the top, and its links float over the bottom.
    <div
      className={
        'sidebar flex flex-none flex-col overflow-x-hidden overflow-y-auto px-3 pt-2 folding:transition-[width,gap,padding-bottom] ' +
        (folding ? 'folding ' : '') +
        (rail
          ? 'narrow w-17 gap-1.5 pb-3.5 short:gap-0.5 short:pb-2'
          : 'w-59 gap-1 pb-2.5 max-md:w-auto max-md:flex-row max-md:items-center max-md:overflow-visible max-md:pb-0 max-md:pl-1')
      }
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === 'width')
          setFolding(false)
      }}
    >
      {/* As high as the header beside it. */}
      <div className="side-top relative flex h-13 flex-none items-start folding:transition-[height] lg:in-[.narrow]:h-24 lg:short:in-[.narrow]:h-20 max-md:mr-auto max-md:h-auto max-md:pr-0 max-md:pl-1">
        <a className={
            // Ends before the button beside it.
            (rail ? '' : 'md:max-w-[calc(100%-40px)] ') +
            'brand md:pl-[max(0px,22px-0.56em)] md:h-13 folding:transition-[height] lg:short:in-[.narrow]:h-10 md:min-w-0 md:justify-start md:overflow-hidden [&>img]:shrink-0 max-md:min-h-9 max-md:min-w-9'
          }
          href="#create" aria-label="PostDrop">
          <img width="36" height="36" src="/favicon.svg" alt="" />
          <span
            // Gives its room to the accounts on a phone.
            className={
              sidebarCaption + ' ' + (switcher ? 'max-md:hidden' : '')
            }
          >
            PostDrop
          </span>
        </a>
        {collapse}
      </div>
      {switcher?.(rail, name)}
      {/* The view fades out behind the bar, so nothing is cut off below it. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-4 h-(--bar) bg-linear-to-t from-main to-transparent md:hidden" />
      <nav
        ref={nav}
        // Above the view, for the names that appear beside the icons.
        className={
          (shrunk
            ? 'max-md:motion-safe:translate-y-1 max-md:motion-safe:scale-86 max-md:sideways:translate-y-0 max-md:sideways:scale-100 '
            : '') +
          'max-md:origin-bottom max-md:transition-[scale,translate] max-md:duration-400 max-md:ease-[cubic-bezier(0.2,0.1,0.25,1)] relative z-5 flex flex-[1_0_auto] flex-col gap-1 pt-1 folding:transition-[gap,padding-top] in-[.narrow]:gap-1.5 in-[.narrow]:p-0 max-md:fixed max-md:inset-x-0 max-md:bottom-(--gap) max-md:z-4 max-md:mx-auto max-md:grid max-md:w-[min(100%-32px,440px)] max-[361px]:w-[calc(100%-20px)] max-md:grid-cols-5 max-md:gap-0 max-md:rounded-full max-md:bg-control/85 max-md:p-1 max-md:shadow-float max-md:backdrop-blur-xl max-md:backdrop-saturate-150 max-md:sideways:w-[min(100%-32px,560px)] [@media(prefers-reduced-transparency:reduce)]:max-md:bg-control short:in-[.narrow]:gap-0.5'
        }
        aria-label="Studio"
      >
        {phone ? (
          <>
            <Tab
              to="create"
              onClick={tap('create')}
              look={side}
              current={making.includes(view)}
              badge={badges.create || badges.chat}
            />
            <Tab
              to="calendar"
              onClick={tap('calendar')}
              look={side}
              current={planning.includes(view)}
              badge={badges.history || badges.scheduled}
            />
            {(['drafts', 'analytics', 'connections'] as const).map(link)}
          </>
        ) : (
          <>
            {/* Share the free space evenly in the rail. Keeping the total
                flex-grow constant lets the links move together. */}
            <div className="grow-0 folding:transition-[flex-grow] in-[.narrow]:grow" />
            {(
              [
                'chat',
                'create',
                'calendar',
                'scheduled',
                'drafts',
                'analytics',
                'history',
              ] as const
            ).map(link)}
            <div className="grow-2 folding:transition-[flex-grow] in-[.narrow]:grow" />
            {link('connections')}
          </>
        )}
      </nav>
      {children}
    </div>
  )
}
