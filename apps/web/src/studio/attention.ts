import { ending, expired, type Account } from '../accounts/accounts'
import { accountOf, type Job } from '../publishing/delivery'
import { has, showsJob, type Scope } from './scope'

// A deleted draft can't be retried, so it needs no review.
export const stopped = (j: Job) =>
  !j.gone && ['failed', 'attention'].includes(j.status)
export const troubled = (a: Account) => expired(a) || ending(a)

const toReview = (jobs: Job[]) => {
  const n = jobs.filter(stopped).length
  return n ? n + ' to review' : ''
}
// What the switcher says about each account, also about those not shown.
export function attention(scope: Scope, accounts: Account[], jobs: Job[]) {
  const about = (a: Account) =>
    [
      expired(a) ? 'Reconnect needed' : ending(a) && 'Access ends soon',
      toReview(jobs.filter((j) => accountOf(j, [a]))),
    ]
      .filter(Boolean)
      .join(' · ')
  return {
    // By the account's ID.
    notes: Object.fromEntries(accounts.map((a) => [a.id, about(a)])),
    // The same for posts whose account is no longer connected.
    loose: toReview(jobs.filter((j) => !accountOf(j, accounts))),
    // Whether any of it is about something that isn't shown.
    elsewhere:
      accounts.some((a) => troubled(a) && !has(scope, a)) ||
      jobs.some((j) => stopped(j) && !showsJob(scope, j, accounts)),
  }
}
