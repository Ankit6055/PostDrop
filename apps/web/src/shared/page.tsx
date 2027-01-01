import { AllAccounts, Plus, type IconComponent } from './icons'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'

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
// Where a finger does the pressing.
export const useTouch = media('(pointer: coarse)')
// Where people asked for less motion.
export const useStill = media('(prefers-reduced-motion: reduce)')

// Going back leaves the view that a list or a menu was opened in.
export function useLeaving(close: () => void) {
  useEffect(() => {
    addEventListener('hashchange', close)
    return () => removeEventListener('hashchange', close)
    // Only closes, so the first one does.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])
}

const quick = { duration: 200, easing: 'ease' }
// The highlight slides from the last choice to the new one. Each choice has its
// own, so it's always in the right place, and only the way there is animated.
// Choices that were not shown before, as after a resize, start with theirs in
// place. Where a resize swaps one row of them for another, `shown` names the row.
export function useSlide<T extends HTMLElement>(
  choice: string,
  shown: boolean | string = true,
  timing = quick,
) {
  const group = useRef<T>(null)
  // Null when nothing is chosen, and undefined before the choices are there.
  const last = useRef<HTMLElement | null>(undefined)
  const slide = useRef<Animation>(undefined)
  const still = useStill()
  useLayoutEffect(() => {
    const from = last.current
    const to = shown
      ? group.current!.querySelector<HTMLElement>(
          ':is([aria-current], [aria-pressed=true]) .pill',
        )
      : undefined
    last.current = to
    // The row it was in is gone.
    const gone = from && !from.isConnected
    // Measured on its way, so a quick second click carries on from there.
    const start = from?.getBoundingClientRect()
    slide.current?.cancel()
    if (still || !to || from === undefined || from === to || gone) return
    if (!start) {
      slide.current = to.animate({ opacity: [0, 1] }, timing)
      return
    }
    const end = to.getBoundingClientRect()
    // The row can be drawn smaller than it is, and moves inside it are too.
    const drawn = end.width / parseFloat(getComputedStyle(to).width) || 1
    const x = (start.left - end.left) / drawn
    const y = (start.top - end.top) / drawn
    slide.current = to.animate(
      {
        transform: [`translate(${x}px, ${y}px)`, 'none'],
        // Scaling it instead would bend its corners.
        ...(start.width !== end.width && {
          width: [start.width / drawn + 'px', end.width / drawn + 'px'],
        }),
      },
      timing,
    )
  }, [choice, shown, still, timing])
  return group
}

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
const whenFormat = new Intl.DateTimeFormat(undefined, {
  calendar,
  dateStyle: 'medium',
  timeStyle: 'short',
})
export const when = (time: number) => whenFormat.format(time)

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

const initialSegmenter = new Intl.Segmenter()
const leadingAt = /^@/
const handleParts = /^(.+?)\s+(\u200e?@\S+)$/
// The first character as people see it, since an emoji can be several long.
export function initial(name: string) {
  const [first] = initialSegmenter.segment(name.trim().replace(leadingAt, ''))
  return first?.segment.toUpperCase() ?? '?'
}
// A channel's label is its title and then its handle.
export function parts(label: string) {
  const [, title, handle] = handleParts.exec(label.trim()) ?? []
  return handle ? { title, handle } : { title: label.trim(), handle: '' }
}
// Keeps the focus in the view when what had it is gone.
export const toHeading = (el: Element) =>
  el.closest('section')!.querySelector('h1')!.focus({ preventScroll: true })
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// A name above its field.
export const field = 'grid min-w-0 grid-cols-1 gap-1.5 font-[520]'

// Everything in a view but its header stays in the middle of a wide window.
export const page =
  'px-6 pb-16 max-md:px-4 max-md:pb-[calc(var(--bar)+24px)] *:not-[.head]:mx-auto *:not-[.head]:max-w-(--content) '

// Under the tabs that phones have for the calendar and the lists, which already
// name the view, the title is only for screen readers.
export function Head({
  title,
  children,
}: {
  title: string
  children?: ReactNode
}) {
  return (
    <header
      // The title and actions line up with the content below them.
      className="head sticky top-0 z-3 -mx-6 mb-6 flex min-h-13 flex-wrap items-center gap-2 border-b border-line bg-main px-[max(24px,calc(50%-var(--content)/2+24px))] py-2 max-md:-mx-4 max-md:mb-4 max-md:px-4 max-md:in-[.planning~section]:static max-md:sideways:static max-md:in-[.planning~section]:mb-3 max-md:in-[.planning~section]:min-h-0 max-md:in-[.planning~section]:border-0 max-md:in-[.planning~section]:pt-3 max-md:in-[.planning~section]:pb-0"
    >
      <h1
        // Only code moves the focus here, so a ring would look like a mistake.
        className="mr-auto wrap-normal outline-none max-md:in-[.planning~section]:absolute max-md:in-[.planning~section]:size-px max-md:in-[.planning~section]:overflow-hidden max-md:in-[.planning~section]:[clip-path:inset(50%)]"
        tabIndex={-1}
      >{title}</h1>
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
  icon: IconComponent
  title: string
  action?: { label: string } & ({ href: string } | { run: () => void })
  children: ReactNode
}) {
  return (
    <div
      className={
        'card grid justify-items-center gap-1 px-6 py-14 text-center ' +
        // Its button makes room for something else to press.
        ('run' in action ? 'fleeting' : '')
      }
    >
      <Icon className="mb-2.5 size-5.5 text-muted" />
      <h2>{title}</h2>
      <p>{children}</p>
      {'href' in action ? (
        <a className="secondary mt-3.5" href={action.href}>
          <Plus />
          {action.label}
        </a>
      ) : (
        <button
          type="button"
          className="secondary mt-3.5"
          onClick={(e) => {
            toHeading(e.currentTarget)
            action.run()
          }}
        >
          <AllAccounts />
          {action.label}
        </button>
      )}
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
  const group = useSlide<HTMLDivElement>(value)
  return (
    <div
      ref={group}
      className="isolate inline-flex gap-0.5 rounded-control bg-soft p-0.5 in-[.calendar-bar]:ml-auto in-[.head]:flex-wrap in-[.panel]:flex-wrap max-md:in-[.calendar-bar]:m-0 max-md:in-[.calendar-bar]:flex-[1_1_100%] max-md:in-[.head]:w-full max-md:sideways:in-[.calendar-bar]:flex-none max-md:sideways:in-[.head]:w-auto"
      role="group"
      aria-label={label}
    >
      {Object.entries(choices).map(([key, name]) => (
        <button
          key={key}
          type="button"
          className="group relative min-h-7.5 rounded-lg px-3 text-caption font-[520] whitespace-nowrap text-muted hover:text-ink aria-pressed:text-ink max-md:min-h-9.5 max-md:in-[.calendar-bar]:flex-1 max-md:in-[.head]:flex-1 max-[361px]:in-[.head]:px-2"
          aria-pressed={value === key}
          onClick={() => choose(key)}
        >
          <i className="pill pointer-events-none absolute inset-0 -z-1 rounded-[inherit] group-aria-pressed:bg-control group-aria-pressed:shadow-[0_0_0_1px_var(--line),var(--lift)]" />
          {name}
        </button>
      ))}
    </div>
  )
}
