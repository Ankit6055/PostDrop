import { lostAccess, Refusal, report } from '../shared'

// Everything the statistics ask the platforms goes through here.
export const denied = () =>
  new Refusal(
    'statistics',
    'PostDrop isn’t allowed to read this account’s statistics. Reconnect it and allow that too.',
    409,
  )
// The platform itself wants fewer calls, so asking on would only make it worse.
export class Limited extends Refusal {
  constructor(
    text = 'The platform wants fewer questions for now. Try again in 15 minutes.',
  ) {
    super('busy', text, 429)
  }
}
export const outage = () =>
  new Refusal(
    'unavailable',
    'The platform isn’t responding. Try again in a few minutes.',
    503,
  )
// Also keeps track of what the answer lacks in the end.
export type Ask = ((url: string) => Promise<any>) & {
  // Waits for a part that the rest can do without. An outage leaves a gap in the
  // answer, under this name, and is worth another try soon.
  optional: <T>(answer: Promise<T>, otherwise: T, name?: string) => Promise<T>
  // Something failed that the rest can do without.
  lacks: (e: unknown, name?: string) => void
  // Something isn't there, and Instagram doesn't say whether it ever is.
  doubts: (name: string) => void
  // An answer had nothing in it. That's usual, but Instagram also sends those
  // while it has something and can't tell.
  empty: (name: string) => void
  // `problem` is missing where nothing failed.
  gaps: () => {
    problem?: string
    limited: boolean
    missing: string[]
    empty: string[]
  } | null
  // Nothing came at all, which is an answer unless something failed.
  nothing: () => void
}
// A Worker can only make 50 calls for one request, and renewing the access takes
// one. Beyond that they'd all fail, so nothing is asked a second time near it.
const budget = 47
// It also has six connections, and the time of a call that waits for one runs.
const atOnce = 6
const limitedCodes = new Set([4, 17, 32, 613, 80002])
const passingCodes = new Set([-1, 1, 2])
const deniedCodes = new Set([10, 200])
const fewViewersRe = /not enough viewers/i
export function asker(token: string, more: Record<string, string> = {}): Ask {
  let calls = 0
  let open = 0
  let slow = 0
  let unclear = 0
  const headers = { Authorization: 'Bearer ' + token, ...more }
  const linkedin = 'LinkedIn-Version' in more
  const waiting: (() => void)[] = []
  async function inTurn(url: string) {
    if (open < atOnce) open++
    else await new Promise<void>((go) => waiting.push(go))
    try {
      return await ask(url, false)
    } finally {
      const next = waiting.shift()
      if (next) next()
      else open--
    }
  }
  async function ask(url: string, last: boolean): Promise<any> {
    // After a few that never came, nobody should wait for the rest as well.
    if (calls >= budget || slow > 2) throw outage()
    calls++
    const again = !last && calls < budget - 6
    let r
    try {
      r = await fetch(url, {
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(20000),
      })
      if (r.ok) return await r.json<any>()
    } catch (e) {
      report('insights', e)
      // Once more, unless the creator has already waited for long.
      if ((e as Error).name === 'TimeoutError') slow++
      else if (again) return ask(url, true)
      throw outage()
    }
    const answer = await r.json<any>().catch(() => null)
    const error = linkedin ? { message: answer?.message } : answer?.error
    const reasons: string[] = (error?.errors ?? []).map((x: any) => x.reason)
    const text = String(error?.message ?? '')
    // The text says which part of a question was wrong, which no code does.
    report('insights', 'HTTP ' + r.status + ' ' + nameless(text), {
      code: error?.code,
      subcode: error?.error_subcode,
      reasons,
      about: about(url),
    })
    if (linkedin && r.status === 403) throw denied()
    if (linkedin && r.status === 404)
      throw new Refusal('gone', 'This isn’t on LinkedIn anymore.', 404)
    const has = (...list: string[]) => reasons.some((x) => list.includes(x))
    if (has('quotaExceeded', 'dailyLimitExceeded'))
      throw new Limited(
        'YouTube’s limit for today is used up. It starts over at midnight Pacific time.',
      )
    // The last one is Instagram's limit for a single account, and it counts the
    // calls of the last 24 hours.
    if (limitedCodes.has(error?.code))
      throw new Limited(
        'Instagram’s limit for reading statistics is used up. Try again in an hour.',
      )
    if (r.status === 429 || has('rateLimitExceeded', 'userRateLimitExceeded'))
      throw new Limited()
    // Instagram also sends errors that pass as a 400, with these codes.
    const passing =
      r.status >= 500 ||
      r.status === 408 ||
      error?.is_transient === true ||
      passingCodes.has(error?.code)
    // Instagram says that an error is unknown when it's out of order, but also
    // when it doesn't have a number. Asking for each of those twice would leave
    // too few calls for the rest.
    const unknown = error?.code === 1 && !error.is_transient
    if (passing && again && !(unknown && ++unclear > 3)) return ask(url, true)
    if (r.status === 401 || error?.code === 190)
      throw new Refusal(
        'reconnect',
        'Reconnect this account to see its statistics.',
        409,
      )
    // Fewer than five people saw a story, which has the code of a missing
    // permission.
    if (error?.code === 10 && fewViewersRe.test(text))
      throw new Refusal('few', 'Not enough people have seen this yet.', 503)
    if (
      deniedCodes.has(error?.code) ||
      has('insufficientPermissions', 'forbidden')
    )
      throw denied()
    // How Instagram says that something isn't there, or not for this account.
    if (error?.code === 100 && error.error_subcode === 33)
      throw new Refusal('gone', 'This isn’t on Instagram anymore.', 404)
    throw new Refusal(
      !passing ? 'missing' : unknown ? 'unknown' : 'unavailable',
      'The platform didn’t send these statistics. Try again in a few minutes.',
      503,
    )
  }
  let failed: Error | undefined
  const missing: string[] = []
  const blank: string[] = []
  const doubts = (name: string) => void missing.push(name)
  const lacks: Ask['lacks'] = (e, name) => {
    // Without access, nothing else will work either.
    if (lostAccess(e)) throw e
    if (!failed || e instanceof Limited) failed = e as Error
    if (name) missing.push(name)
  }
  return Object.assign(inTurn, {
    lacks,
    doubts,
    empty: (name: string) => void blank.push(name),
    optional: async <T>(answer: Promise<T>, otherwise: T, name?: string) => {
      try {
        return await answer
      } catch (e) {
        if (odd(e)) {
          if (name) doubts(name)
        } else if (!refused(e)) lacks(e, name)
        return otherwise
      }
    },
    gaps: () =>
      failed || missing.length || blank.length
        ? {
            ...(failed && { problem: partly(failed) }),
            limited: failed instanceof Limited,
            missing: [...new Set(missing)],
            empty: blank,
          }
        : null,
    nothing: () => {
      if (failed) throw failed
    },
  })
}
export const partly = (e?: Error) =>
  'Some of this is missing or a bit older' +
  (e instanceof Limited
    ? '. ' + e.message
    : e instanceof Refusal && e.code === 'busy'
      ? ', since PostDrop has used up its share of YouTube’s allowance for today. It starts over at midnight Pacific time.'
      : ', since it couldn’t be read just now. PostDrop tries again in a few minutes.')
// What was asked, for the log. Never whose numbers they are.
function about(url: string) {
  const q = new URL(url).searchParams
  return ['dimensions', 'metrics', 'metric', 'breakdown', 'sort', 'queryType']
    .map((name) => q.get(name))
    .filter(Boolean)
    .join(' ')
    .slice(0, 200)
}

// The text can name a post or an account, which the log has no use for. YouTube's
// names for videos are 11 characters long, and most have a digit.
const eqValRe = /==[^\s;,'"]+/g
const ytIdRe = /(?<![\w-])(?=[\w-]*\d)[\w-]{11}(?![\w-])/g
const longNumRe = /\d{6,}/g
const nameless = (text: string) =>
  text
    .replace(eqValRe, '==…')
    .replace(ytIdRe, '…')
    .replace(longNumRe, '…')

const without = new Set(['missing', 'gone', 'statistics', 'few'])
export const refused = (e: unknown): e is Refusal =>
  e instanceof Refusal && without.has(e.code)
export const odd = (e: unknown) => e instanceof Refusal && e.code === 'unknown'
// Leaves out one part the platform doesn't give, such as the audience of a
// small account. An outage isn't an answer, so it must not look like one.
export async function part<T>(answer: Promise<T>, otherwise: T): Promise<T> {
  try {
    return await answer
  } catch (e) {
    if (refused(e)) return otherwise
    throw e
  }
}
// The first of several ways to ask that the platform accepts. It refuses all of
// a question over one name in it that an account doesn't have. `doubt` is told
// where the next way may say less than one that failed for no clear reason.
export async function either<T>(
  ways: (() => Promise<T>)[],
  otherwise: T,
  doubt?: (e: unknown) => void,
) {
  for (const [i, way] of ways.entries()) {
    try {
      return await way()
    } catch (e) {
      if (refused(e)) continue
      if (!odd(e) || i === ways.length - 1) throw e
      doubt?.(e)
    }
  }
  return otherwise
}
// Those of other places than Instagram's or YouTube's own, such as Facebook, fail
// without saying why.
export const maybe = <T>(answer: Promise<T>, otherwise: T) =>
  answer.catch((e) => {
    if (lostAccess(e) || e instanceof Limited) throw e
    return otherwise
  })
async function each<T, R>(list: T[], run: (x: T) => Promise<R>) {
  const out: R[] = []
  const left = list.entries()
  const work = async () => {
    for (const [i, x] of left) out[i] = await run(x)
  }
  await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, work))
  return out
}
// One that fails doesn't cost the others. After a few of them, the platform has a
// problem that asking on won't solve.
export async function some<T, R>(
  ask: Ask,
  list: T[],
  run: (x: T) => Promise<R>,
) {
  let failures = 0
  return each(list, async (x): Promise<R | undefined> => {
    if (failures > 2) return undefined
    try {
      return await run(x)
    } catch (e) {
      ask.lacks(e, 'numbers')
      failures += e instanceof Limited ? 3 : 1
      return undefined
    }
  })
}
export const number = (x: unknown) =>
  typeof x === 'number' && Number.isFinite(x) ? x : null
export function sum(list: (number | null)[]) {
  let total = 0
  let any = false
  for (let i = 0; i < list.length; i++) {
    const x = list[i]
    if (x !== null) {
      total += x
      any = true
    }
  }
  return any ? total : null
}
// Only ever a link to a page.
export const web = (x: unknown) =>
  typeof x === 'string' && x.startsWith('https://') ? x : ''
