import type { User } from '../studio/account'

// What the studio showed last, kept in this browser. The next visit opens with
// it, and the answers that are on their way take its place. Signing out removes
// it, and so does a week without a visit.
const prefix = 'postdrop-last-'
const longest = 7 * 86400000
// Storage has room for about 5 million characters, and other things need some.
const most = 400000
type Part = 'accounts' | 'jobs' | 'posts' | 'stats'

type Who = { user: User; until: number }
// Nothing that still arrives after signing out may be kept.
let over = false

function who(): Who | undefined {
  try {
    const kept = JSON.parse(localStorage.getItem(prefix + 'user') ?? 'null')
    return kept?.user?.id && kept.until > Date.now() ? kept : undefined
  } catch {
    // The same as nobody.
  }
}
export const lastUser = () => who()?.user

export function erase() {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(prefix)) localStorage.removeItem(key)
  } catch {
    // Nothing was kept when storage is blocked.
  }
}
// Also before made-up data, which the next visit must not open with.
export function stopKeeping() {
  over = true
  erase()
}

// `expires` is when the session ends. What was kept goes with it.
export function rememberUser(user: User, expires?: Date | string) {
  if (over) return
  if (who()?.user.id !== user.id) erase()
  const end = expires ? new Date(expires).getTime() : Infinity
  try {
    localStorage.setItem(
      prefix + 'user',
      JSON.stringify({ user, until: Math.min(end, Date.now() + longest) }),
    )
  } catch {
    // The next visit waits for the session, as the first one does.
  }
}
export function rememberPhoto(image: string | null) {
  const kept = who()
  if (kept) rememberUser({ ...kept.user, image }, new Date(kept.until))
}

// Whose studio is open here. Another tab may have signed in as someone else, and
// what arrives for one must not be kept for the other.
let owner = ''
export function openLast(user: string) {
  owner = user
}
const isOwn = () => !!owner && who()?.user.id === owner

export function keepLast(part: Part, json: string) {
  if (over || !isOwn()) return
  try {
    if (json.length > most) localStorage.removeItem(prefix + part)
    else localStorage.setItem(prefix + part, json)
  } catch {
    // Full or blocked. An older copy would be wrong by now.
    try {
      localStorage.removeItem(prefix + part)
    } catch {
      // Blocked, so there is none.
    }
  }
}
export function lastKept<T>(part: Part): T | undefined {
  if (!isOwn()) return
  try {
    return JSON.parse(localStorage.getItem(prefix + part) ?? 'null') ?? undefined
  } catch {
    // Unreadable, so the page waits for the answer.
  }
}
