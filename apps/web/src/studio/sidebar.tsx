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

export const views = {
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
    // Going back can hide one that is open, which would still block the page.
    document.querySelectorAll('dialog').forEach((el) => el.close())
    toTop()
  }, [view])
  return view
}

// Seven tabs don't fit on a phone, so these sit together under Calendar.
const planning: View[] = ['calendar', 'scheduled', 'history']
export type Badge = { text: string; label: string; alert?: boolean }
type Badges = Partial<Record<View, Badge | false | 0>>
function Tab({
  to,
  current,
  badge,
}: {
  to: View
  current: boolean
  badge?: Badge | false | 0
}) {
  const Icon = icons[to]!
  return (
    <a
      href={'#' + to}
      aria-current={current ? 'page' : undefined}
      aria-label={views[to] + (badge ? ', ' + badge.label : '')}
    >
      <i className="pill" />
      <Icon />
      <span data-note={badge ? badge.label : undefined}>{views[to]}</span>
      {!!badge && (
        <i className={badge.alert ? 'badge alert' : 'badge'}>{badge.text}</i>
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
    <nav ref={nav} className="planning" aria-label="Calendar and lists">
      {planning.map((key) => (
        <Tab key={key} to={key} current={view === key} badge={badges[key]} />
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
      current={view === key}
      badge={badges[key]}
    />
  )
  const label = narrow ? 'Expand sidebar' : 'Collapse sidebar'
  const collapse = !phone && !tablet && (
    <button
      type="button"
      className="menu collapse"
      aria-label={label}
      title={rail ? undefined : label}
      onClick={toggle}
    >
      {narrow ? <PanelLeftOpen /> : <PanelLeftClose />}
      {rail && <span>{label}</span>}
    </button>
  )
  return (
    <div className={rail ? 'sidebar narrow' : 'sidebar'}>
      <div className="side-top">
        <a className="brand" href="#create" aria-label="PostDrop">
          <img width="36" height="36" src="/favicon.svg" alt="" />
          <span>PostDrop</span>
        </a>
        {collapse}
      </div>
      <nav ref={nav} aria-label="Studio">
        {phone ? (
          <>
            {link('create')}
            <Tab
              to="calendar"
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
