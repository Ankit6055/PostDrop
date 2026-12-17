# PostDrop

| Folder      | What                                   | Cloudflare Worker |
|-------------|----------------------------------------|-------------------|
| `frontend/` | Vite app (static assets) + `/api` proxy | `postdrop-web` (public) |
| `backend/`  | Hono API + Better Auth + D1 (Drizzle)  | `postdrop-api` (private, reached via service binding) |

Live: https://postdrop-web.ankit-kumarrrrr6055.workers.dev

The browser only ever talks to `postdrop-web`. Requests to `/api/*` are forwarded to
`postdrop-api` through a [service binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/),
so frontend and API share one origin: auth cookies are first-party and no CORS is needed.
Frontend code should call the API with relative URLs (`fetch('/api/me')`).

## Local development

```sh
# terminal 1 — API on :8787
cd backend
cp .dev.vars.example .dev.vars        # set BETTER_AUTH_SECRET (openssl rand -base64 32)
pnpm install
pnpm db:migrate:local
pnpm dev

# terminal 2 — frontend on :5173 (proxies /api to :8787)
cd frontend
pnpm install
pnpm dev
```

## Deploying

Deploy the backend first (the frontend's service binding points at it):

```sh
cd backend
pnpm db:migrate:remote   # only when there are new files in backend/drizzle/
pnpm deploy

cd ../frontend
pnpm deploy              # vite build + wrangler deploy
```

One-time setup (already done for this account):

- D1 database `postdrop` — id in `backend/wrangler.jsonc`.
- Secret: `cd backend && npx wrangler secret put BETTER_AUTH_SECRET`.
- `BETTER_AUTH_URL` / `TRUSTED_ORIGINS` are `vars` in `backend/wrangler.jsonc`.
  If you add a custom domain to `postdrop-web`, update both and redeploy the backend.

Logs: Cloudflare dashboard → Workers & Pages → `postdrop-api` / `postdrop-web` → Logs,
or `npx wrangler tail postdrop-api`.

## V1 verification log

Work starts from the Better Auth branch at 0540d3e. Keep the existing migration,
database and auth secret. No account linking or Google app login is enabled.

### 1. Sessions
Run the two local servers above, then run `pnpm test` in backend. Tests create
disposable accounts in **local** D1. Check sign-up, reload and sign-out in the UI.
The API denies unauthenticated application routes, scopes profile edits to the
session owner and checks mutation origins. The session token stays out of /api/me.

Local result — backend typecheck and Better Auth integration passed on Wrangler
with local D1, including two users, cookie reuse and replay after sign-out.
Hosted sessions were not exercised.
