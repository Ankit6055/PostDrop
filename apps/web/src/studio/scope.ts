import type { Account, Platform } from '../accounts/accounts'
import {
  channelsFor,
  platforms,
  type Channel,
  type Draft,
} from '../compose/draft'
import type { Job } from '../publishing/delivery'

// What the studio shows. Nothing chosen means every account. Otherwise it's a
// list of accounts, as in 'youtube:<id>', and of whole platforms, as in
// 'youtube', which include any account added later. The platform is always part
// of it, since it has to be known before the accounts are.
export type Scope = readonly string[]
type Which = { provider: Platform; id: string }

export const keyOf = (a: Which) => a.provider + ':' + a.id
const platformOf = (key: string) => key.split(':')[0] as Platform
// What the API calls them.
export const askFor = (scope: Scope) =>
  scope.length
    ? 'in=' + scope.map((key) => key.slice(key.indexOf(':') + 1)).join()
    : ''

export const covers = (scope: Scope, p: Platform) =>
  !scope.length || scope.some((key) => platformOf(key) === p)
export const has = (scope: Scope, a: Which) =>
  !scope.length || scope.includes(a.provider) || scope.includes(keyOf(a))

// What was chosen before, unless it was by someone else in this browser.
export function parseScope(raw: string | null, user: string) {
  try {
    const kept = JSON.parse(raw ?? 'null')
    if (kept?.user !== user || !Array.isArray(kept.scope)) return
    return kept.scope.filter(
      (key: unknown) =>
        typeof key === 'string' && platforms.includes(platformOf(key)),
    ) as Scope
  } catch {
    // The same as nothing chosen.
  }
}

// Leaves out accounts that are gone. When nothing is left, or everything is in
// it, that's all accounts.
export function tidy(scope: Scope, accounts: Account[]): Scope {
  const next = platforms.flatMap((p) => {
    const mine = accounts.filter((a) => a.provider === p)
    if (mine.length && scope.includes(p)) return [p as string]
    return mine.map(keyOf).filter((key) => scope.includes(key))
  })
  return accounts.every((a) => has(next, a)) ? [] : next
}
// The choice of exactly these. All of a platform's accounts are the platform.
export const showing = (on: Which[], accounts: Account[]) =>
  tidy(
    platforms.flatMap((p) => {
      const mine = accounts.filter((a) => a.provider === p)
      const picked = on.filter((a) => a.provider === p)
      return mine.length > 1 && picked.length === mine.length
        ? [p]
        : picked.map(keyOf)
    }),
    accounts,
  )
// Adds an account to those shown, or takes it out. One always stays.
export function toggle(scope: Scope, account: Which, accounts: Account[]) {
  const on = accounts.filter((a) => has(scope, a) !== (a.id === account.id))
  return on.length ? showing(on, accounts) : scope
}

// Posts keep the account they went to, so one that's no longer connected only
// shows with its whole platform.
export const showsJob = (
  scope: Scope,
  j: Pick<Job, 'provider' | 'external'>,
  accounts: Account[] = [],
) =>
  !scope.length ||
  scope.includes(j.provider) ||
  accounts.some(
    (a) =>
      a.provider === j.provider && a.external === j.external && has(scope, a),
  )

// Drafts from before there were several accounts name none.
const picked = (d: Draft, p: Platform) =>
  (d.channels ?? []).filter((c) => c.provider === p)
// Whether a draft goes to an account that's shown, or still could.
export const showsDraft = (scope: Scope, d: Draft) =>
  !scope.length ||
  platforms.some((p) => {
    if (!d[p] || !covers(scope, p)) return false
    const mine = picked(d, p)
    return (
      !mine.length || scope.includes(p) || mine.some((c) => has(scope, c))
    )
  })
// The accounts a draft goes to that aren't shown.
export const beyond = (scope: Scope, d: Draft, accounts: Account[]) =>
  accounts.filter(
    (a) =>
      d[a.provider] &&
      !has(scope, a) &&
      channelsFor(
        { ...d, channels: d.channels ?? [] },
        a.provider,
        accounts,
      ).some((c) => c.id === a.id),
  )

// A post that was never saved goes to the accounts that are shown, except where
// it was told not to go. Text that was written for one of the others is work, so
// that one stays.
export function aim(d: Draft, scope: Scope, accounts: Account[] = []): Draft {
  if (!scope.length) return d
  const channels = platforms.flatMap((p): Channel[] => {
    const kept = picked(d, p).filter((c) => c.custom || has(scope, c))
    const mine = accounts.filter((a) => a.provider === p && has(scope, a))
    // The only one shown needs no choosing, like an only account.
    return mine.length === 1 && !kept.length
      ? [{ provider: p, id: mine[0].id, custom: null }]
      : kept
  })
  const goes = (p: Platform) =>
    !!d[p] && (covers(scope, p) || channels.some((c) => c.provider === p))
  return {
    ...d,
    instagram: goes('instagram'),
    youtube: goes('youtube'),
    // Left out where it was, so that a look at an old draft changes nothing.
    ...(d.linkedin !== undefined && { linkedin: goes('linkedin') }),
    channels,
  }
}

// Puts a change to what's shown into the whole post, so that what was chosen for
// the other accounts stays. One that only goes there because it's shown isn't
// chosen by that.
export function amend(d: Draft, seen: Draft, next: Partial<Draft>): Draft {
  if (!next.channels) return { ...d, ...next }
  const before = d.channels ?? []
  const among = (list: Channel[], c: Channel) => list.some((x) => x.id === c.id)
  const implied = (c: Channel) =>
    !c.custom && among(seen.channels, c) && !among(before, c)
  return {
    ...d,
    ...next,
    channels: [
      ...before.filter((c) => !among(seen.channels, c)),
      ...next.channels.filter((c) => !implied(c)),
    ],
  }
}

// The accounts the composer offers: those shown, and any that the post already
// goes to, or went to. Hiding one of those would hide where a post ends up.
export const offer = (
  scope: Scope,
  accounts: Account[],
  drafts: Draft[],
  jobs: Job[],
) =>
  accounts.filter(
    (a) =>
      has(scope, a) ||
      jobs.some((j) => j.provider === a.provider && j.external === a.external) ||
      drafts.some((d) => {
        if (!d[a.provider]) return false
        const mine = picked(d, a.provider)
        return mine.length
          ? mine.some((c) => c.id === a.id)
          : // It still has to be chosen, from any of them.
            !covers(scope, a.provider)
      }),
  )
