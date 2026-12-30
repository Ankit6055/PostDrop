import { betterAuth } from 'better-auth/minimal'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { createAuthDb } from '../db'
import * as authSchema from '../db/auth-schema'

let lastOriginsRaw: string | undefined
let lastOrigins = { list: [] as string[], set: new Set<string>() }

function getOrigins(value: string | undefined) {
  const raw = value ?? ''
  if (raw !== lastOriginsRaw) {
    const list = raw
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
    lastOriginsRaw = raw
    lastOrigins = { list, set: new Set(list) }
  }
  return lastOrigins
}

const parseOrigins = (value: string | undefined) => getOrigins(value).list
export const originSet = (value: string | undefined): ReadonlySet<string> =>
  getOrigins(value).set

// Bindings (like D1) are only available on the Worker's `env`, so the auth
// instance is built from it rather than at module scope.
export function createAuth(
  env: Pick<
    CloudflareBindings,
    | 'DB'
    | 'BETTER_AUTH_URL'
    | 'BETTER_AUTH_SECRET'
    | 'TRUSTED_ORIGINS'
    | 'GOOGLE_CLIENT_ID'
    | 'GOOGLE_CLIENT_SECRET'
  >,
) {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = env
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(createAuthDb(env.DB), {
      provider: 'sqlite',
      schema: authSchema,
    }),
    // Google is the only way to sign in. Without credentials Better Auth
    // answers PROVIDER_NOT_FOUND, which the sign-in page explains.
    // An old password account with an unverified email is never linked to a
    // Google login implicitly, since anyone could have registered that email.
    socialProviders:
      clientId && clientSecret
        ? { google: { clientId, clientSecret, prompt: 'select_account' } }
        : {},
    account: { encryptOAuthTokens: true },
    trustedOrigins: parseOrigins(env.TRUSTED_ORIGINS),
    // Better Auth's own page would show any text that a link gives it.
    onAPIError: { errorURL: env.BETTER_AUTH_URL + '/sign-in' },
    // It only limits requests when NODE_ENV says production, which nothing on
    // Workers does, and it counts in each isolate. index.ts does it instead.
    rateLimit: { enabled: false },
    advanced: {
      database: { joins: true },
      // Workers don't set X-Forwarded-For. Sessions remember this address.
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
