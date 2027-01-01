import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { Post, Posts } from '../../../api/src/insights/statistics'
import { api } from '../shared/api'
import { keepLast, lastKept } from '../shared/last'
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
  // Whether it's from the last visit. It's shown, but asked for again at once.
  kept?: boolean
  error?: Failure
  flying?: Promise<void>
  rev: number
}
// Answers stay for as long as the page is open, so going back is instant.
const entries = new Map<string, Entry>()
const pathWatchers = new Map<string, Set<() => void>>()
let globalRev = 0
const notify = (path: string) => {
  const entry = entries.get(path)
  if (entry) entry.rev = ++globalRev
  const listeners = pathWatchers.get(path)
  if (listeners) for (const tell of listeners) tell()
}
function subscribePaths(paths: string[], tell: () => void) {
  for (const path of paths) {
    let set = pathWatchers.get(path)
    if (!set) pathWatchers.set(path, (set = new Set()))
    set.add(tell)
  }
  return () => {
    for (const path of paths) {
      const set = pathWatchers.get(path)
      if (!set) continue
      set.delete(tell)
      if (!set.size) pathWatchers.delete(path)
    }
  }
}
function snapshotPaths(paths: string[]) {
  if (paths.length === 1) return entries.get(paths[0])?.rev ?? 0
  let sig = ''
  for (let i = 0; i < paths.length; i++)
    sig += (i ? ',' : '') + (entries.get(paths[i])?.rev ?? 0)
  return sig
}

// The latest answers also stay for the next visit, which shows them with their age
// while it asks again. Posts from further back aren't worth the room.
type Kept = Pick<Entry, 'data' | 'at' | 'age'> & { path: string }
let saving: ReturnType<typeof setTimeout> | undefined
function save() {
  saving = undefined
  const kept: Kept[] = [...entries]
    .filter(([path, { data }]) => data && !path.includes('older='))
    .map(([path, { data, at, age }]) => ({ path, data, at, age }))
    .sort((x, y) => y.at - x.at)
    .slice(0, 30)
  keepLast('stats', JSON.stringify(kept))
}
const saveSoon = () => {
  saving ??= setTimeout(save, 1000)
}
export function recallStats() {
  for (const { path, data, at, age } of lastKept<Kept[]>('stats') ?? [])
    if (!entries.has(path) && Date.now() - at < 7 * 86400000)
      entries.set(path, { data, at, age, tried: at, kept: true, rev: ++globalRev })
}
// The statistics of an account go when it's disconnected.
export function onlyStatsOf(accounts: string[]) {
  let gone = false
  for (const path of entries.keys())
    if (!accounts.some((id) => path.startsWith('/analytics/' + id)))
      gone = entries.delete(path)
  if (gone) saveSoon()
}

function load(path: string, byHand = false) {
  let entry = entries.get(path)
  if (!entry) {
    entry = { at: 0, age: 0, tried: 0, rev: 0 }
    entries.set(path, entry)
  }
  if (entry.flying) return entry.flying
  entry.tried = Date.now()
  const query = byHand ? (path.includes('?') ? '&' : '?') + 'fresh=1' : ''
  entry.flying = api(path + query)
    .then(
      (data: Extra) => {
        entry.data = data
        entry.error = undefined
        entry.kept = undefined
        entry.at = Date.now()
        // One that came with a problem is old already, and asking for it again
        // right away wouldn't help.
        entry.age = data.problem ? 0 : Math.max(0, entry.at - data.at)
        saveSoon()
      },
      (error) => {
        entry.error = error
      },
    )
    .finally(() => {
      entry.flying = undefined
      notify(path)
    })
  notify(path)
  return entry.flying
}
function isDue(path: string, stands: number) {
  const entry = entries.get(path)
  if (!entry) return true
  if (entry.flying) return false
  const now = Date.now()
  const { data } = entry
  if (entry.error) return now - entry.tried >= lasts.now
  if (entry.kept) return true
  // Something is missing or old, which is worth another try before long.
  if (data?.problem) return now - entry.at >= Math.min(stands, lasts.one)
  // Instagram's days come in several parts.
  if (data?.left) return true
  // So is what Instagram left out without a reason, but not as much.
  const lasting = data?.missing ? Math.min(stands, lasts.reports) : stands
  return now - entry.at + Math.min(entry.age, lasting - minute / 2) >= lasting
}

// What is on the page, and for how long each answer stands.
const shown = new Map<string, { stands: number; count: number }>()
let sharedTimer: ReturnType<typeof setInterval> | undefined
function checkAllShown() {
  if (document.visibilityState === 'hidden') return
  for (const [path, { stands }] of shown) if (isDue(path, stands)) void load(path)
}
function startScheduler() {
  if (sharedTimer !== undefined) return
  sharedTimer = setInterval(checkAllShown, 5000)
  document.addEventListener('visibilitychange', checkAllShown)
}
function stopScheduler() {
  if (sharedTimer === undefined || shown.size > 0) return
  clearInterval(sharedTimer)
  sharedTimer = undefined
  document.removeEventListener('visibilitychange', checkAllShown)
}

// Asks for everything on the page again that says something about this account.
// Who the audience is changes too slowly for that, and so do posts beyond the
// newest ones, unless something is missing.
export const renew = (account: string) =>
  Promise.all(
    [...shown]
      .filter(
        ([path, { stands }]) =>
          stands <= lasts.reports || entries.get(path)?.data?.missing,
      )
      .filter(([path]) => path.startsWith('/analytics/' + account))
      .map(([path]) => load(path, true)),
  )

// Keeps answers up to date for as long as somebody looks at them.
function useFresh(paths: string[], stands: number) {
  const all = paths.join(' ')
  const list = useMemo(() => (all ? all.split(' ') : []), [all])
  const subscribe = useMemo(
    () => (tell: () => void) => subscribePaths(list, tell),
    [list],
  )
  useSyncExternalStore(subscribe, () => snapshotPaths(list))
  useEffect(() => {
    if (!list.length) return
    for (const path of list) {
      const prev = shown.get(path)
      shown.set(path, {
        stands: prev ? Math.min(prev.stands, stands) : stands,
        count: (prev?.count ?? 0) + 1,
      })
    }
    startScheduler()
    if (document.visibilityState !== 'hidden')
      for (const path of list) if (isDue(path, stands)) void load(path)
    return () => {
      for (const path of list) {
        const prev = shown.get(path)
        if (!prev) continue
        if (prev.count <= 1) shown.delete(path)
        else prev.count--
      }
      stopScheduler()
    }
  }, [list, stands])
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
  const pageKey =
    (data?.at ?? 0) +
    ':' +
    paths.map((p) => entries.get(p)?.rev ?? 0).join(',')
  const list = useMemo(() => {
    const seen = new Map<string, Post>()
    for (const page of pages)
      for (const p of page.posts) seen.set(p.id, p)
    return [...seen.values()]
    // pages contents change whenever pageKey or data changes
    // oxlint-disable-next-line react/exhaustive-deps
  }, [pageKey, data])
  return {
    ...first,
    list,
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
