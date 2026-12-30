import { ending, expired, type Account } from '../accounts/accounts'
import type { Job } from '../publishing/delivery'
import { has, showsJob, type Scope } from './scope'

// A deleted draft can't be retried, so it needs no review.
export const stopped = (j: Job) =>
  !j.gone && (j.status === 'failed' || j.status === 'attention')
export const troubled = (a: Account) => expired(a) || ending(a)

const toReview = (n: number) => (n ? n + ' to review' : '')

// What the switcher says about each account, also about those not shown.
export function attention(scope: Scope, accounts: Account[], jobs: Job[]) {
  const byKey = new Map<string, Account>()
  for (const a of accounts) byKey.set(a.provider + '\0' + a.external, a)
  const counts = new Map<string, number>()
  let looseCount = 0
  let elsewhere = false
  for (const a of accounts) {
    if (troubled(a) && !has(scope, a)) {
      elsewhere = true
      break
    }
  }
  for (const j of jobs) {
    if (!stopped(j)) continue
    const acct = byKey.get(j.provider + '\0' + j.external)
    if (acct) counts.set(acct.id, (counts.get(acct.id) ?? 0) + 1)
    else looseCount++
    if (!elsewhere && !showsJob(scope, j, accounts)) elsewhere = true
  }
  const notes: Record<string, string> = {}
  for (const a of accounts) {
    const issue = expired(a)
      ? 'Reconnect needed'
      : ending(a)
        ? 'Access ends soon'
        : ''
    const review = toReview(counts.get(a.id) ?? 0)
    notes[a.id] = issue && review ? issue + ' · ' + review : issue || review
  }
  return {
    // By the account's ID.
    notes,
    // The same for posts whose account is no longer connected.
    loose: toReview(looseCount),
    // Whether any of it is about something that isn't shown.
    elsewhere,
  }
}
