import { Moon, Sun } from './icons'
import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark' | 'system'
const root = document.documentElement
const isDark = () => root.dataset.theme === 'dark'
const device = matchMedia('(prefers-color-scheme: dark)')
// index.html reads the same choice before the first paint.
const read = (value: string | null): Theme =>
  value === 'light' || value === 'system' ? value : 'dark'
let choice: Theme = 'dark'
try {
  choice = read(localStorage.getItem('postdrop-theme'))
} catch {
  // Dark is the default when storage is blocked.
}
const changes = new EventTarget()

function subscribe(listener: () => void) {
  changes.addEventListener('change', listener)
  return () => changes.removeEventListener('change', listener)
}

function apply(theme: Theme) {
  choice = theme
  root.dataset.theme =
    theme === 'system' ? (device.matches ? 'dark' : 'light') : theme
  document
    .querySelector('meta[name=theme-color]')
    ?.setAttribute('content', isDark() ? '#0f1011' : '#f8f8f9')
  changes.dispatchEvent(new Event('change'))
}

window.addEventListener('storage', ({ key, newValue }) => {
  if (key === 'postdrop-theme' || key === null)
    apply(read(newValue))
})
device.addEventListener('change', () => {
  if (choice === 'system') apply(choice)
})

export function setTheme(theme: Theme) {
  apply(theme)
  try {
    localStorage.setItem('postdrop-theme', theme)
  } catch {
    // The switch still works on this page when storage is blocked.
  }
}

export const toggleTheme = () => setTheme(isDark() ? 'light' : 'dark')
const useDark = () => useSyncExternalStore(subscribe, isDark)
export const useTheme = () => useSyncExternalStore(subscribe, () => choice)

export function ThemeButton({
  className = 'text-muted hover:bg-soft',
}: {
  className?: string
}) {
  const dark = useDark()
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button
      type="button"
      className={
        'theme-button size-10.5 flex-none rounded-full hover:rotate-15 hover:text-accent ' +
        className
      }
      onClick={toggleTheme}
      aria-label={label}
      title={label}
    >
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </button>
  )
}
