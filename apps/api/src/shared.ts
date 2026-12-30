import { DrizzleQueryError } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import type { Context } from 'hono'
import type { AppEnv } from './index'
import type { ZodType } from 'zod'

type Status = 400 | 404 | 409 | 429 | 503
export function check(
  value: unknown,
  message: string,
  status: Status = 400,
): asserts value {
  if (!value) throw new HTTPException(status, { message })
}
// A refusal other code reacts to, so nothing depends on how it is worded.
export class Refusal extends HTTPException {
  constructor(
    readonly code:
      | 'reconnect'
      | 'personal'
      | 'account'
      | 'channel'
      | 'unavailable'
      | 'statistics'
      | 'missing'
      | 'gone'
      | 'unknown'
      | 'few'
      | 'extra'
      | 'busy'
      | 'setup',
    message: string,
    status: Status = 400,
  ) {
    super(status, { message })
  }
}
export const lostAccess = (e: unknown) =>
  e instanceof Refusal && e.code === 'reconnect'
export async function input<T>(c: Context<AppEnv>, schema: ZodType<T>) {
  const parsed = schema.safeParse(await c.req.json().catch(() => null))
  check(parsed.success, 'Check your input and try again')
  return parsed.data
}
// Who a request without a session comes from. One IPv6 customer has at least a
// /64, so its first four groups stand for all of its addresses.
export const network = (ip = 'unknown') =>
  ip.includes(':') ? ip.split('::')[0].split(':').slice(0, 4).join(':') : ip

// Error texts can quote addresses and responses, which may carry tokens.
const urlRe = /https?:\/\/\S+/g
const tokenRe = /[\w+/=.-]{30,}/g
const stackAtRe = /^\s*at /
const redact = (text: string) =>
  text
    .replace(urlRe, '[url]')
    .replace(tokenRe, '[redacted]')
    .slice(0, 300)
// Logs a problem for `wrangler tail` and the dashboard, without secrets.
export function report(
  where: string,
  e: unknown,
  extra: Record<string, unknown> = {},
) {
  // Drizzle's own text quotes every value of the query, such as a draft.
  if (e instanceof DrizzleQueryError) e = e.cause ?? 'Query failed'
  const error =
    e instanceof Error
      ? {
          error: redact(e.name + ': ' + e.message),
          at: (e.stack ?? '')
            .split('\n')
            .filter((line) => stackAtRe.test(line))
            .slice(0, 3)
            .map((line) => redact(line.trim())),
        }
      : { error: redact(String(e)) }
  console.error(JSON.stringify({ where, ...error, ...extra }))
}
