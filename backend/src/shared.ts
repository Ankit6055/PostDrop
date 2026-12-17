import { HTTPException } from 'hono/http-exception'
import type { Context } from 'hono'
import type { AppEnv } from './index'
import type { ZodType } from 'zod'
export function check(
  value: unknown,
  message: string,
  status: 400 | 404 | 409 | 503 = 400,
): asserts value {
  if (!value) throw new HTTPException(status, { message })
}
export async function input<T>(c: Context<AppEnv>, schema: ZodType<T>) {
  const parsed = schema.safeParse(await c.req.json().catch(() => null))
  check(parsed.success, 'Check your input and try again')
  return parsed.data
}
