import { Moon, Sun } from 'lucide-react'
import { useSyncExternalStore } from 'react'

const root = document.documentElement
const isDark = () => root.dataset.theme === 'dark'
const changes = new EventTarget()

function subscribe(listener: () => void) {
  changes.addEventListener('change', listener)
  return () => changes.removeEventListener('change', listener)
}

function apply(theme: string) {
  root.dataset.theme = theme
  changes.dispatchEvent(new Event('change'))
}

window.addEventListener('storage', ({ key, newValue }) => {
  if (key === 'postdrop-theme' || key === null)
    apply(newValue === 'light' ? 'light' : 'dark')
})

export function setTheme(theme: 'light' | 'dark') {
  apply(theme)
  try {
    localStorage.setItem('postdrop-theme', theme)
  } catch {
    // The switch still works on this page when storage is blocked.
  }
}

export const toggleTheme = () => setTheme(isDark() ? 'light' : 'dark')
export const useDark = () => useSyncExternalStore(subscribe, isDark)

export function ThemeButton() {
  const dark = useDark()
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button
      type="button"
      className="theme-button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  )
}
