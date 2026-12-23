import {
  CalendarClock,
  FileVideo,
  History,
  Link2,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { ThemeButton } from './theme'

export const views = {
  create: 'Create',
  scheduled: 'Scheduled',
  drafts: 'Drafts',
  history: 'History',
  connections: 'Accounts',
  account: 'Your account',
}
export type View = keyof typeof views
const icons: Partial<Record<View, LucideIcon>> = {
  create: PenLine,
  scheduled: CalendarClock,
  drafts: FileVideo,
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
  return view
}

export type Badge = { text: string; label: string; alert?: boolean }
export function Sidebar({
  view,
  name,
  badges,
  leaving,
  signOut,
}: {
  view: View
  name: string
  badges: Partial<Record<View, Badge | false | 0>>
  leaving: boolean
  signOut: () => void
}) {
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
  const link = (key: View) => {
    const Icon = icons[key]!
    const badge = badges[key]
    return (
      <a
        key={key}
        href={'#' + key}
        title={views[key]}
        aria-current={view === key ? 'page' : undefined}
        aria-label={views[key] + (badge ? ', ' + badge.label : '')}
      >
        <Icon />
        <span>{views[key]}</span>
        {!!badge && (
          <i className={badge.alert ? 'badge alert' : 'badge'}>{badge.text}</i>
        )}
      </a>
    )
  }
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
      <a
        className="profile"
        href="#account"
        title={name}
        aria-label={name + ' · Account'}
        aria-current={view === 'account' ? 'page' : undefined}
      >
        <i aria-hidden>{(Array.from(name.trim())[0] || '?').toUpperCase()}</i>
        <span>{name}</span>
      </a>
      <nav aria-label="Studio">
        {(['create', 'scheduled', 'drafts', 'history'] as const).map(link)}
        <small>Manage</small>
        {link('connections')}
      </nav>
      <div className="side-foot">
        <button
          type="button"
          className="sign-out"
          title="Sign out"
          disabled={leaving}
          onClick={signOut}
        >
          <LogOut />
          <span>{leaving ? 'Signing out…' : 'Sign out'}</span>
        </button>
        <ThemeButton />
      </div>
    </div>
  )
}
