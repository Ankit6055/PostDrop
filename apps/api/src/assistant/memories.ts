import type { Hono } from 'hono'
import { z } from 'zod'
import { and, desc, eq } from 'drizzle-orm'
import { createDb } from '../db'
import { memories } from '../db/schema'
import type { AppEnv } from '../index'
import { check, input } from '../shared'

// All of them go along with every message, so there can't be many.
export const most = 50
export const longest = 300
const schema = z.object({ text: z.string().trim().min(1).max(longest) })

export const memoriesOf = (e: CloudflareBindings, owner: string) =>
  createDb(e.DB)
    .select({ id: memories.id, text: memories.text, updated: memories.updated })
    .from(memories)
    .where(eq(memories.owner, owner))
    .orderBy(desc(memories.updated), memories.id)

export async function remember(e: CloudflareBindings, owner: string, text: string) {
  const id = crypto.randomUUID()
  const r = await e.DB.prepare(
    `INSERT INTO memories(id,owner,updated,text) SELECT ?1,?2,?3,?4
 WHERE (SELECT count(*) FROM memories WHERE owner=?2)<?5`,
  )
    .bind(id, owner, Date.now(), text, most)
    .run()
  check(
    r.meta.changes,
    `PostDrop can remember up to ${most} things. Delete one you no longer need first.`,
    409,
  )
  return id
}
export async function rewrite(
  e: CloudflareBindings,
  owner: string,
  id: string,
  text: string,
  // A newer one wins over an older one, so what only lost a part keeps its place.
  updated?: number,
) {
  const changed = await createDb(e.DB)
    .update(memories)
    .set({ text, updated: updated ?? Date.now() })
    .where(and(eq(memories.id, id), eq(memories.owner, owner)))
    .returning({ id: memories.id })
  check(changed.length, 'This memory was already deleted.', 404)
}
export const forget = (e: CloudflareBindings, owner: string, id: string) =>
  createDb(e.DB)
    .delete(memories)
    .where(and(eq(memories.id, id), eq(memories.owner, owner)))

export function memoryRoutes(app: Hono<AppEnv>) {
  app.get('/api/memories', async (c) =>
    c.json({
      // Whether there's an assistant to use them.
      ready: !!c.env.OPENAI_API_KEY,
      memories: await memoriesOf(c.env, c.var.user.id),
    }),
  )
  app.post('/api/memories', async (c) => {
    const { text } = await input(c, schema)
    return c.json({ id: await remember(c.env, c.var.user.id, text) })
  })
  app.put('/api/memories/:id', async (c) => {
    const { text } = await input(c, schema)
    await rewrite(c.env, c.var.user.id, c.req.param('id'), text)
    return c.json({ ok: true })
  })
  app.delete('/api/memories/:id', async (c) => {
    await forget(c.env, c.var.user.id, c.req.param('id'))
    return c.json({ ok: true })
  })
}
