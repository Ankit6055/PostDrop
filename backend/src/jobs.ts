import { start } from './dispatch'
import type { Hono } from 'hono'
import { z } from 'zod'
import type { AppEnv } from './index'
import { mode, provider, connection, access } from './accounts'
import { asset, contentFor, draft, type Content, type Draft } from './media'
import { check, input } from './shared'
import { advance, revoked, uncertain, type Job } from './providers'

type Env = CloudflareBindings
type Row = Pick<Job, 'id' | 'provider'> & {
  metadata: string | null
  draft: string | null
  account: string | null
}
// Compares only what this platform publishes.
function same(p: string, a: Content, b: Content) {
  const parts = (d: Content) =>
    p === 'instagram'
      ? [d.alternate || d.original, d.caption]
      : [d.original, d.title, d.description, d.privacy, d.audience]
  return JSON.stringify(parts(a)) === JSON.stringify(parts(b))
}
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
  let previous = j.checkpoint
  const save = async () => {
    const r = await e.DB.prepare(
      'UPDATE publish_jobs SET checkpoint=?,updated=? WHERE id=? AND version=? AND status=? AND checkpoint=?',
    )
      .bind(JSON.stringify(cp), Date.now(), id, version, j.status, previous)
      .run()
    check(r.meta.changes, 'Job changed', 409)
    previous = JSON.stringify(cp)
  }
  let result
  try {
    const acct = await connection(e, j.owner, j.provider, j.external)
    if (j.mode === 'demo') {
      result = cp.simulateFailure
        ? {
            status: 'failed',
            reason: 'Simulated rejection. Retry this destination.',
          }
        : j.tries === 0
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
  if (j.tries >= 480 && ['processing', 'uploading'].includes(result.status))
    result = uncertain
  if (result === revoked) {
    await e.DB.prepare(
      "UPDATE connected_accounts SET problem='reconnect' WHERE owner=? AND provider=? AND external=? AND mode=? AND updated<=?",
    )
      .bind(j.owner, j.provider, j.external, j.mode, j.started)
      .run()
  }
  await e.DB.batch([
    e.DB.prepare(
      'UPDATE publish_jobs SET status=?,reason=?,link=?,remote=coalesce(?,remote),tries=tries+1,updated=? WHERE id=? AND version=? AND status=?',
    ).bind(
      result.status,
      result.reason ?? null,
      result.link ?? null,
      result.remote ?? cp.video ?? null,
      Date.now(),
      j.id,
      version,
      j.status,
    ),
    e.DB.prepare(
      `INSERT INTO publish_attempts(job,version,at,status,reason) SELECT id,version,updated,status,reason FROM publish_jobs WHERE id=? AND version=? AND changes()=1`,
    ).bind(j.id, version),
  ])
  return ['processing', 'uploading'].includes(result.status)
}
export async function validate(
  e: Env,
  owner: string,
  post: string,
  p: 'instagram' | 'youtube',
  external: string,
) {
  const raw = await e.DB.prepare(
    'SELECT draft FROM posts WHERE owner=? AND id=? AND deleted IS NULL',
  )
    .bind(owner, post)
    .first<string>('draft')
  check(raw, 'Draft not found', 404)
  const draft: Draft = JSON.parse(raw)
  const account = await connection(e, owner, p, external)
  check(
    draft[p] && draft.channels?.some((c) => c.id === account.id),
    'Select this account in the draft first',
  )
  const d = contentFor(draft, account.id)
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
  check(
    mode(e) === 'demo' || e.ALLOW_PUBLISH === 'true',
    'Live publishing is disabled',
    409,
  )
  return { a, raw, metadata: JSON.stringify(d), account }
}
export function jobRoutes(app: Hono<AppEnv>) {
  app.get('/api/jobs/:id/attempts', async (c) => {
    const r = await c.env.DB.prepare(
      'SELECT a.version,a.at,a.status,a.reason FROM publish_attempts a JOIN publish_jobs j ON j.id=a.job WHERE j.owner=? AND j.mode=? AND j.id=? ORDER BY a.id DESC LIMIT 100',
    )
      .bind(c.var.user.id, mode(c.env), c.req.param('id'))
      .all()
    return c.json(r.results)
  })
  app.get('/api/jobs', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT j.id,j.post,j.provider,j.external,j.label,j.status,j.version,j.due,j.reason,j.remote,j.link,j.updated,p.deleted IS NOT NULL AS gone,
 CASE WHEN j.provider='youtube' THEN json_extract(j.metadata,'$.title') ELSE a.name END AS title,
 CASE WHEN j.status='scheduled' THEN j.metadata END AS metadata,CASE WHEN j.status='scheduled' THEN p.draft END AS draft,c.id AS account
 FROM publish_jobs j JOIN media_assets a ON a.id=j.asset JOIN posts p ON p.id=j.post
 LEFT JOIN connected_accounts c ON c.owner=j.owner AND c.provider=j.provider AND c.mode=j.mode AND c.external=j.external
 WHERE j.owner=? AND j.mode=? ORDER BY j.updated DESC`,
    )
      .bind(c.var.user.id, mode(c.env))
      .all<Row>()
    return c.json(
      results.map(({ metadata, draft, ...j }) => ({
        ...j,
        // The draft was edited after this post was scheduled.
        outdated:
          !!metadata &&
          !!draft &&
          !same(
            j.provider,
            JSON.parse(metadata),
            contentFor(JSON.parse(draft), j.account ?? undefined),
          ),
      })),
    )
  })
  app.post('/api/jobs', async (c) => {
    const {
      post,
      provider: p,
      external,
      snapshot,
      due,
      simulateFailure,
    } = await input(
      c,
      z.object({
        post: z.uuid(),
        provider,
        external: z.string(),
        confirm: z.literal(true),
        simulateFailure: z.boolean().optional(),
        snapshot: draft,
        due: z.int().positive().max(8640000000000000).optional(),
      }),
    )
    const owner = c.var.user.id,
      e = c.env
    const { a, raw, metadata, account } = await validate(
      e,
      owner,
      post,
      p,
      external,
    )
    check(
      JSON.stringify(snapshot) === raw,
      'Draft changed. Reopen and confirm again.',
      409,
    )
    const id = crypto.randomUUID(),
      now = Date.now()
    check(!due || due > now, 'Choose a future start time')
    const r = await e.DB.prepare(
      `INSERT INTO publish_jobs(id,owner,post,provider,mode,asset,external,label,metadata,status,due,updated,checkpoint)
 SELECT ?,?,?,?,?,?,?,?,?,'scheduled',?,?,? WHERE EXISTS(SELECT 1 FROM posts WHERE id=? AND deleted IS NULL) ON CONFLICT(post,provider,mode,external) WHERE external!='' DO NOTHING`,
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
        metadata,
        due ?? now,
        now,
        mode(e) === 'demo' && simulateFailure
          ? '{"simulateFailure":true}'
          : '{}',
        post,
      )
      .run()
    if (r.meta.changes) c.executionCtx.waitUntil(start(e, id, 1, due ?? now))
    const job = await e.DB.prepare(
      'SELECT id FROM publish_jobs WHERE post=? AND provider=? AND owner=? AND mode=? AND external=?',
    )
      .bind(post, p, owner, mode(e), external)
      .first()
    check(job, 'Draft not found', 404)
    return c.json(job)
  })

  app.patch('/api/jobs/:id', async (c) => {
    const { version, action, due, snapshot } = await input(
      c,
      z.object({
        version: z.int().positive(),
        action: z.enum(['cancel', 'edit', 'retry', 'resume']),
        due: z.int().positive().max(8640000000000000).optional(),
        snapshot: draft.optional(),
      }),
    )
    const e = c.env,
      owner = c.var.user.id,
      id = c.req.param('id')
    const job = await e.DB.prepare(
      'SELECT * FROM publish_jobs WHERE id=? AND owner=? AND mode=?',
    )
      .bind(id, owner, mode(e))
      .first<Job>()
    check(job, 'Job not found', 404)
    const cancel = action === 'cancel',
      resume = action === 'resume',
      retry = action === 'retry'
    const expected = resume
      ? ['attention']
      : retry
        ? ['failed', 'canceled']
        : ['scheduled']
    check(
      expected.includes(job.status) && job.version === version,
      'Job changed. Refresh.',
      409,
    )
    // A resumed job can be canceled after the provider already has its video.
    check(
      job.status !== 'canceled' ||
        Object.keys(JSON.parse(job.checkpoint)).every(
          (k) => k === 'simulateFailure',
        ),
      'This post may already have started. Check the provider, then use a new draft.',
      409,
    )
    if (resume) {
      check(
        job.reason === revoked.reason,
        'Check the provider manually. Automatic retry is unsafe.',
        409,
      )
      await connection(e, owner, job.provider, job.external)
    }
    let raw = job.metadata,
      media = job.asset,
      target = { external: job.external, label: job.label }
    const time = due ?? Date.now()
    if (!cancel && !resume) {
      check(!due || due > Date.now(), 'Choose a future start time')
      const next = await validate(
        e,
        owner,
        job.post,
        provider.parse(job.provider),
        job.external,
      )
      check(
        JSON.stringify(snapshot) === next.raw,
        'Draft changed. Reopen and confirm again.',
        409,
      )
      raw = next.metadata
      media = next.a.id
      target = next.account
    }
    const r = await e.DB.prepare(
      `UPDATE publish_jobs SET status=?,asset=?,metadata=?,external=?,label=?,due=?,version=version+1,updated=?,dispatched=NULL,checkpoint=?,started=NULL,reason=NULL,tries=0
 WHERE id=? AND owner=? AND version=? AND status=? AND EXISTS(SELECT 1 FROM posts WHERE posts.id=publish_jobs.post AND deleted IS NULL)`,
    )
      .bind(
        cancel ? 'canceled' : 'scheduled',
        media,
        raw,
        target.external,
        target.label,
        cancel ? job.due : time,
        Date.now(),
        retry ? '{}' : job.checkpoint,
        id,
        owner,
        version,
        job.status,
      )
      .run()
    check(
      r.meta.changes,
      'Job changed or publishing has started. Refresh.',
      409,
    )
    if (!cancel) c.executionCtx.waitUntil(start(e, id, version + 1, time))
    return c.json({ ok: true })
  })
}
