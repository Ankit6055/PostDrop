# PostDrop

**The site runs in live mode with YouTube only, and publishing is on (`ALLOW_PUBLISH` in `wrangler.jsonc`).
Instagram shows as coming soon until its keys are set.** The verification log below tracks each phase, and
where it says "hosted demo", it describes the site before 2026-12-29.

| Folder      | What                                   |
|-------------|----------------------------------------|
| `apps/web/` | The web app (Vite and React)           |
| `apps/api/` | The API (Hono, Better Auth, D1 with Drizzle) |

Both ship together as one Cloudflare Worker, `postdrop-web`. There is one `package.json`,
one lockfile and one `wrangler.jsonc`, and every command runs from the top folder.

Source files are grouped by feature. The web app has `accounts`, `analytics`, `calendar`,
`compose`, `landing`, `legal`, `publishing`, `sign-in` and `studio` (the signed-in frame and
its smaller pages), with what they have in common in `shared`. The API has `accounts`,
`insights`, `media`, `publishing` and `videos` (changes to videos that are already on YouTube),
next to `db` and `lib`.

[Open the Cloudflare demo](https://postdrop.stream)

The hosted demo uses real sessions, D1, private R2 and Cloudflare Workflows.
Instagram and YouTube use sample accounts and simulated responses. With
`MODE=demo` and no R2 signing keys, the authenticated API streams parts into
the private bucket. With signing keys, browsers send parts straight to R2. Either
way the hosted demo allows 64 MB per file, 256 MB per creator and 1 GB in total,
including incomplete uploads and saved drafts. Live mode allows 4 GB per file and
20 GB per creator. The numbers are in `limits` in `apps/api/src/media/media.ts`. A creator can
also have 10,000 files and 5,000 drafts and published posts with 10 MB of text (`most`, same file), since everyone
shares one database.
Use generated clips for testing. Saved drafts retain their media.

On 2026-12-17 the hosted Chrome check passed signup, session reload, a
two-part upload interrupted after the first 16 MiB, resume, draft playback,
both simulated destinations, retry of the failed destination, sign-out and
sign-in. D1 showed one demo job at version 1 and the retried job at version 2.
Anonymous profile, post and job requests returned 401. All 19 local backend
tests and the local Chrome demo also passed.

Requests to `/api/*` run the code in `apps/api`; everything else is a static file from
the web app's build. They share one origin, so auth cookies are first-party and API calls
need no CORS. Direct R2 PUTs require separate bucket CORS.
Frontend code should call the API with relative URLs (`fetch('/api/me')`).

## Local development

```sh
cp -n .dev.vars.example .dev.vars        # set BETTER_AUTH_SECRET and the GOOGLE_* sign-in credentials
pnpm install
pnpm db:migrate:local
pnpm dev                                 # web app on :5173, which passes /api to the Worker on :8787
```

- After changing the auth config, run `pnpm auth:generate`. After any schema change, run
  `pnpm db:generate`, then `pnpm db:migrate:local`.
- After editing `wrangler.jsonc` or `.dev.vars`, run `pnpm cf-typegen`.

## Verify the demo

Use Node 24, pnpm, ffmpeg and Chrome. Run `pnpm dev` with `MODE=demo`,
`LOCAL_UPLOAD=true`, a local auth secret and the localhost origins from
`.dev.vars.example`. Never overwrite an existing secret. No publishing
credentials are needed. Open http://localhost:5173 and sign in with Google.
Connect each sample identity, upload an MP4, set YouTube visibility and audience,
then save. Simulate a failure for Instagram and submit both destinations.
Retry Instagram and compare the other destination's history before and after.

```sh
./check.sh
```

This lints, type checks, builds, starts the Worker on a throwaway database and runs
every test in about a minute. It needs ports 5173 and 5199 to be free. GitHub
runs the same script on every pull request and every push to main. Security headers are in
`apps/web/public/_headers`; the test says what to change when the inline script in
`index.html` does.

The `test:*` scripts run one group against `pnpm dev`. They create disposable local
records and media. The API tests use 127.0.0.1:8787, or the address in `API`, and write
sessions straight into the local D1, so they need no Google credentials. Set `D1_STATE`
if Wrangler runs with `--persist-to`. `test:web` drives Chrome on localhost:5173.
Demo identities and jobs have a separate mode in D1. A demo job never calls a
provider. Use an isolated database and bucket for any future live test.

### What the checks cover

- `pnpm lint` looks for promises nobody waits for, broken React hooks, controls that
  can't be reached or named, and code that nothing uses. The rules are in
  `.oxlintrc.json` and `knip.json`.
- `pnpm test:unit` needs no server. It fails when coverage of the API and of the
  web app's `.ts` files drops below the minimum in `package.json`. The components are
  tested in Chrome instead, which isn't counted.
- `rules.mjs` and `never-twice.mjs` try rules on many made-up inputs. A failure prints
  the smallest input that breaks the rule, with a `seed` and a `path`. Pass both as the
  second argument of `fc.assert` to run it again, and keep what you find as a test of its own.
- `never-twice.mjs` guards the most important rule: whatever the providers, the
  database or overlapping runs do, a post is never published twice, and never called
  failed when it's out.
- `app.mjs` asks every route without a session, from another site and as another
  creator. A new route fails it until it's added to the list there.
- `schema.mjs` fails when a change to the schema has no migration.
- `repo.mjs` fails when a test file isn't run by any script.
- `update.mjs` removes files that an open page names, as a deploy does. The page has to
  load again by itself, once, and keep unsaved work.
- `phone.mjs` opens the studio as an app would: with what it showed last, also without a
  connection, and with nothing left of it after signing out.
- `test:worst` also scans every screen, in both themes, for WCAG A and AA problems.

## How it opens at once

- `apps/web/sw.js` is a service worker that keeps the app's own files in the browser.
  `apps/web/offline.ts` puts their names in during the build. It never touches `/api` or
  the videos. Opening PostDrop shows the version that is there and gets a new one for the
  next time. Loading the page again gets it now. So after a deploy, the first visit can
  still show the version before.
- To turn it off, deploy an `sw.js` that deletes the caches starting with `app-` and calls
  `registration.unregister()`. Only removing the file leaves it running in browsers that
  have it.
- `shared/last.ts` keeps the accounts, posts and statistics that were shown last in
  `localStorage`, for up to 7 days or until signing out. The studio starts with them and
  asks for everything again. The privacy policy says so.
- `placement` in `wrangler.jsonc` runs the API next to the database in Singapore, since
  every request asks it at least twice. Change both together. The pages are files of
  their own, and still come from nearby.

## Deploying the demo

```sh
pnpm db:migrate:remote   # only when there are new files in apps/api/migrations/
pnpm run deploy          # type check, build and wrangler deploy
```

To let Cloudflare build on every push instead, connect the repository to `postdrop-web`
with the root directory `/`, the build command `pnpm run build` and the deploy command
`npx wrangler deploy`. Migrations stay a separate step, before the push that needs them.

Every pull request gets a preview, and Cloudflare comments its address. Add
`/?data=demo` to see the studio with made-up data; Google sign-in can't work
there. All previews share the database `postdrop-preview` and the bucket
`postdrop-media-preview`, never the live ones. After adding a migration, also run
`pnpm db:migrate:preview`.

Existing configuration to preserve and verify before any deployment

- D1 database `postdrop` — id in `wrangler.jsonc`.
- Secrets: `npx wrangler secret put <NAME>` for `BETTER_AUTH_SECRET`,
  `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and
  `R2_SECRET_ACCESS_KEY`. The Google OAuth client needs the redirect
  URI `{BETTER_AUTH_URL}/api/auth/callback/google`.
- `BETTER_AUTH_URL` / `TRUSTED_ORIGINS` are `vars` in `wrangler.jsonc`.
  If you add a custom domain, update both and deploy again.

Logs: Cloudflare dashboard → Workers & Pages → `postdrop-web` → Logs,
or `npx wrangler tail`.

## V1 verification log

Work starts from the Better Auth branch at 0540d3e. Keep the existing migration,
database and auth secret. Google is the only sign-in method since 2026-12-23. Older
password accounts have unverified emails and are not linked automatically.

### 1. Sessions
Run `pnpm dev`, then `pnpm test:accounts`. Tests create
disposable accounts in **local** D1. Check Google sign-in, reload and sign-out in the UI.
The API denies unauthenticated application routes, scopes profile edits to the
session owner and checks mutation origins. The session token stays out of /api/me.

Local result — backend typecheck and Better Auth integration passed on Wrangler
with local D1, including two users, cookie reuse and replay after sign-out.
The hosted session check is recorded above.

### 2. Drafts and private uploads
Install ffmpeg for generated fixtures. With LOCAL_UPLOAD=true and the two
local servers running, backend `pnpm test` passed with a padded 16 MiB+
two-part fixture, resume, invalid bytes, destination checks, alternate export
and owner isolation. Chrome passed signup → upload 4s MP4 → save → reload →
reopen/playable metadata → sign out, including a 375px overflow check.
Typecheck and frontend build passed.

Direct signed uploads remain unverified. For isolated live tests, configure the three
R2 values in .dev.vars.example as secrets, omit LOCAL_UPLOAD, allow
PUT from the exact web origin and expose ETag in bucket CORS. Check that part
PUTs go directly to R2, expire after 15 minutes, and resume after a reload
and same-file selection. The browser hashes chunks before transfer. Local
Wrangler uses authenticated PUTs to its R2 emulator. Validation checks size,
container and track metadata, not a full decode. Benchmark 2–3 GB with elapsed
time, memory, retries and final integrity before claiming large-file support.

#### Covers and thumbnails
Each platform has its own still image, and an account with its own text has its own too.
It is a frame of the video or an uploaded JPG, PNG or WebP. The browser turns both into a
JPEG of at most 2 MB, which `/api/images` stores next to the videos, with the same limits
and cleanup. A frame is dropped when its video is replaced. An uploaded image stays.
The button for it is on the phone preview once there's a video, and changes the image of
the platform or account shown there. The phone shows that image until the video plays. An
account with its own text also has the button next to that text.

Instagram gets a signed `cover_url`. YouTube gets the image through `thumbnails.set`,
which the upload permission covers, once processing is over, or after half an hour. The
video is out by then, so whatever goes wrong leaves the post published with a note. A
scheduled post keeps the image that was confirmed until it is updated. Neither call has
been tried against the real platforms, and YouTube may not offer custom thumbnails on
Shorts to every channel.

### 3. Publishing connections
Local typecheck, build and tests cover two demo identities, confirmation
ownership, replay, replacement, disconnect and secret omission. Start with
MODE=demo. In an isolated live environment, set the values in .dev.vars.example
and register `{BETTER_AUTH_URL}/api/connect/{instagram|youtube}/callback`
for each provider. Use Google offline upload plus read-only access for channel and processing
checks. Tokens are encrypted with a separate AES-GCM key. Keep that key stable.
Disconnecting YouTube also ends the access at Google (see below). Instagram has to be
removed in the Meta business settings, under Connected apps.
Google refreshes on use. Only
`invalid_grant`, a 401 or missing permissions count as lost access there. A wrong
client secret, a disabled API or a used-up quota is PostDrop's own problem, so it is
logged as `google` and no channel has to reconnect. `youtube.mjs` tests this with
answers in the form Google really gave to invalid tokens on 2026-12-29.

Instagram uses the Instagram API with
[Unified login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started),
the only kind Meta offers new apps. The permissions aren't in the code. They belong to
the configuration that `IG_CONFIG_ID` names in the Meta dashboard, and need
`instagram_basic`, `instagram_content_publish` and `instagram_manage_insights`. Meta adds
`instagram_manage_messages` by itself, and PostDrop doesn't use it. The configuration's
token never expires, so nothing renews it. If one is set to expire, its account asks to
be reconnected. `IG_CLIENT_SECRET` is the Meta app's secret, not an Instagram one, and
Instagram stays "coming soon" until it is set. One sign-in can share several accounts,
and each is confirmed by itself. All of this has only run against mocks.

Unverified gates — confirm exact professional handle and owned channel with
app testers, reject personal Instagram accounts and denied scopes, revoke and
reconnect. Confirm Meta App Review/Advanced Access and Google consent screen,
verification and YouTube API audit requirements before public access.

### 4. Publish now
Local build, typecheck and seven tests passed including duplicate submissions,
per-destination validation and mocked lost responses. Jobs freeze the confirmed
metadata, asset and provider identity. Instagram records publish intent before
sending. YouTube encrypts its resumable session and probes before sending more.
Unknown outcomes require manual investigation. No social upload was performed.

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
changes a confirmed schedule. Use Update scheduled post to replace its snapshot.

When a draft goes to other accounts than those it's scheduled for, **Update schedule** under
Publishing brings the two together. An account that was chosen takes over from one that no
longer is, first within its platform, and keeps its time. `PATCH /api/jobs/:id` with the
action `switch` does this in one transaction, so a post is never scheduled for both accounts
or for neither. It's refused once publishing started, or when the other account already has
this post. Accounts left without a successor are canceled. Until then the composer, Calendar
and Scheduled say that the post still goes to the old account (`dropped` in `GET /api/jobs`).
Accounts the studio doesn't show are left alone.

### 6. Dashboard and recovery

The final local run passed 18 backend checks, backend typecheck, frontend
build, a desktop and 375px Chrome flow, fresh D1 migrations 0000–0005 and
Wrangler dry runs for both Workers. The browser interrupted part 2, reloaded,
reselected the same video and sent parts 1, 2, 2. It reopened the draft,
confirmed both demo identities, simulated failure, retried and signed out.
The API test compared the successful job before and after the sibling retry.

The dashboard shows each destination independently. A failed job can use a
replacement export from the composer. A disconnected job resumes its original
snapshot and checkpoint after the original identity returns. An unknown outcome can
only be checked again, which never publishes a second time.
Attempts contain status, time, version, job ID and fixed messages only.

Cleanup runs with the five-minute recovery sweep. It expires pending OAuth
grants after ten minutes and reserves up to ten unreferenced assets older
than 24 hours per run. It keeps every draft reference and every job reference
except published and canceled ones. Removed files leave a database record
for history. Configure a bucket lifecycle rule for incomplete multipart
uploads that never reached D1, with a window longer than the resume period.
The reservation query passed a SQLite fixture. Hosted cron and actual
deletion in R2 have not been exercised.

#### Review on 2026-12-23
All backend tests and the Chrome demo passed locally after these fixes. OAuth requests used a redirect mode the Workers
runtime rejects, so live connections could not have worked. Canceled
destinations can be scheduled again. The recovery sweep restarts crashed
workflows and overdue jobs with no progress for ten minutes. Provider error
bodies now separate expired grants, rate limits and YouTube quota. Live
provider behavior is still verified only against mocks.

#### Published drafts
A draft leaves Drafts once every account it goes to has published it. A platform that's
ticked but has no account chosen isn't waited for. It returns when
it's changed afterwards or goes to another account, and says where it was already
published. Saving one without changes says that it's in History. `GET /api/posts` works
this out from the published jobs. The row and its files stay until the draft is
deleted, which History offers once Drafts no longer lists it.

#### Draft deletion and policies
`DELETE /api/posts/:id` hides a draft, erases its text and removes its video and covers
from R2. It is refused while a destination is scheduled, uploading or processing.
Publishing history stays. Migration 0006 must be applied before this code is
deployed. The privacy policy and terms live in `apps/web/src/legal/policy.ts` and are part of
every build, as files of their own (see **Changelog and guides**). Sign-in, the connections page and the account page link to them, and signing
in means agreeing to them.

Who runs the site is set where it is built, as environment variables or in a `.env` file
in the top folder: `VITE_OPERATOR_NAME` (legal name), `VITE_OPERATOR_CONTACT` (public
email) and `VITE_OPERATOR_COUNTRY` (whose law applies). The pages say which of them are
missing. **All three are still missing, and YouTube requires the contact.** Set them, and
have the text reviewed, before anyone else connects a real account.

#### Changelog and guides
`/changelog`, `/guides/*`, `/privacy` and `/terms` are whole HTML files, which `apps/web/pages.ts`
writes during the build, along with `sitemap.xml`. They need no JavaScript, so search engines
read them as they are.

To add to the changelog, put an entry first in `apps/web/src/pages/changelog.ts`. Once a week is
plenty: group what people would notice and leave out the rest. Say nothing that isn't live for
everyone. Screenshots come from the made-up data (`/?data=demo` in development), never from a
real account. Each needs four, in `apps/web/public/changelog/`, so that it fits the reader's theme
and screen: `<name>-light.webp` and `<name>-dark.webp` at 1800 × 1125, and the same of the phone
layout as `<name>-light-phone.webp` and `<name>-dark-phone.webp` at 780 × 1280. Guides are in `guides.ts` next to it. New ones also go in `llms.txt`.

#### Search engines and AI assistants
ChatGPT, Claude and Perplexity find the site with crawlers of their own, and `robots.txt` lets all of
them in. Its `Content-Signal` line also allows training; change `ai-train` to `no` to stop that.
An address that isn't a page gets a real 404, and `_headers` keeps the copies of the site at
workers.dev out of search results. A new page of the app has to be added to `shown` in
`apps/api/src/index.ts`, or it gets that 404 too.

After a deploy that adds or changes a page, run `pnpm indexnow`. It tells Bing and the other search
engines in IndexNow right away. Google doesn't take part: use Search Console for it.

#### Account deletion and YouTube retention
`DELETE /api/users/:id` erases the signed-in creator's records, sessions and R2
objects. It is refused while a post is uploading or processing, and a failed
attempt can be repeated. In live mode the cron refreshes each YouTube channel
weekly, drops connections unconfirmed for 21 days, and erases channel and video
identifiers from history 6 days after a disconnect. These rules have only run
against a mocked YouTube. Apply migration 0007 before deploying this code.

Disconnecting a live YouTube channel, and deleting an account, also ends the consent at
Google (`revoke.ts`). The transaction that deletes the connection moves its encrypted
token to `revocations`. Google is asked right away, then by the cron every five minutes
until it confirms, for 6 days at most. Google ends a consent for its whole account and
all of the project's OAuth clients. So:

- The creator's other channels must renew their access next. Those that lost it ask to be
  reconnected, and the rest go on.
- YouTube can't be connected while an earlier ending is open, since finishing that would
  end the new consent too.
- Signing in with the same Google account may ask for permission again.

Canceling a new connection before confirming it only deletes its tokens here, because
ending that consent could take a connected channel with it.

A job's checkpoint is cleared when it is published or fails. The cron clears older ones,
forgets videos that are gone from YouTube, and drops upload sessions left unresolved for
28 days. Jobs that are scheduled, uploading or processing are never touched. Apply
migration 0011 before deploying this code.

#### Worst-case data
`pnpm dev`, then `/?data=worst`, fills the studio with long names, missing
fields and every status, with a switch for the other sets. It needs no backend and is left
out of the live site. `pnpm test:worst` opens every screen and dialog with it and is part of `check.sh`.

#### Several accounts per platform
A creator can connect any number of Instagram accounts and YouTube channels. A
draft lists the ones it posts to in `channels`, each with optional text of its
own; the platform's shared text covers the rest. An only account is implied, and
written down when the draft is saved. Each account gets its own job, with one job
per draft and account enforced by a partial unique index. Jobs freeze the text
their account receives. Reconnecting an account keeps its ID, so drafts still
point at it; disconnecting deletes it, so drafts ask to choose again. Signing in
as a different account while reconnecting offers to add that one instead. Google's
default allowance is 100 video uploads a day for the whole app, across all
creators and channels. Apply migration 0008 before deploying this code. Real
sign-ins with several accounts have only run against mocks.

Connecting YouTube also asks Google for the account's email address (`openid email`), so
Connected accounts can say which Google account each channel uses. Channels connected
before this ask to be reconnected to show it. Brand Accounts have no real address, and
Instagram doesn't share one. An account's ID is only shown when nothing else tells it
apart. Hide email in the profile menu covers these too. Apply migration 0013 before deploying this code.

Connected accounts and Analytics show each account's profile picture, with the permissions it
has anyway. `/api/pictures` asks for the link once a day, since Instagram's stop working, and
keeps it in `account_insights`. Without one, the first letter of the name shows instead.
This has only run against mocks.

#### Choosing which accounts to see
With two or more accounts, a menu at the top of the sidebar shows all of them, one
platform, one account or any mix, such as one creator's Instagram and YouTube. Every page
follows it: a new post goes only to the accounts shown, and the calendar, lists, analytics
and connections leave the others out. The rules are in `studio/scope.ts`.

- It's a way of looking, not a permission. Nothing on the server changes, and choosing
  other accounts never changes a draft or a scheduled post. Moving, updating or canceling
  a scheduled post leaves hidden accounts alone.
- A new post keeps what was switched off or picked for an account, also while others are
  shown. Saving it writes down only where it goes at that moment.
- A saved draft that also goes to a hidden account says so and keeps that account, but
  only sends there when it's ticked.
- The menu's button gets a dot when a hidden account needs attention. Posts whose account
  was disconnected appear under All accounts and under the whole platform.
- Choosing a name shows only that account, and a tick adds or takes one out. The menu stays
  open for both, until a press beside it, Escape or, on touch screens, Done.
- Each tab keeps its own choice, and a new tab starts with the last one. A newly connected
  account joins what's shown.
- With more than 500 posts, `GET /api/jobs?in=` asks for those of the platforms and
  account IDs it lists.

#### Chat
Chat comes before Create. A creator adds a video, says where and when it should go out, and
gets a card with the plan: accounts, times, text and labels. The card can be edited by hand
or by saying more, and nothing is saved or sent before it's confirmed. Confirming saves an
ordinary draft and uses the same `/api/jobs` as Create, so every limit and check there holds.

- `POST /api/chat` (`assistant/chat.ts`) uses the Vercel AI SDK with OpenAI. The model has
  three tools: show a plan, save a memory, forget one. None of them publishes. `plan.ts`
  checks each plan, and tells the model why one can't be, such as a time that has passed.
- Times are written by the creator's clock, without a zone, until the browser turns them
  into a moment. Accounts are called `a1`, `a2` there, so their IDs never leave PostDrop.
- The conversation lives in the page only, and a refresh starts over. Each message sends its
  words again with the plan as it is on the card.
- **Memory** is a list of up to 50 short preferences per creator, in `memories`. All of them
  go along with every message. What a message says wins over them.
- It needs `npx wrangler secret put OPENAI_API_KEY`. Without it, Chat says it isn't set up.
  `OPENAI_MODEL` picks another model than `gpt-6-luna`. A creator can send 100 messages a
  day, and everyone together 5,000 (`assistant_days`, by UTC day).
- PostDrop can't publish to LinkedIn or other platforms, and the assistant says so.

Apply migration 0018 before deploying this code.

#### Calendar
The calendar shows a week or a month of posts, and on a phone a list of days. A post
to several accounts is one entry. Dragging it, or Change time in its details, moves
every account shown that is still waiting; `PATCH /api/jobs/:id` with the action `move`
keeps the text, cover and video that were confirmed. Choosing a free time opens a draft or a
new post with that time filled in. Times are in the browser's time zone. The studio
follows the latest 500 posts, and the calendar asks for the weeks it shows when there
are more.

#### Analytics
One account at a time, under `/api/analytics/:account` (`insights.ts`). `instagram.ts` and
`youtube.ts` ask the platforms, through `ask.ts`.

| Route | What it has | Kept for |
| --- | --- | --- |
| `?days=1`, `7`, `30` or `90` | Totals, days, and where views come from | 15 minutes, a single day 5 |
| `/posts?days=` | Posts of the period and everything since. `older=` asks for more | 15 minutes, older ones an hour |
| `/latest` | The newest posts and what the account has right now | 2 minutes |
| `/posts/:post` | Everything about one post, and how it grew | 5 minutes |
| `/audience` | Instagram: who follows, was reached and interacted, and when followers are online | 6 hours |
| `/stories` | Instagram: stories that are up, and those that ended in the last three weeks | 4 minutes |
| `/days?days=` | Instagram: views and interactions of each day, 30 days per request | 15 minutes |

The page asks again by itself while somebody looks at it, and **Refresh** (`fresh=1`) at most
once a minute. Answers are in `account_insights` and deleted after a week or with the account.
If a refresh fails, the older numbers are shown with their time, the reason and what helps. If
another period can't be loaded, the page keeps the one it has and says which that is. The
demo makes its numbers up (`sample.ts`) and says so.

- **New posts show up at once.** YouTube's reports take two to three days, so a new video has
  its views, likes and comments from the video itself, and says that the rest is on its way.
  Planned uploads are on the channel's list too, so up to 100 are looked at for the newest five.
  Instagram's list goes up to now, although its days end yesterday.
- **How a post grows** isn't something the platforms tell. `track.ts` runs with the cron and
  writes down views, likes and comments of what was published here: at most every half an hour
  for two days, then every six hours until it's a week old. It makes six calls per run, so with
  many posts it takes longer. Other posts are written down whenever somebody looks.
  `post_readings` keeps that for 28 days.
- **Stories** lose their numbers on Instagram after a day. `stories.ts` keeps the last ones
  that were read. It also runs with the cron, one account per run and each every three hours,
  for accounts whose statistics somebody looked at in the last week. It reads five at a time,
  unread ones first, and goes on in the next run while some are unread.
- **Long lists.** Instagram's posts come 30 at a time, since each takes a call. The page gets
  up to 120 by itself, so that what did best and the best times aren't about a few. Where
  there are more, it says which posts these are.
- **Posts of others** that an Instagram account is a collaborator on are shown with whose they
  are, up to 150 of them. Instagram gives only their counts, and views include ads, so nothing
  is compared with them. Meta names `instagram_basic` for it. If it's refused, they're left out.
- **Limits.** One request makes at most 47 calls (`ask.ts`), since Cloudflare's free plan
  allows 50, and six at a time. After three that never came, it stops waiting for more. When
  PostDrop's share of YouTube's allowance is used up, videos known from one of the lists still
  get their counts and reports, which don't take any of it. The cron's tasks share 50 as well.
  When a platform says that it's too much, that account rests for 15 minutes.
- **One call that fails never hides the rest.** Each page only needs one thing, such as the
  totals of the period or the list of posts. Everything else goes through `ask.optional`. What a
  platform refuses is left out. After an outage, the last known numbers stand in for up to a day,
  `missing` names those parts, the page says so and tries again after five minutes.
- **Error 1 from Instagram**, "An unknown error has occurred", is what it answers when it's out
  of order, and also when it doesn't have a number. PostDrop tries once more, then asks in
  another way. If neither works, `missing` names the part (`ask.doubts`). What Instagram sent
  before stands in for it, as after an outage. Where there's nothing from before, the page says
  that Instagram may not have it for this account, and asks again after 15 minutes.
- **The last 24 hours** (`days=1`) are only there for Instagram, and run up to now. It can take
  48 hours to count everything, so they have no earlier period and say that they're still
  updating. YouTube has no such numbers, so it's refused there. Meta doesn't say whether it
  rounds these times to whole days. **Compare them with the Instagram app.**
- **Instagram's days** can take up to 48 hours to be counted. A day's views and interactions are
  read again every hour until what's kept was read two days after it ended. One without views is
  tried again once a day.
- **An empty answer** is how Instagram says that there's nothing, but also that it can't tell
  right now. So whole days that had numbers a moment ago keep them (`ask.empty`), and the page
  says that something is older. Where there were none, it's an account without numbers. The
  audience of one with 100 followers or more is asked for again after 15 minutes.
- **90 days are three questions** to Instagram, and it has nothing from before an account was a
  professional one. All sums leave such a window out, `without` has its days, and the page
  names them. If the same days had more before, those totals stay for up to a day. A breakdown
  that lacks a window with totals isn't shown, since a sum of the others would be wrong, unless
  that window's own total is zero. **Look at 90 days of an account that became professional
  lately**: Meta doesn't say whether it answers with nothing, a refusal or error 1.
- **Counting changes.** `recounts.ts` has the days since which Instagram counts interactions and
  YouTube counts views in another way. The page explains each while such a day is part of what is
  compared. Meta says that asking about the same days now gives other interactions than before,
  so the two periods it compares are counted the same way.
- Reading statistics is an optional permission. Accounts connected before it existed
  keep publishing, and ask to be reconnected in Analytics.
- YouTube's developer policies (III.E.4) don't allow adding channels together or
  working out new numbers from theirs. PostDrop shows YouTube's own numbers, with the
  earlier period next to them. Subscribers come rounded to three figures, and a channel that
  hides them still sees its own. Percent changes, engagement and best times are only
  worked out for Instagram.
- Instagram counts reach for up to 30 days at a time, and the same person can be in
  two of those, so 90 days has no total reach. Who saw the posts is told in views instead. It
  keeps numbers for 90 days, so those have no earlier period either. Who follows and when
  they're online need 100 followers. In autumn, 30 days are an hour longer than Instagram
  takes, so the last hour is missing from that period's totals, though not from its days.
- Meta calls `reels_skip_rate` a percentage, so it's shown as one. **Compare it with the
  Instagram app.**
- Both platforms count days in Pacific time. YouTube's period ends with the last day its
  reports have.
- Instagram doesn't say which time zone the hours of `online_followers` are in. They're taken
  for Pacific time, and the page says so. **Compare them with the Instagram app.**
- A call that fails is tried once more. An outage is never kept as missing numbers.

Before live use, add `instagram_manage_insights` to the Meta app's configuration (App
Review for other people's accounts), and enable the YouTube Analytics API and add
`yt-analytics.readonly` to the Google consent screen. Apply migrations 0010 and 0016
**before** deploying this code.

#### YouTube: more numbers, and changes after posting
A channel also shows engaged views, Shorts next to long videos, what people searched for, and
how many viewers subscribe. **Details** on a video shows which moments people keep watching
and how its thumbnail does.

- Google only gives thumbnail numbers as daily files. `reach.ts` orders them per channel, and
  the cron looks for new ones every six hours. Counting starts with the order, the first file
  takes about two days, and days are kept for 28 days in `reach_days`. Each is shown as
  YouTube reports it and never added up.
- Google doesn't say whether the click rate in those files is a fraction or a percentage.
  `parse` takes a file for percentages when any rate in it is above 1. **Compare the first
  real file with YouTube Studio.**

Two permissions are optional. Connecting asks for neither, and **Continue to Google** in
Analytics asks for one where it's needed. What Google granted is in `extras` of the account.

| Permission | Scope | For |
| --- | --- | --- |
| `manage` | `youtube.force-ssl` | Comments, title, description, tags, playlists and captions (`videos.ts`) |
| `revenue` | `yt-analytics-monetary.readonly` | Estimated revenue and how ads did, for channels in the Partner Program |

- Every change first checks that the video belongs to the channel. A change whose answer is
  unclear is never sent again by itself; the creator is told to look on YouTube.
- Changes share the 10,000 quota units a day that publishing needs too. `quota.ts` stops at
  5,000 for all creators and 1,500 for each. Most changes take 50 and captions take 400.
  Reading takes 1, and so do statistics and profile pictures. Units of a deleted account stay
  in the day's total.
- Shorts can also carry the paid promotion label and name a brand partner.
- Links to Shorts use `/shorts/`, so phones open the Shorts player. Migration 0015 corrects
  the links saved before that. Apply it right after deploying.

Before live use, enable the YouTube Reporting API in the Google Cloud project, and add both
scopes to the consent screen and its verification. Apply migration 0014 before deploying this
code. All of this has only run against mocks.

#### Post options
Instagram Reels can start as a trial, stay out of the feed, invite up to three
collaborators and carry the AI label. YouTube Shorts can have tags and the label for
altered or synthetic content. An account with its own text has its own options.
These have only run against mocked providers too.

#### Limits, recovery and unsaved work
A creator can start 50 Instagram and 20 YouTube posts a day (`daily` in `jobs.ts`). In
live mode all creators together share 100 YouTube uploads a day, Google's default for a
project. Set `YT_DAILY_UPLOADS` when Google grants another number. An Instagram account
gets 50 posts in any 24 hours; Meta's pages say 50 in one place and 100 in another. YouTube
days are Pacific, as Google counts them, and Instagram's per-creator days are UTC. The
statement that saves a post checks all of these, so requests at the same time can't share
the last place. Google counts every request that starts an upload, even a refused one, so live
mode also counts those in `youtube_uploads`: each takes one of the day's uploads right
before it is sent, retries included, and never gives it back. Continuing an upload, checking
on it and demo posts take none. During an outage one post starts its upload at most three
times (`startTries` in `providers.ts`), after two and then ten minutes, or later if YouTube's
`Retry-After` says so. If that asks for more than an hour, it stops right away. The count and
the next time are in the job's checkpoint, so a restarted Workflow keeps to both. The post
then fails and says that nothing was posted, and a retry by its creator gets three new tries. Once the day is used up, a due post fails without
starting an upload, and can be retried after midnight Pacific time. The cron deletes counts
older than a week. Apply migration 0012 before deploying this code. A creator can
make 60 changes a minute (`LIMITER` in `wrangler.jsonc`). The same limit applies to sign-in
requests from one network, since Better Auth's own is off on Workers. After 30 failed YouTube
posts in a day (`failures` in `jobs.ts`), a creator has to wait for the next one, because each
retry takes one of the shared uploads. **Check again** stops after 60 YouTube posts that needed
attention in a day (`rechecks`). Requests other than images and video parts can have up to
2 MB, sign-in requests 4 KB, and profile photos 64 KB. Problems are logged as JSON with a `where` field; `report` removes addresses and anything token-like.

A job that needs attention has a `fix`: `reconnect` or `resume`. Both continue from
its checkpoint. A job becomes `failed`, and so can start over, only while the
provider can't have the video. Instagram is asked about a Reel once a minute, five times
at most, as Meta recommends. One that isn't ready then waits for **Check again**, which
continues with the same container. Its answer to a publish call is awaited for five
minutes. A provider's `Retry-After` is respected for up to an hour. Large YouTube videos move 32 MB per step, and only steps without
progress count towards the time limit. A YouTube video is looked at after a few seconds, then
less and less often, up to every five minutes (`rest` in `providers.ts`), for about two and a
half hours. Each look takes one of the 10,000 quota units that all creators share in a day,
and a thumbnail takes 50. With the quota used up, it's looked at once an hour. An upload that
YouTube forgot starts over by itself, but only while no run has sent its end. Instagram access is extended by the cron
during its last 30 days.

The composer keeps unsaved work in the tab's session storage. Saving sends the
version the edit started from, so a draft changed elsewhere is never overwritten.
Apply migration 0009 before deploying this code. Provider behavior is still only
verified against mocks, as is the signed size of direct uploads against real R2.

#### Video rules
The facts about a video are stored when it is uploaded, and judged by `video.ts` whenever
they are used: when a draft opens, when a post is confirmed and before it starts. Facts
from an older version are measured again first. Instagram gets at most 300,000,000 bytes,
H.264 or HEVC, 4:2:0, progressive, 25 Mbps on average, and AAC in mono or stereo at 48 kHz
or less. YouTube can use a larger original while Instagram gets its own export.

An index at the end of the file only leads to a note, since cameras write files that way.
Left to Meta: edit lists, closed GOPs, peak bitrate and the 128 kbps for sound.

#### YouTube visibility
Once a video is processed, the visibility YouTube reports is compared with the one that was
chosen. If they differ, the post needs attention, names both and links to the video.
**Check again** only looks, so it can't upload a second copy. Whether YouTube
treats a video as a Short can't be read from its API.

#### Release evidence and outstanding checks

| Area | Passed locally | Still required |
| --- | --- | --- |
| Identity | Better Auth Google sign-in against a mocked Google, sessions with local D1, mock professional and channel identities | No real Instagram or YouTube account type has passed. Verify Creator/Business tester and owned YouTube channel, revocation and consent. |
| Video | Generated 180×320 H.264 MP4 clips of 2 and 4 seconds and a padded two-part file just over 16 MiB | Direct signed R2 PUT and GET, CORS, expiry, realistic 2–3 GB benchmark, MOV and HEVC exports |
| Delivery | Local Workflows, fixture OAuth and HTTP responses, offline URL signatures, mock replay and independent retry | Explicit permission for a designated Instagram test and a private YouTube test, real links, Shorts placement, revoked grants, lost responses and two scheduled times with browsers closed |
| Hosting | Hosted demo verified above | Hosted cross-user isolation, missed dispatch, cleanup, quotas and workflow timing |
| Approvals | No public-launch approvals verified | Confirm applicable Meta review and Advanced Access, Google consent and OAuth verification, and YouTube upload audit restrictions |

The 4 GiB request ceiling is a validation bound, not a measured capability.
Keep public launch blocked until both providers pass. Review the
[R2 multipart guidance](https://developers.cloudflare.com/r2/objects/upload-objects/),
[R2 signing guide](https://developers.cloudflare.com/r2/api/s3/presigned-urls/),
[Meta publishing collection](https://www.postman.com/meta/instagram/overview)
and [YouTube insert requirements](https://developers.google.com/youtube/v3/docs/videos/insert)
when preparing a live test.
