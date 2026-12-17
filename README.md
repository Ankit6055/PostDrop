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

### 2. Drafts and private uploads
Install ffmpeg for generated fixtures. With LOCAL_UPLOAD=true and the two
local servers running, backend `pnpm test` passed with a padded 16 MiB+
two-part fixture, resume, invalid bytes, destination checks, alternate export
and owner isolation. Chrome passed signup → upload 4s MP4 → save → reload →
reopen/playable metadata → sign out, including a 375px overflow check.
Typecheck and frontend build passed.

Live R2 remains unverified. Bind private postdrop-private, configure the three
R2 values in backend/.dev.vars.example as secrets, omit LOCAL_UPLOAD, allow
PUT from the exact web origin and expose ETag in bucket CORS. Check that part
PUTs go directly to R2, expire after 15 minutes, and resume after a reload
and same-file selection. The browser hashes chunks before transfer. Local
Wrangler uses authenticated PUTs to its R2 emulator. Validation checks size,
container and track metadata, not a full decode. Benchmark 2–3 GB with elapsed
time, memory, retries and final integrity before claiming large-file support.

### 3. Publishing connections
Local typecheck, build and tests cover two demo identities, confirmation
ownership, replay, replacement, disconnect and secret omission. Start with
MODE=demo. In an isolated live environment, set the values in .dev.vars.example
and register `{BETTER_AUTH_URL}/api/connect/{instagram|youtube}/callback`
for each provider. Use Instagram Login with basic and content publish access
and Google offline upload plus read-only access for channel and processing
checks. Tokens are encrypted with a separate AES-GCM key. Keep that key stable.
Disconnect removes local grants. Remove access at the provider to revoke upstream.
Instagram requires reconnect on expiry. Google refreshes on use.

Unverified gates — confirm exact professional handle and owned channel with
app testers, reject personal Instagram accounts and denied scopes, revoke and
reconnect. Confirm Meta App Review/Advanced Access and Google consent screen,
verification and YouTube API audit requirements before public access.

### 4. Publish now
Local build, typecheck and seven tests passed including duplicate submissions,
per-destination validation and mocked lost responses. Jobs freeze the confirmed
metadata, asset and provider identity. Instagram records publish intent before
sending. YouTube encrypts its resumable session and probes before sending more.
Unknown outcomes require manual investigation. No real upload was performed.

Live publishing requires MODE=live and ALLOW_PUBLISH=true on an authorized
test environment. Keep the switch off until specifically authorized. Confirm
a designated Reel and a private, explicitly classified YouTube video separately.
Verify resulting URLs, processing, Shorts placement, and lost-response recovery.
See [YouTube resumable uploads](https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol)
and [Shorts eligibility](https://support.google.com/youtube/answer/15424877).

### 5. Scheduling
Build, typecheck and 10 tests passed locally. Wrangler ran real local Workflow
instances against demo providers with no browser, including two different UTC
start times, rescheduling past the old wake, cancellation and rejection after
claim. A fixture simulated a failed dispatch and recovery using the same ID.
Verify hosted cron delivery and real timing separately. Every five minutes
the recovery handler scans unacknowledged schedules. Each instance is keyed by
job and version. Time means when publishing starts. Saving a draft alone never
changes a confirmed schedule. Use Update schedule to replace its snapshot.
