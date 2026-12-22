import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createAuth } from '../src/lib/auth.ts'

// The smallest D1 surface Drizzle needs, over the real migrations.
function database() {
  const db = new DatabaseSync(':memory:')
  const folder = new URL('../drizzle/', import.meta.url)
  for (const f of readdirSync(folder).sort())
    if (f.endsWith('.sql')) db.exec(readFileSync(new URL(f, folder), 'utf8'))
  const statement = (sql, args = []) => ({
    bind: (...next) => statement(sql, next),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: db.prepare(sql).run(...args) }),
    raw: async () => {
      const s = db.prepare(sql)
      s.setReturnArrays(true)
      return s.all(...args)
    },
  })
  return { db, DB: { prepare: (sql) => statement(sql) } }
}
const origin = 'https://example.org'
function setup(t, profile) {
  const { db, DB } = database()
  const auth = createAuth({
    DB,
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: 'fixture-secret-that-is-long-enough-to-use',
    TRUSTED_ORIGINS: origin,
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'dummy',
  })
  const encode = (x) => Buffer.from(JSON.stringify(x)).toString('base64url')
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(String(url), 'https://oauth2.googleapis.com/token')
    return Response.json({
      access_token: 'google-access',
      expires_in: 3600,
      token_type: 'Bearer',
      id_token: encode({ alg: 'RS256' }) + '.' + encode(profile) + '.x',
    })
  })
  async function google(query = { code: 'code' }) {
    const start = await auth.handler(
      new Request(origin + '/api/auth/sign-in/social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin },
        body: JSON.stringify({
          provider: 'google',
          callbackURL: '/',
          errorCallbackURL: '/sign-in',
        }),
      }),
    )
    assert.equal(start.status, 200)
    const url = new URL((await start.json()).url)
    const cookie = start.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ')
    const state = url.searchParams.get('state')
    const back = await auth.handler(
      new Request(
        origin +
          '/api/auth/callback/google?' +
          new URLSearchParams({ ...query, state }),
        { headers: { cookie } },
      ),
    )
    return {
      url,
      location: back.headers.get('location'),
      session: back.headers
        .getSetCookie()
        .find((c) => c.includes('session_token=') && !c.includes('Max-Age=0')),
    }
  }
  return { db, google }
}
const profile = {
  sub: '1',
  name: 'Creator',
  email: 'creator@example.org',
  email_verified: true,
}
test('Google creates an account once, then signs back in', async (t) => {
  const { db, google } = setup(t, profile)
  const first = await google()
  assert.equal(first.url.origin, 'https://accounts.google.com')
  assert.equal(
    first.url.searchParams.get('redirect_uri'),
    origin + '/api/auth/callback/google',
  )
  assert.equal(first.location, '/')
  assert.ok(first.session)
  assert.ok((await google()).session)
  assert.equal(db.prepare('SELECT count(*) n FROM user').get().n, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM session').get().n, 2)
  const { access_token } = db.prepare('SELECT access_token FROM account').get()
  assert.notEqual(access_token, 'google-access')
})
test('canceling at Google returns to sign-in without a session', async (t) => {
  const { google } = setup(t, profile)
  const { location, session } = await google({ error: 'access_denied' })
  assert.match(location, /\/sign-in\?error=access_denied/)
  assert.equal(session, undefined)
})
test('an unverified password account is not taken over by a Google login', async (t) => {
  const { db, google } = setup(t, profile)
  db.exec(
    "INSERT INTO user(id,name,email) VALUES('old','Old','creator@example.org')",
  )
  const { location, session } = await google()
  assert.match(location, /\/sign-in\?error=account_not_linked/)
  assert.equal(session, undefined)
})
