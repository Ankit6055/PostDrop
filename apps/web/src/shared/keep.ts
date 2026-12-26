import type { Draft } from '../compose/draft'
import type { Video } from '../studio/studio'

// Unsaved work, kept in this tab so that a reload, an expired session or
// connecting an account doesn't lose it.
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
export function forget() {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // Nothing was kept when storage is blocked.
  }
}
export function remember(work: Work) {
  try {
    sessionStorage.setItem(key, JSON.stringify(work))
  } catch {
    // The page still asks before it closes.
  }
}
export function recall(user: string): Work | null {
  try {
    const work = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (work?.user === user) return work
  } catch {
    // Unreadable work can't be restored.
  }
  forget()
  return null
}

let released = false
// Leaves without asking, when the work is kept or was given up on purpose.
export const release = () => {
  released = true
}
export const ask = (e: BeforeUnloadEvent) => {
  if (!released) e.preventDefault()
}
