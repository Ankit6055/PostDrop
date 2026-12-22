```txt
npm install
npm run dev
```

```txt
npm run deploy
```

[For generating/synchronizing types based on your Worker configuration run](https://developers.cloudflare.com/workers/wrangler/commands/#types):

```txt
npm run cf-typegen
```

Pass the `CloudflareBindings` as generics when instantiating `Hono`:

```ts
// src/index.ts
const app = new Hono<{ Bindings: CloudflareBindings }>()
```

## Auth (Better Auth)

Auth is handled by [Better Auth](https://better-auth.com/docs/integrations/hono), stored in Cloudflare D1 (binding `DB`) via Drizzle.

Local setup:

```txt
cp .dev.vars.example .dev.vars   # set BETTER_AUTH_SECRET and the GOOGLE_* sign-in credentials
pnpm db:migrate:local            # apply migrations in ./drizzle to the local D1
pnpm dev
```

- Auth endpoints: `/api/auth/*` (e.g. `POST /api/auth/sign-in/social`, `GET /api/auth/callback/google`, `GET /api/auth/get-session`).
- Every request gets `c.get('user')` / `c.get('session')` (or `null`); add `requireAuth` to protect a route (see `GET /api/me`).
- Schema changes: after changing auth config/plugins run `pnpm auth:generate`; for any schema change run `pnpm db:generate`, then `pnpm db:migrate:local` / `pnpm db:migrate:remote`.
- After editing `wrangler.jsonc` or `.dev.vars`, run `pnpm cf-typegen` to refresh `worker-configuration.d.ts`.

Deployment: see the root `README.md`.
