import type { Draft } from '../compose/draft'
import type { Video } from '../studio/studio'

// Unsaved work. An expired session or connecting an account doesn't lose it,
// but refreshing the page starts over, except on phones.
export type Work = {
  user: string
  id: string
  d: Draft
  video: Video | null
  extra: Video | null
  // What was last saved, and the version of the draft that was.
  kept: string
  base: number
  // The time planned for it.
  slot?: number
}
const key = 'postdrop-work'
let current: Work | null = null
let released = false
// Written once the page is leaving by itself, so a refresh finds nothing. A phone
// closes a page it has no room for while another app is open, and an iPhone doesn't
// ask before it leaves or refreshes one. So there it's also written whenever the
// page goes out of sight.
export function store() {
  if (!current) return
  try {
    sessionStorage.setItem(key, JSON.stringify(current))
  } catch {
    // Work can't be kept when storage is blocked.
  }
}
function clear() {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // Nothing was kept when storage is blocked.
  }
}
export function forget() {
  current = null
  clear()
}
export function remember(work: Work) {
  current = work
  if (released) store()
}
// Work comes back once. A refresh after that starts over too.
export function recall(user: string): Work | null {
  try {
    const work = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (work?.user === user) return work
  } catch {
    // Unreadable work can't be restored.
  } finally {
    clear()
  }
  return null
}

declare global {
  // In index.html, since the file that is gone can be the app itself. Loads the
  // page again, unless it just did.
  function renew(leave?: () => void): boolean
  function missed(e: Event): void
}

// Leaves without asking, when the work is kept or was given up on purpose.
export const release = () => {
  released = true
  store()
}
export const ask = (e: BeforeUnloadEvent) => {
  if (!released) e.preventDefault()
}
