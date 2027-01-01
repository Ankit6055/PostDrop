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
// Create and Chat each have work of their own.
type Place = 'work' | 'chat'
const current: Partial<Record<Place, { user: string }>> = {}
let released = false
// Written once the page is leaving by itself, so a refresh finds nothing. A phone
// closes a page it has no room for while another app is open, and an iPhone doesn't
// ask before it leaves or refreshes one. So there it's also written whenever the
// page goes out of sight.
export function store() {
  try {
    for (const [place, work] of Object.entries(current))
      sessionStorage.setItem('postdrop-' + place, JSON.stringify(work))
  } catch {
    // Work can't be kept when storage is blocked.
  }
}
function clear(place: Place) {
  try {
    sessionStorage.removeItem('postdrop-' + place)
  } catch {
    // Nothing was kept when storage is blocked.
  }
}
export function forget(place: Place = 'work') {
  delete current[place]
  clear(place)
}
export function forgetAll() {
  forget('work')
  forget('chat')
}
export function remember<T extends { user: string } = Work>(
  work: T,
  place: Place = 'work',
) {
  current[place] = work
  if (released) store()
}
// Work comes back once. A refresh after that starts over too.
export function recall<T extends { user: string } = Work>(
  user: string,
  place: Place = 'work',
): T | null {
  try {
    const work = JSON.parse(sessionStorage.getItem('postdrop-' + place) ?? 'null')
    if (work?.user === user) return work
  } catch {
    // Unreadable work can't be restored.
  } finally {
    clear(place)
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
