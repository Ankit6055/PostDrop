// Entry point for the Better Auth CLI (`pnpm auth:generate`), which runs in
// Node and has no Worker bindings. It only reads the config to generate the
// schema; the stub D1 binding is never queried.
import { createAuth } from './auth'

export const auth = createAuth({
  DB: {} as D1Database,
  BETTER_AUTH_SECRET: 'cli-only-placeholder-secret-not-used-at-runtime',
  BETTER_AUTH_URL: 'http://localhost:8787',
  TRUSTED_ORIGINS: '',
})
