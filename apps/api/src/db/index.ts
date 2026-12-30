import { drizzle } from 'drizzle-orm/d1'
import * as authSchema from './auth-schema'

type Db = ReturnType<typeof drizzle>
type AuthDb = ReturnType<typeof drizzle<typeof authSchema>>

const dbCache = new WeakMap<D1Database, Db>()
const authDbCache = new WeakMap<D1Database, AuthDb>()

export function createDb(d1: D1Database): Db {
  let db = dbCache.get(d1)
  if (!db) {
    db = drizzle(d1)
    dbCache.set(d1, db)
  }
  return db
}

export function createAuthDb(d1: D1Database): AuthDb {
  let db = authDbCache.get(d1)
  if (!db) {
    db = drizzle(d1, { schema: authSchema })
    authDbCache.set(d1, db)
  }
  return db
}
