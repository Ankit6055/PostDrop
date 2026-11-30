import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import { getAuth, parseOrigins, type AuthSession } from './lib/auth'

type AppEnv = {
  Bindings: CloudflareBindings
  Variables: {
    user: AuthSession['user'] | null
    session: AuthSession['session'] | null
  }
}

const app = new Hono<AppEnv>()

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

// Better Auth handles everything under /api/auth/* (sign-up, sign-in, sign-out, get-session, ...).
// Registered before the session middleware so auth requests skip the extra lookup.
app.on(['GET', 'POST'], '/api/auth/*', (c) => getAuth(c.env).handler(c.req.raw))

// Resolve the session (if any) for every request and expose it on the context.
app.use('*', async (c, next) => {
  const result = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers })
  c.set('user', result?.user ?? null)
  c.set('session', result?.session ?? null)
  await next()
})

// Use on routes that require a signed-in user.
const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('user')) {
    throw new HTTPException(401, { message: 'Unauthorized' })
  }
  await next()
})

app.get('/', (c) => {
  return c.text('Hello Hono!')
})

app.get('/api/me', requireAuth, (c) => {
  return c.json({ user: c.get('user'), session: c.get('session') })
})

export default app
