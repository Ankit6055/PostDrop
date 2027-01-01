import type { Account, Platform } from '../accounts/accounts'
import { platforms, type Channel, type Draft } from './draft'

// The accounts last picked for a post on each platform, which the next one
// starts with. Kept in this browser, for one person.
const key = 'postdrop-usual'
type Usual = Partial<Record<Platform, string[]>>

function recall(user: string): Usual {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (kept?.user === user)
      return Object.fromEntries(
        platforms
          .filter((p) => Array.isArray(kept[p]))
          .map((p) => [p, kept[p]]),
      )
  } catch {
    // Accounts have to be picked when storage is blocked or unreadable.
  }
  return {}
}

// Only a change of accounts counts, not of their text. Picking none doesn't
// either, since that's often on the way to another one.
export function learn(
  user: string,
  p: Platform,
  before: Channel[],
  after: Channel[],
) {
  const ids = (list: Channel[]) =>
    list.filter((c) => c.provider === p).map((c) => c.id)
  const next = ids(after)
  if (!next.length || next.toSorted().join() === ids(before).toSorted().join())
    return
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ user, ...recall(user), [p]: next }),
    )
  } catch {
    // The choice still works for this post.
  }
}

// Picks the usual accounts where a draft names none. Those that are no longer
// connected are left out.
export function withUsual(d: Draft, user: string, accounts: Account[]): Draft {
  const usual = recall(user)
  const channels = d.channels ?? []
  return {
    ...d,
    channels: [
      ...channels,
      ...platforms
        .filter((p) => !channels.some((c) => c.provider === p))
        .flatMap((p) =>
          accounts
            .filter((a) => a.provider === p && usual[p]?.includes(a.id))
            .map((a): Channel => ({ provider: p, id: a.id, custom: null })),
        ),
    ],
  }
}
