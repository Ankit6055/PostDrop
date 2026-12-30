import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Posts } from '../../../api/src/insights/statistics'
import { api } from '../shared/api'
import type { Extra, Failure } from './metrics'

const minute = 60000
// How long an answer stands, as long as the page is in view. The server has its
// own idea of it, and only asks the platform when that's over.
export const lasts = {
  reports: 15 * minute,
  one: 5 * minute,
  now: 2 * minute,
  older: 60 * minute,
  people: 6 * 60 * minute,
}

type Answer = Partial<Extra> & { left?: number }
type Entry = {
  data?: Answer
  // When it arrived, and how old it was then.
  at: number
  age: number
  // The last time it was asked for, whatever came of it.
  tried: number
  error?: Failure
  flying?: Promise<void>
}
// Answers stay for as long as the page is open, so going back is instant.
const entries = new Map<string, Entry>()
const watchers = new Set<() => void>()
let version = 0
const changed = () => {
  version++
  for (const tell of watchers) tell()
}
const watch = (tell: () => void) => {
  watchers.add(tell)
  return () => watchers.delete(tell)
}

function load(path: string, byHand = false) {
  const entry = entries.get(path) ?? { at: 0, age: 0, tried: 0 }
  entries.set(path, entry)
  if (entry.flying) return entry.flying
  entry.tried = Date.now()
  const query = byHand ? (path.includes('?') ? '&' : '?') + 'fresh=1' : ''
  entry.flying = api(path + query)
    .then(
      (data: Extra) => {
        entry.data = data
        entry.error = undefined
        entry.at = Date.now()
        // One that came with a problem is old already, and asking for it again
        // right away wouldn't help.
        entry.age = data.problem ? 0 : Math.max(0, entry.at - data.at)
      },
      (error) => {
        entry.error = error
      },
    )
    .finally(() => {
      entry.flying = undefined
      changed()
    })
  changed()
  return entry.flying
}
function isDue(path: string, stands: number) {
  const entry = entries.get(path)
  if (!entry) return true
  if (entry.flying) return false
  const now = Date.now()
  const { data } = entry
  if (entry.error) return now - entry.tried >= lasts.now
  // Something is missing or old, which is worth another try before long.
  if (data?.problem) return now - entry.at >= Math.min(stands, lasts.one)
  // Instagram's days come in several parts.
  if (data?.left) return true
  // So is what Instagram left out without a reason, but not as much.
  const lasting = data?.missing ? Math.min(stands, lasts.reports) : stands
  return now - entry.at + Math.min(entry.age, lasting - minute / 2) >= lasting
}

// What is on the page, and for how long each answer stands.
const shown = new Map<string, number>()
// Asks for everything on the page again that says something about these
// accounts. Who the audience is changes too slowly for that, and so do posts
// beyond the newest ones, unless something is missing.
export const renew = (accounts: string[]) =>
  Promise.all(
    [...shown]
      .filter(
        ([path, stands]) =>
          stands <= lasts.reports || entries.get(path)?.data?.missing,
      )
      .filter(([path]) =>
        accounts.some((id) => path.startsWith('/analytics/' + id)),
      )
      .map(([path]) => load(path, true)),
  )

// Keeps answers up to date for as long as somebody looks at them.
function useFresh(paths: string[], stands: number) {
  useSyncExternalStore(watch, () => version)
  const all = paths.join(' ')
  useEffect(() => {
    const list = all.split(' ').filter(Boolean)
    const check = () => {
      if (document.visibilityState === 'hidden') return
      for (const path of list) if (isDue(path, stands)) void load(path)
    }
    for (const path of list) shown.set(path, stands)
    check()
    const timer = setInterval(check, 5000)
    // Right away when somebody comes back to the page.
    document.addEventListener('visibilitychange', check)
    return () => {
      for (const path of list) shown.delete(path)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [all, stands])
}

// `days` is empty for what doesn't depend on a period. The last 24 hours move on
// all the time.
export function useStats<T>(
  account: string,
  days: string,
  rest = '',
  stands = days === '1' ? lasts.one : lasts.reports,
) {
  const path = `/analytics/${account}${rest}${days && '?days=' + days}`
  useFresh([path], stands)
  const [last, setLast] = useState<{
    account: string
    path: string
    days: string
  }>()
  const entry = entries.get(path)
  const there = !!entry?.data
  useEffect(() => {
    if (there) setLast({ account, path, days })
  }, [account, path, days, there])
  // Another period of the same account stays up until its answer is in.
  const earlier = !there && last?.account === account ? last : undefined
  const visible = earlier?.path ?? path
  return {
    data: entries.get(visible)?.data as (T & Extra) | undefined,
    // The period these are about, which isn't always the chosen one.
    period: earlier?.days ?? days,
    // Only while there's something else on its way.
    waiting: visible !== path && !entry?.error,
    error: entry?.error,
    retry: () => void load(path, true),
  }
}
// The same for several accounts at once.
export function useAll<T>(accounts: string[], rest: string, stands: number) {
  const paths = accounts.map((id) => `/analytics/${id}${rest}`)
  useFresh(paths, stands)
  return paths.map((path) => ({
    data: entries.get(path)?.data as (T & Extra) | undefined,
    error: entries.get(path)?.error,
  }))
}

// The posts of a period. Instagram's come in parts, and only all of them tell
// what did best. So the next ones are asked for without waiting for a button,
// up to a point.
const parts = 4
export function usePosts(account: string, days: string) {
  const first = useStats<Posts>(account, days, '/posts')
  // Another period's posts can still be on the page.
  const { data, period } = first
  const [wish, want] = useState({ period, extra: 0 })
  const extra = wish.period === period ? wish.extra : 0
  const pages: Posts[] = data ? [data] : []
  const paths: string[] = []
  let next = data?.older
  let error: Failure | undefined
  while (next && !error && pages.length < parts + extra) {
    const path = `/analytics/${account}/posts?days=${period}&older=${next}`
    paths.push(path)
    const entry = entries.get(path)
    const page = entry?.data as Posts | undefined
    if (!page) {
      error = entry?.error
      break
    }
    pages.push(page)
    // One that doesn't move on would never end.
    next = page.older && page.older < next ? page.older : undefined
  }
  useFresh(paths, lasts.older)
  const all = pages.flatMap((page) => page.posts)
  return {
    ...first,
    list: [...new Map(all.map((p) => [p.id, p])).values()],
    // What there is beyond these, unless that's all.
    beyond: next
      ? {
          busy: !error && pages.length < parts + extra,
          error,
          load: () =>
            error
              ? void load(paths.at(-1)!, true)
              : want({ period, extra: extra + 1 }),
        }
      : undefined,
  }
}
