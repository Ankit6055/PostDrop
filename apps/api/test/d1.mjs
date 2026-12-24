import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
// The smallest D1 surface the app needs, over the real migrations.
export function database() {
  const db = new DatabaseSync(':memory:')
  const folder = new URL('../migrations/', import.meta.url)
  for (const f of readdirSync(folder).sort())
    if (f.endsWith('.sql')) db.exec(readFileSync(new URL(f, folder), 'utf8'))
  const statement = (sql, args = []) => ({
    bind: (...next) => statement(sql, next),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async (column) => {
      const row = db.prepare(sql).get(...args) ?? null
      return column && row ? row[column] : row
    },
    run: async () => ({ meta: db.prepare(sql).run(...args) }),
    raw: async () => {
      const s = db.prepare(sql)
      s.setReturnArrays(true)
      return s.all(...args)
    },
    now: () => {
      const s = db.prepare(sql)
      return s.columns().length
        ? { results: s.all(...args) }
        : { results: [], meta: s.run(...args) }
    },
  })
  const DB = {
    prepare: (sql) => statement(sql),
    batch: async (list) => {
      db.exec('BEGIN')
      try {
        const out = list.map((s) => s.now())
        db.exec('COMMIT')
        return out
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
  return { db, DB }
}
