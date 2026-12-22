// Google is the only way to sign in, so tests write users and sessions straight
// into the local D1 that `wrangler dev` uses. Nothing here ships with the app.
import { createHmac, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const root = join(import.meta.dirname, '..')
const secret = readFileSync(join(root, '.dev.vars'), 'utf8')
  .match(/^BETTER_AUTH_SECRET=(.+)$/m)[1]
  .trim()
  .replace(/^(["'])(.*)\1$/, '$2')
const folder = join(
  process.env.D1_STATE ?? join(root, '.wrangler/state'),
  'v3/d1/miniflare-D1DatabaseObject',
)
function open() {
  for (const name of existsSync(folder) ? readdirSync(folder) : []) {
    if (!name.endsWith('.sqlite')) continue
    const db = new DatabaseSync(join(folder, name))
    db.exec('PRAGMA busy_timeout=5000')
    if (
      db.prepare("SELECT 1 FROM sqlite_master WHERE name='publish_jobs'").get()
    )
      return db
    db.close()
  }
  throw Error('Run pnpm db:migrate:local first')
}
export const db = open()

export function signIn(user) {
  const token = randomUUID(),
    now = Date.now()
  db.prepare(
    'INSERT INTO session(id,token,user_id,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?)',
  ).run(randomUUID(), token, user, now + 86400000, now, now)
  const signature = createHmac('sha256', secret).update(token).digest('base64')
  return {
    name: 'better-auth.session_token',
    value: encodeURIComponent(token + '.' + signature),
  }
}
export function createUser(name = 'Creator') {
  const id = randomUUID()
  db.prepare(
    'INSERT INTO user(id,name,email,email_verified) VALUES(?,?,?,1)',
  ).run(id, name, id + '@example.org')
  return id
}
