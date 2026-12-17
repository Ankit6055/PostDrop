import { betterAuth } from 'better-auth/minimal'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { createDb } from '../db'
import * as schema from '../db/schema'

export const parseOrigins = (value: string | undefined) =>
  (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

// Bindings (like D1) are only available on the Worker's `env`, so the auth
// instance is built from it rather than at module scope.
export function createAuth(
  env: Pick<
    CloudflareBindings,
    'DB' | 'BETTER_AUTH_URL' | 'BETTER_AUTH_SECRET' | 'TRUSTED_ORIGINS'
  >,
) {
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(createDb(env.DB), {
      provider: 'sqlite',
      schema,
    }),
    emailAndPassword: {
      enabled: true,
    },
    trustedOrigins: parseOrigins(env.TRUSTED_ORIGINS),
    advanced: {
      // Workers don't set X-Forwarded-For; without this, rate limiting would
      // put every client in the same bucket.
      ipAddress: {
        ipAddressHeaders: ['cf-connecting-ip'],
      },
    },
  })
}

export type Auth = ReturnType<typeof createAuth>
export type AuthSession = Auth['$Infer']['Session']

// Reuse one instance per isolate as long as the env object is the same.
const cache = new WeakMap<CloudflareBindings, Auth>()

export function getAuth(env: CloudflareBindings): Auth {
  let auth = cache.get(env)
  if (!auth) {
    auth = createAuth(env)
    cache.set(env, auth)
  }
  return auth
}
