// The migrations are what production runs, and the schema is what the code is
// written against. They must describe the same database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from 'drizzle-kit/api'
import { database } from './d1.mjs'
import * as schema from '../src/db/schema.ts'

const folder = new URL('../migrations/', import.meta.url)
const read = (path) => JSON.parse(readFileSync(new URL(path, folder), 'utf8'))
const empty = await generateSQLiteDrizzleJson({})
const wanted = await generateSQLiteDrizzleJson(schema)

// Tables, columns, keys and indexes, however the SQL that made them is written.
function describe(db) {
  const all = (sql) => db.prepare(sql).all().map((row) => ({ ...row }))
  const plain = (sql) => sql?.toLowerCase().replace(/[`"\s]/g, '')
  const tables = all(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  )
  return tables.map(({ name }) => ({
    name,
    // A column that was added later is last.
    columns: all(`PRAGMA table_info(\`${name}\`)`)
      .map(({ cid: _, ...column }) => column)
      .sort((a, b) => a.name.localeCompare(b.name)),
    references: all(`PRAGMA foreign_key_list(\`${name}\`)`)
      .map((r) => [r.from, r.table, r.to, r.on_delete, r.on_update].join())
      .sort(),
    indexes: all(
      `SELECT name,sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL AND tbl_name='${name}' ORDER BY name`,
    ).map((i) => [i.name, plain(i.sql)]),
  }))
}
test('every change to the schema has a migration', async () => {
  const last = readdirSync(new URL('meta/', folder))
    .filter((f) => f.endsWith('_snapshot.json'))
    .sort()
    .at(-1)
  assert.deepEqual(
    await generateSQLiteMigration(read('meta/' + last), wanted),
    [],
    'Run pnpm db:generate',
  )
})
test('the migrations lead to the database the code expects', async () => {
  const fresh = new DatabaseSync(':memory:')
  for (const sql of await generateSQLiteMigration(empty, wanted)) fresh.exec(sql)
  const expected = describe(fresh)
  assert.ok(expected.length > 9)
  assert.deepEqual(describe(database().db), expected)
})
test('every migration is listed once, in the order it runs', () => {
  const files = readdirSync(folder).filter((f) => f.endsWith('.sql')).sort()
  assert.deepEqual(read('meta/_journal.json').entries.map((e) => e.tag + '.sql'), files)
  files.forEach((f, i) => assert.equal(Number(f.slice(0, 4)), i))
})
test('links saved before Shorts had their own are corrected', () => {
  const { db } = database()
  db.exec('PRAGMA foreign_keys=OFF')
  const add = db.prepare(
    `INSERT INTO publish_jobs(id,owner,updated,post,asset,provider,mode,external,label,metadata,status,due,link)
     VALUES(?1,'o',0,?1,'a',?2,'live','e','','{}','published',0,?3)`,
  )
  add.run('1', 'youtube', 'https://www.youtube.com/watch?v=nZK_MDtzNXo')
  add.run('2', 'instagram', 'https://www.instagram.com/reel/x/')
  add.run('3', 'youtube', null)
  const sql = readFileSync(new URL('0015_shorts_links.sql', folder), 'utf8')
  // Running it twice changes nothing more.
  for (let n = 0; n < 2; n++) {
    db.exec(sql)
    assert.deepEqual(
      db.prepare('SELECT link FROM publish_jobs ORDER BY id').all().map((r) => r.link),
      ['https://www.youtube.com/shorts/nZK_MDtzNXo', 'https://www.instagram.com/reel/x/', null],
    )
  }
})
