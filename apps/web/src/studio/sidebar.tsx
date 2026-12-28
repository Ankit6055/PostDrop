import {
  CalendarClock,
  CalendarDays,
  ChartColumn,
  FileVideo,
  History,
  Link2,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { usePhone, useStill, useTablet } from '../shared/page'

const views = {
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
const icons: Partial<Record<View, LucideIcon>> = {
  create: PenLine,
  calendar: CalendarDays,
  scheduled: CalendarClock,
  drafts: FileVideo,
  analytics: ChartColumn,
  history: History,
  connections: Link2,
}
const current = (): View => {
  const key = location.hash.slice(1)
  return Object.hasOwn(views, key) ? (key as View) : 'create'
}
export const go = (view: View) => {
  location.hash = view
}
// The view scrolls on its own on wide screens, and the page does on phones.
export function toTop() {
  document.querySelector('.view')?.scrollTo(0, 0)
  scrollTo(0, 0)
}
export function useView() {
  const [view, set] = useState(current)
  useEffect(() => {
    const change = () => set(current())
    addEventListener('hashchange', change)
    return () => removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    document.title = views[view] + ' • PostDrop'
    // Views stay mounted, so a hidden video would keep playing.
    document.querySelectorAll('video').forEach((v) => v.pause())
    toTop()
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

// Seven tabs don't fit on a phone, so these sit together under Calendar.
const planning: View[] = ['calendar', 'scheduled', 'history']
type Badge = { text: string; label: string; alert?: boolean }
type Badges = Partial<Record<View, Badge | false | 0>>
// Names appear beside the icons of a collapsed sidebar. Fixed, so the rail
// can't cut them off.
const name =
  'in-[.narrow]:pointer-events-none in-[.narrow]:fixed in-[.narrow]:left-18 in-[.narrow]:z-5 in-[.narrow]:hidden in-[.narrow]:rounded-lg in-[.narrow]:bg-control in-[.narrow]:px-2.5 in-[.narrow]:py-1.25 in-[.narrow]:text-caption in-[.narrow]:font-[510] in-[.narrow]:whitespace-nowrap in-[.narrow]:text-ink in-[.narrow]:shadow-float in-[.narrow]:data-note:after:ml-2 in-[.narrow]:data-note:after:text-muted in-[.narrow]:data-note:after:content-[attr(data-note)] in-[.narrow]:group-focus-visible:block mouse:in-[.narrow]:group-hover:block'
// A link in the sidebar, in its rail of icons, and in the tab bar of phones.
// Five labels have to fit there, however large the text is set.
const side = {
  tab: 'relative min-h-10 justify-start gap-3 rounded-control px-3 text-md font-[510] text-muted last:mt-auto hover:bg-soft hover:text-ink in-[.narrow]:size-11 in-[.narrow]:flex-none in-[.narrow]:justify-center in-[.narrow]:rounded-card in-[.narrow]:p-0 in-[.narrow]:first:mt-auto aria-[current=page]:bg-transparent aria-[current=page]:text-ink max-md:m-0 max-md:min-h-12.5 max-md:flex-col max-md:justify-center max-md:gap-0.75 max-md:p-0 max-md:text-[min(0.6875rem,max(11px,3vw))] max-md:whitespace-nowrap max-md:hover:bg-transparent short:in-[.narrow]:h-10',
  pill: 'group-aria-[current=page]:shadow-[var(--lift),inset_0_0_0_1px_var(--line)] max-md:hidden',
  icon: 'size-5',
  name,
  badge:
    'ml-auto max-md:absolute max-md:top-0.5 max-md:left-[calc(50%+9px)] max-md:m-0 max-md:text-[0.625rem]',
  // A count would cover its icon, so it's with the name instead.
  count: 'in-[.narrow]:hidden ',
  alert:
    'in-[.narrow]:absolute in-[.narrow]:top-1 in-[.narrow]:right-0.75 in-[.narrow]:min-w-4 in-[.narrow]:rounded-lg in-[.narrow]:px-1 in-[.narrow]:text-[10px] in-[.narrow]:leading-4 in-[.narrow]:shadow-[0_0_0_2px_var(--paper)] max-md:min-w-3.75 max-md:px-1 max-md:leading-[15px] ',
}
// The same links in the switcher that phones have under Calendar.
const switcher: typeof side = {
  tab: 'relative min-h-10 min-w-0 flex-[1_1_0] gap-1.25 rounded-lg text-caption font-[520] text-muted hover:text-ink aria-[current=page]:text-ink',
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
}: {
  to: View
  current: boolean
  look: typeof side
  badge?: Badge | false | 0
}) {
  const Icon = icons[to]!
  return (
    <a
      href={'#' + to}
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
      <span
        className={look.name}
        data-note={badge ? badge.label : undefined}
      >
        {views[to]}
      </span>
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
// The highlight slides from the last tab to the new one. Each tab has its own,
// so it's always in the right place, and only the way there is animated. Tabs
// that were not shown before, as after a resize, start with theirs in place.
function useSlide(view: View, shown: boolean) {
  const nav = useRef<HTMLElement>(null)
  // Null when no tab is current, and undefined before the tabs are there.
  const last = useRef<HTMLElement | null>(undefined)
  const slide = useRef<Animation>(undefined)
  const still = useStill()
  useLayoutEffect(() => {
    const from = last.current
    const to = shown
      ? nav.current!.querySelector<HTMLElement>('[aria-current] .pill')
      : undefined
    last.current = to
    // Measured on its way, so a quick second click carries on from there.
    const start = from?.getBoundingClientRect()
    slide.current?.cancel()
    if (still || !to || from === undefined || from === to) return
    const timing = { duration: 200, easing: 'ease' }
    if (!start) {
      slide.current = to.animate({ opacity: [0, 1] }, timing)
      return
    }
    const end = to.getBoundingClientRect()
    const x = start.left - end.left
    const y = start.top - end.top
    slide.current = to.animate(
      { transform: [`translate(${x}px, ${y}px)`, 'none'] },
      timing,
    )
  }, [view, shown, still])
  return nav
}
export function Planning({ view, badges }: { view: View; badges: Badges }) {
  const shown = usePhone() && planning.includes(view)
  const nav = useSlide(view, shown)
  if (!shown) return null
  return (
    <nav ref={nav} className="planning isolate mx-4 mt-3 flex gap-0.5 rounded-control bg-soft p-0.5" aria-label="Calendar and lists">
      {planning.map((key) => (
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
  children,
}: {
  view: View
  badges: Badges
  children: ReactNode
}) {
  const phone = usePhone()
  const tablet = useTablet()
  // The bar on phones has no highlight.
  const nav = useSlide(view, !phone)
  const [narrow, setNarrow] = useState(() => {
    try {
      return localStorage.getItem('postdrop-sidebar') === 'narrow'
    } catch {
      return false
    }
  })
  // Only icons, spread over the whole height.
  const rail = !phone && (narrow || tablet)
  function toggle() {
    setNarrow(!narrow)
    try {
      localStorage.setItem('postdrop-sidebar', narrow ? 'wide' : 'narrow')
    } catch {
      // It still collapses on this page when storage is blocked.
    }
  }
  const link = (key: View) => (
    <Tab
      key={key}
      to={key}
      look={side}
      current={view === key}
      badge={badges[key]}
    />
  )
  const label = narrow ? 'Expand sidebar' : 'Collapse sidebar'
  const collapse = !phone && !tablet && (
    <button
      type="button"
      className="group menu size-9 in-[.narrow]:size-11 in-[.narrow]:flex-none in-[.narrow]:rounded-card short:in-[.narrow]:h-10"
      aria-label={label}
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
    // On phones it's a bar at the top, and its links are another at the bottom.
    <div
      className={
        'sidebar flex flex-none flex-col overflow-y-auto pt-2 ' +
        (rail
          ? 'narrow w-17 items-center gap-1.5 pb-3.5 short:gap-0.5 short:pb-2'
          : 'w-59 gap-1 px-3 pb-2.5 max-md:w-auto max-md:flex-row max-md:items-center max-md:overflow-visible max-md:pb-0 max-md:pl-2')
      }
    >
      {/* As high as the header beside it. */}
      <div className="side-top flex h-13 flex-none items-center justify-between pr-1 pl-2.75 in-[.narrow]:h-auto in-[.narrow]:flex-col in-[.narrow]:p-0 max-md:mr-auto max-md:h-auto max-md:pr-0 max-md:pl-1">
        <a className="brand in-[.narrow]:h-13" href="#create" aria-label="PostDrop">
          <img width="36" height="36" src="/favicon.svg" alt="" />
          <span className="in-[.narrow]:hidden">PostDrop</span>
        </a>
        {collapse}
      </div>
      <nav
        ref={nav}
        // Above the view, for the names that appear beside the icons.
        className="relative z-5 flex flex-[1_0_auto] flex-col gap-1 pt-2 in-[.narrow]:gap-1.5 in-[.narrow]:p-0 max-md:fixed max-md:inset-x-0 max-md:top-auto max-md:bottom-0 max-md:z-4 max-md:grid max-md:grid-cols-5 max-md:gap-0 max-md:border-t max-md:border-line max-md:bg-paper max-md:px-1.5 max-md:pt-1 max-md:pb-[calc(4px+env(safe-area-inset-bottom))] short:in-[.narrow]:gap-0.5"
        aria-label="Studio"
      >
        {phone ? (
          <>
            {link('create')}
            <Tab
              to="calendar"
              look={side}
              current={planning.includes(view)}
              badge={badges.history || badges.scheduled}
            />
            {(['drafts', 'analytics', 'connections'] as const).map(link)}
          </>
        ) : (
          <>
            {(
              [
                'create',
                'calendar',
                'scheduled',
                'drafts',
                'analytics',
                'history',
              ] as const
            ).map(link)}
            {link('connections')}
          </>
        )}
      </nav>
      {children}
    </div>
  )
}
