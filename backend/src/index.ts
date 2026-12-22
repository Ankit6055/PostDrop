import { cleanup } from './cleanup'
import { Hono } from 'hono'
import { ZodError } from 'zod'
import { cors } from 'hono/cors'
import { user } from './db/schema'
import { eq } from 'drizzle-orm'
import { createDb } from './db'
import { getAuth, parseOrigins, type AuthSession } from './lib/auth'
import { HTTPException } from 'hono/http-exception'
import { mediaRoutes } from './media'
import { accountRoutes } from './accounts'
import { jobRoutes } from './jobs'
import { recover } from './dispatch'
import { retain } from './retention'
import { removeUser } from './remove'

export type AppEnv = {
  Bindings: CloudflareBindings
  Variables: {
    user: AuthSession['user']
    session: AuthSession['session']
  }
}

const app = new Hono<AppEnv>()
app.onError((e, c) =>
  e instanceof HTTPException
    ? c.json({ error: e.message }, e.status)
    : e instanceof ZodError
      ? c.json({ error: 'Check your input and try again' }, 400)
      : c.json({ error: 'Request interrupted. Please retry.' }, 500),
)

// CORS must be registered before the auth routes. Credentials require an
// explicit origin list (no "*").
app.use('/api/*', (c, next) =>
  cors({
    origin: parseOrigins(c.env.TRUSTED_ORIGINS),
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    exposeHeaders: ['Content-Length'],
    maxAge: 600,
    credentials: true,
  })(c, next),
)

// Better Auth handles everything under /api/auth/* (Google sign-in and callback, sign-out, get-session, ...).
// Registered before the session middleware so auth requests skip the extra lookup.
app.on(['GET', 'POST'], '/api/auth/*', (c) => getAuth(c.env).handler(c.req.raw))

// Deny by default. Only explicitly public handlers belong above this boundary.
app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  if (
    c.req.method !== 'GET' &&
    !parseOrigins(c.env.TRUSTED_ORIGINS).includes(c.req.header('Origin') ?? '')
  ) {
    return c.json({ error: 'Invalid origin' }, 403)
  }
  const result = await getAuth(c.env).api.getSession({
    headers: c.req.raw.headers,
  })
  if (!result) return c.json({ error: 'Sign in again' }, 401)
  c.set('user', result.user)
  c.set('session', result.session)
  await next()
})

app.get('/api/me', (c) => c.json({ user: c.var.user }))

app.get('/api/users/:id', (c) =>
  c.req.param('id') === c.var.user.id
    ? c.json({ user: c.var.user })
    : c.json({ error: 'Not found' }, 404),
)

app.patch('/api/users/:id', async (c) => {
  if (c.req.param('id') !== c.var.user.id)
    return c.json({ error: 'Not found' }, 404)
  const name = (await c.req.json().catch(() => null))?.name
  if (typeof name !== 'string' || !name.trim() || name.length > 100)
    return c.json({ error: 'Enter a name of up to 100 characters' }, 400)
  await createDb(c.env.DB)
    .update(user)
    .set({ name: name.trim() })
    .where(eq(user.id, c.var.user.id))
  return c.json({ name: name.trim() })
})

app.delete('/api/users/:id', async (c) => {
  if (c.req.param('id') !== c.var.user.id)
    return c.json({ error: 'Not found' }, 404)
  await removeUser(c.env, c.var.user.id)
  return c.json({ ok: true })
})

mediaRoutes(app)
accountRoutes(app)
jobRoutes(app)
export { PublishWorkflow } from './workflow'
export default {
  fetch: app.fetch,
  scheduled: async (_event: ScheduledController, e: CloudflareBindings) => {
    await recover(e)
    await cleanup(e)
    await retain(e)
  },
}
