import type { LucideIcon } from 'lucide-react'
import { useState, useSyncExternalStore, type ReactNode } from 'react'

const below = (width: string) => {
  const query = matchMedia(`(max-width: ${width})`)
  const watch = (changed: () => void) => {
    query.addEventListener('change', changed)
    return () => query.removeEventListener('change', changed)
  }
  return () => useSyncExternalStore(watch, () => query.matches)
}
// Where the sidebar becomes a tab bar.
export const usePhone = below('740px')
// Where a wide table no longer fits next to the sidebar. Larger text, as set in
// the browser, needs more room.
export const useNarrow = below('68.75em')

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

export const when = (time: number) =>
  new Date(time).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

// The first character as people see it, since an emoji can be several long.
export function initial(name: string) {
  const [first] = new Intl.Segmenter().segment(name.trim().replace(/^@/, ''))
  return first?.segment.toUpperCase() ?? '?'
}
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
      {/* Takes the focus when what had it is gone. */}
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
