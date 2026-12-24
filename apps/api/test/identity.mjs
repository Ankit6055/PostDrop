// Google is the only way to sign in, so tests write users and sessions straight
// into the local D1 that `wrangler dev` uses. Nothing here ships with the app.
import { createHmac, randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const root = join(import.meta.dirname, '../../..')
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

// Writing here while the server writes can make its requests fail with "database
// is locked". check.sh therefore adds users with seed() before the server
// starts, and each test process claims its own. Without them, users are written
// when they're needed.
const seeds = join(process.env.D1_STATE ?? root, 'test-users')
const sessions = new Map()
export function seed() {
  mkdirSync(seeds)
  db.exec('BEGIN')
  for (let i = 0; i < 400; i++) {
    const name = i < 5 ? 'Test Studio' : 'Creator'
    const id = addUser(name)
    const tokens = Array.from({ length: 10 }, () => addSession(id))
    writeFileSync(join(seeds, `${name}-${i}.json`), JSON.stringify({ id, tokens }))
  }
  db.exec('COMMIT')
}
function claim(name) {
  for (const file of existsSync(seeds) ? readdirSync(seeds) : []) {
    if (!file.startsWith(name + '-') || !file.endsWith('.json')) continue
    const used = join(seeds, file + '.used')
    try {
      renameSync(join(seeds, file), used)
    } catch {
      // Another process was faster.
      continue
    }
    const { id, tokens } = JSON.parse(readFileSync(used, 'utf8'))
    sessions.set(id, tokens)
    return id
  }
}
function addSession(user) {
  const token = randomUUID(),
    now = Date.now()
  db.prepare(
    'INSERT INTO session(id,token,user_id,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?)',
  ).run(randomUUID(), token, user, now + 86400000, now, now)
  return token
}
function addUser(name) {
  const id = randomUUID()
  db.prepare(
    'INSERT INTO user(id,name,email,email_verified) VALUES(?,?,?,1)',
  ).run(id, name, id + '@example.org')
  return id
}
export function signIn(user) {
  const token = sessions.get(user)?.pop() ?? addSession(user)
  const signature = createHmac('sha256', secret).update(token).digest('base64')
  return {
    name: 'better-auth.session_token',
    value: encodeURIComponent(token + '.' + signature),
  }
}
export const createUser = (name = 'Creator') => claim(name) ?? addUser(name)
