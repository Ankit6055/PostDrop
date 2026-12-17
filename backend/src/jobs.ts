import type { Hono } from 'hono'
import { z } from 'zod'
import type { AppEnv } from './index'
import { mode, provider, connection, access } from './accounts'
import { asset, draft, type Draft } from './media'
import { check, input } from './shared'
import { advance, revoked, uncertain, type Job } from './providers'

type Env = CloudflareBindings
export async function claim(e: Env, id: string, version: number) {
  return e.DB.prepare(
    `UPDATE publish_jobs SET status='uploading',updated=?,started=? WHERE id=? AND version=? AND mode=? AND status='scheduled' AND due<=? RETURNING *`,
  )
    .bind(Date.now(), Date.now(), id, version, mode(e), Date.now())
    .first<Job>()
}
export async function tick(e: Env, id: string, version: number) {
  const j = await e.DB.prepare(
    "SELECT * FROM publish_jobs WHERE id=? AND version=? AND mode=? AND status IN ('uploading','processing')",
  )
    .bind(id, version, mode(e))
    .first<Job>()
  if (!j) return false
  const cp = JSON.parse(j.checkpoint)
  const save = async () => {
    const r = await e.DB.prepare(
      'UPDATE publish_jobs SET checkpoint=?,updated=? WHERE id=? AND version=? AND status=?',
    )
      .bind(JSON.stringify(cp), Date.now(), id, version, j.status)
      .run()
    check(r.meta.changes, 'Job changed', 409)
  }
  let result
  try {
    const acct = await connection(e, j.owner, j.provider)
    if (acct.external !== j.external) result = revoked
    else if (j.mode === 'demo') {
      result =
        j.tries === 0
          ? { status: 'processing' }
          : { status: 'published', remote: 'sample-' + j.id }
    } else if (e.ALLOW_PUBLISH !== 'true')
      result = { status: 'attention', reason: 'Live publishing disabled.' }
    else
      result = await advance(
        e,
        j,
        await asset(e, j.owner, j.asset),
        await access(e, acct),
        cp,
        save,
      )
  } catch (error) {
    result =
      error instanceof Error && error.message.startsWith('Reconnect')
        ? revoked
        : { status: j.status }
  }
  if (j.tries >= 600 && ['processing', 'uploading'].includes(result.status))
    result = uncertain
  await e.DB.prepare(
    'UPDATE publish_jobs SET status=?,reason=?,link=?,remote=coalesce(?,remote),tries=tries+1,updated=? WHERE id=? AND version=? AND status=?',
  )
    .bind(
      result.status,
      result.reason ?? null,
      result.link ?? null,
      result.remote ?? cp.video ?? null,
      Date.now(),
      j.id,
      version,
      j.status,
    )
    .run()
  return ['processing', 'uploading'].includes(result.status)
}
async function start(e: Env, id: string, version: number) {
  if (!(await claim(e, id, version))) return
  while (await tick(e, id, version))
    await new Promise((resolve) =>
      setTimeout(resolve, mode(e) === 'demo' ? 200 : 5000),
    )
}
export async function validate(
  e: Env,
  owner: string,
  post: string,
  p: 'instagram' | 'youtube',
  external: string,
) {
  const raw = await e.DB.prepare(
    'SELECT draft FROM posts WHERE owner=? AND id=?',
  )
    .bind(owner, post)
    .first<string>('draft')
  check(raw, 'Draft not found', 404)
  const d: Draft = JSON.parse(raw)
  check(d[p], 'Select this destination first')
  const a = await asset(
    e,
    owner,
    (p === 'instagram' && d.alternate) || d.original,
  )
  check(a.status === 'ready', 'Replace the video')
  const problem = JSON.parse(a.info!)[p]
  check(!problem, problem)
  if (p === 'youtube')
    check(
      d.title.trim() &&
        d.privacy &&
        d.audience &&
        !/[<>]/.test(d.title + d.description) &&
        new TextEncoder().encode(d.description).length <= 5000,
      'Check title, description, visibility and audience',
    )
  const account = await connection(e, owner, p)
  check(
    account.external === external,
    'Channel changed. Refresh and confirm again.',
    409,
  )
  check(
    mode(e) === 'demo' || e.ALLOW_PUBLISH === 'true',
    'Live publishing is disabled',
    409,
  )
  return { a, raw, account }
}
export function jobRoutes(app: Hono<AppEnv>) {
  app.get('/api/jobs', async (c) =>
    c.json(
      (
        await c.env.DB.prepare(
          'SELECT id,post,provider,external,label,status,version,due,reason,remote,link,updated FROM publish_jobs WHERE owner=? AND mode=? ORDER BY updated DESC',
        )
          .bind(c.var.user.id, mode(c.env))
          .all()
      ).results,
    ),
  )
  app.post('/api/jobs', async (c) => {
    const {
      post,
      provider: p,
      external,
      snapshot,
    } = await input(
      c,
      z.object({
        post: z.uuid(),
        provider,
        external: z.string(),
        confirm: z.literal(true),
        snapshot: draft,
      }),
    )
    const owner = c.var.user.id,
      e = c.env
    const { a, raw, account } = await validate(e, owner, post, p, external)
    check(
      JSON.stringify(snapshot) === raw,
      'Draft changed. Reopen and confirm again.',
      409,
    )
    const id = crypto.randomUUID(),
      now = Date.now()
    const r = await e.DB.prepare(
      `INSERT INTO publish_jobs(id,owner,post,provider,mode,asset,external,label,metadata,status,due,updated)
 VALUES(?,?,?,?,?,?,?,?,?,'scheduled',?,?) ON CONFLICT(post,provider,mode) DO NOTHING`,
    )
      .bind(
        id,
        owner,
        post,
        p,
        mode(e),
        a.id,
        external,
        account.label,
        raw,
        now,
        now,
      )
      .run()
    if (r.meta.changes) c.executionCtx.waitUntil(start(e, id, 1))
    const job = await e.DB.prepare(
      'SELECT id FROM publish_jobs WHERE post=? AND provider=? AND owner=? AND mode=?',
    )
      .bind(post, p, owner, mode(e))
      .first()
    return c.json(job)
  })
}
