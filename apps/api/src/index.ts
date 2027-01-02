import { cleanup } from './media/cleanup'
import { Hono, type Context } from 'hono'
import { ZodError } from 'zod'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { getAuth, originSet, type AuthSession } from './lib/auth'
import { HTTPException } from 'hono/http-exception'
import { mediaRoutes } from './media/media'
import { imageRoutes } from './media/images'
import { accountRoutes } from './accounts/accounts'
import { pictureRoutes } from './accounts/pictures'
import { insightRoutes } from './insights/insights'
import { collect } from './insights/reach'
import { gather } from './insights/stories'
import { track } from './insights/track'
import { videoRoutes } from './videos/videos'
import { draftRoutes } from './publishing/drafts'
import { chatRoutes } from './assistant/chat'
import { memoryRoutes } from './assistant/memories'
import { jobRoutes } from './publishing/jobs'
import { recover } from './publishing/dispatch'
import { retain } from './accounts/retention'
import { revoke } from './accounts/revoke'
import { removeUser } from './accounts/remove'
import { network, Refusal, report } from './shared'

export type AppEnv = {
  Bindings: CloudflareBindings
  Variables: {
    user: AuthSession['user']
    session: AuthSession['session']
  }
}

const app = new Hono<AppEnv>()
app.onError((e, c) => {
  if (e instanceof Refusal)
    return c.json({ error: e.message, code: e.code }, e.status)
  if (e instanceof HTTPException) return c.json({ error: e.message }, e.status)
  if (e instanceof ZodError)
    return c.json({ error: 'Check your input and try again' }, 400)
  report('request', e, { method: c.req.method, path: c.req.path })
  return c.json({ error: 'Something went wrong on our side. Try again in a moment.' }, 500)
})

// CORS must be registered before the auth routes. Credentials require an
// explicit origin list (no "*").
const apiCors = cors({
  origin: (origin, c: Context<AppEnv>) =>
    originSet(c.env.TRUSTED_ORIGINS).has(origin) ? origin : null,
  allowHeaders: ['Content-Type', 'Authorization'],
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  exposeHeaders: ['Content-Length'],
  maxAge: 600,
  credentials: true,
})
app.use('/api/*', apiCors)

// Longer than any draft or captions. Images and parts of a video are larger, and
// their routes check the size themselves.
const upTo = (maxSize: number) =>
  bodyLimit({
    maxSize,
    onError: (c) => c.json({ error: 'This is too long. Shorten it, then try again.' }, 413),
  })
const tooLong = upTo(2 * 1024 ** 2)
const skipBodyLimit = /^\/api\/(auth\/|images$|uploads\/[^/]+\/local\/)/
const callbackRoute = /^\/api\/connect\/\w+\/callback$/
app.use('/api/*', (c, next) =>
  c.req.method === 'GET' || skipBodyLimit.test(c.req.path)
    ? next()
    : tooLong(c, next),
)

// Nobody is signed in here yet, and starting to sign in stores what was sent.
// Only a profile photo is longer, which takes a session and replaces the last.
const [brief, photo] = [upTo(4096), upTo(65536)]
app.use('/api/auth/*', (c, next) =>
  (c.req.path === '/api/auth/update-user' ? photo : brief)(c, next),
)
app.use('/api/auth/*', async (c, next) => {
  if (
    c.env.LIMITER &&
    c.req.method !== 'GET' &&
    !(
      await c.env.LIMITER.limit({
        key: 'auth ' + network(c.req.header('cf-connecting-ip')),
      })
    ).success
  )
    return c.json(
      { message: 'Too many attempts. Wait a minute, then try again.' },
      429,
    )
  await next()
})

// Better Auth handles everything under /api/auth/* (Google sign-in and callback, sign-out, get-session, ...).
// Registered before the session middleware so auth requests skip the extra lookup.
app.on(['GET', 'POST'], '/api/auth/*', (c) => getAuth(c.env).handler(c.req.raw))

// Deny by default. Only explicitly public handlers belong above this boundary.
app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  if (
    c.req.method !== 'GET' &&
    !originSet(c.env.TRUSTED_ORIGINS).has(c.req.header('Origin') ?? '')
  ) {
    return c.json({ error: 'Invalid origin' }, 403)
  }
  const result = await getAuth(c.env).api.getSession({
    headers: c.req.raw.headers,
  })
  if (!result)
    // A provider sends the browser here, so an error has to be a page.
    return callbackRoute.test(c.req.path)
      ? c.redirect('/sign-in?error=session_ended')
      : c.json({ error: 'Sign in again' }, 401)
  // Parts of one video need many calls, and only an accepted upload has any.
  if (
    c.env.LIMITER &&
    c.req.method !== 'GET' &&
    !(c.req.path.startsWith('/api/uploads/') && c.req.path.length > 13) &&
    !(await c.env.LIMITER.limit({ key: result.user.id })).success
  )
    return c.json(
      { error: 'Too many requests. Wait a minute, then try again.' },
      429,
    )
  c.set('user', result.user)
  c.set('session', result.session)
  await next()
})

app.get('/api/me', (c) => c.json({ user: c.var.user }))

app.delete('/api/users/:id', async (c) => {
  if (c.req.param('id') !== c.var.user.id)
    return c.json({ error: 'Not found' }, 404)
  await removeUser(c.env, c.var.user.id)
  return c.json({ ok: true })
})

mediaRoutes(app)
imageRoutes(app)
accountRoutes(app)
pictureRoutes(app)
draftRoutes(app)
jobRoutes(app)
memoryRoutes(app)
chatRoutes(app)
insightRoutes(app)
videoRoutes(app)

// The pages of the app are the same file, and the address says what it shows.
// Any other address is a real 404, or search engines would take each one for a
// copy of the home page. A file that is gone gets no page at all: as a script it
// can't run, and a browser that keeps it shows nothing, even after a refresh.
const file = /^\/api\/|\.[^/]*$/
const shown = /^\/(home|sign-in|sign-up)?\/?$/
app.get('*', async (c) => {
  if (file.test(c.req.path))
    return c.text('Not found', 404, { 'Cache-Control': 'no-store' })
  if (shown.test(c.req.path))
    return c.env.ASSETS.fetch(new Request(new URL('/', c.req.url), c.req.raw))
  // Without the request's own headers, which could get a 304 and no page.
  const page = await c.env.ASSETS.fetch(new URL('/404', c.req.url))
  const headers = new Headers(page.headers)
  headers.delete('ETag')
  headers.set('Cache-Control', 'no-store')
  return new Response(page.body, { status: 404, headers })
})

export { PublishWorkflow } from './publishing/workflow'
export default {
  fetch: app.fetch,
  scheduled: async (_event: ScheduledController, e: CloudflareBindings) => {
    // One failing task must not hold back the others.
    const run = (
      name: string,
      task: (env: CloudflareBindings) => Promise<unknown>,
    ) => task(e).catch((error) => report(name, error))
    await Promise.all([
      run('recover', recover),
      run('cleanup', cleanup),
      run('revoke', revoke).then(() => run('retain', retain)),
      run('track', track),
      run('gather', gather),
      run('collect', collect),
    ])
  },
}
