import type { LucideIcon } from 'lucide-react'
import { useState, useSyncExternalStore, type ReactNode } from 'react'

const media = (text: string) => {
  const query = matchMedia(text)
  const watch = (changed: () => void) => {
    query.addEventListener('change', changed)
    return () => query.removeEventListener('change', changed)
  }
  return () => useSyncExternalStore(watch, () => query.matches)
}
// Where the sidebar becomes a tab bar.
export const usePhone = media('(max-width: 740px)')
// Where the sidebar only has room for icons.
export const useTablet = media('(max-width: 960px)')
// Where a wide table no longer fits next to the sidebar. Larger text, as set in
// the browser, needs more room.
export const useNarrow = media('(max-width: 68.75em)')
// Where people asked for less motion.
export const useStill = media('(prefers-reduced-motion: reduce)')

// A choice this browser remembers.
export function useSaved(key: string, choices: string[], otherwise: string) {
  const [value, set] = useState(() => {
    try {
      const value = localStorage.getItem(key)
      if (value && choices.includes(value)) return value
    } catch {
      // The usual choice works too when storage is blocked.
    }
    return otherwise
  })
  function choose(next: string) {
    set(next)
    try {
      localStorage.setItem(key, next)
    } catch {
      // It still changes on this page.
    }
  }
  return [value, choose] as const
}

// Dates are written in the reader's language, and always by the calendar that
// the grid and the date fields use.
export const calendar = 'gregory'
export const when = (time: number) =>
  new Date(time).toLocaleString(undefined, {
    calendar,
    dateStyle: 'medium',
    timeStyle: 'short',
  })

// Both open next to the studio, so nothing unsaved is in the way.
const beside = { target: '_blank', rel: 'noreferrer' }
export const PolicyLinks = () => (
  <>
    <a className="link" href="/terms" {...beside}>
      terms
    </a>{' '}
    and{' '}
    <a className="link" href="/privacy" {...beside}>
      privacy policy
    </a>
  </>
)

// The first character as people see it, since an emoji can be several long.
export function initial(name: string) {
  const [first] = new Intl.Segmenter().segment(name.trim().replace(/^@/, ''))
  return first?.segment.toUpperCase() ?? '?'
}
// Keeps the focus in the view when what had it is gone.
export const toHeading = (el: Element) =>
  el.closest('section')!.querySelector('h1')!.focus({ preventScroll: true })
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function Head({
  title,
  children,
}: {
  title: string
  children?: ReactNode
}) {
  return (
    <header className="head">
      <h1 tabIndex={-1}>{title}</h1>
      {children}
    </header>
  )
}
export function Empty({
  icon: Icon,
  title,
  action = { href: '#create', label: 'Create a post' },
  children,
}: {
  icon: LucideIcon
  title: string
  action?: { href: string; label: string }
  children: ReactNode
}) {
  return (
    <div className="card empty">
      <Icon />
      <h2>{title}</h2>
      <p>{children}</p>
      <a className="secondary" href={action.href}>
        {action.label}
      </a>
    </div>
  )
}
// A few choices, all in view.
export function Segments({
  label,
  choices,
  value,
  choose,
}: {
  label: string
  choices: Record<string, string>
  value: string
  choose: (key: string) => void
}) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {Object.entries(choices).map(([key, name]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => choose(key)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
