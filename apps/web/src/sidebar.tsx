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
import { useEffect, useState, type ReactNode } from 'react'
import { usePhone } from './page'

export const views = {
  create: 'Create',
  calendar: 'Calendar',
  scheduled: 'Scheduled',
  drafts: 'Drafts',
  history: 'History',
  analytics: 'Analytics',
  connections: 'Accounts',
  account: 'Your account',
}
export type View = keyof typeof views
const icons: Partial<Record<View, LucideIcon>> = {
  create: PenLine,
  calendar: CalendarDays,
  scheduled: CalendarClock,
  drafts: FileVideo,
  history: History,
  analytics: ChartColumn,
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
      title={views[to]}
      aria-current={current ? 'page' : undefined}
      aria-label={views[to] + (badge ? ', ' + badge.label : '')}
    >
      <Icon />
      <span>{views[to]}</span>
      {!!badge && (
        <i className={badge.alert ? 'badge alert' : 'badge'}>{badge.text}</i>
      )}
    </a>
  )
}
export function Planning({ view, badges }: { view: View; badges: Badges }) {
  if (!usePhone() || !planning.includes(view)) return null
  return (
    <nav className="planning" aria-label="Calendar and lists">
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
  const [narrow, setNarrow] = useState(() => {
    try {
      return localStorage.getItem('postdrop-sidebar') === 'narrow'
    } catch {
      return false
    }
  })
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
  return (
    <div className={narrow ? 'sidebar narrow' : 'sidebar'}>
      <div className="side-top">
        <a className="brand" href="#create" aria-label="PostDrop">
          <img width="36" height="36" src="/favicon.svg" alt="" />
          <span>PostDrop</span>
        </a>
        <button
          type="button"
          className="menu collapse"
          aria-label={label}
          title={label}
          onClick={toggle}
        >
          {narrow ? <PanelLeftOpen /> : <PanelLeftClose />}
        </button>
      </div>
      <nav aria-label="Studio">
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
                'history',
                'analytics',
              ] as const
            ).map(link)}
            <small>Manage</small>
            {link('connections')}
          </>
        )}
      </nav>
      {children}
    </div>
  )
}
