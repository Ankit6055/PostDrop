import { start } from './dispatch'
import type { Hono } from 'hono'
import { z } from 'zod'
import type { AppEnv } from './index'
import { mode, provider, connection, access } from './accounts'
import {
  asset,
  checkImages,
  contentFor,
  coverOf,
  draft,
  type Content,
  type Draft,
} from './media'
import { check, input, lostAccess, report } from './shared'
import { crowded, reelDefaults, shortDefaults, tagLength } from './text'
import {
  advance,
  conclude,
  halted,
  revoked,
  type Checkpoint,
  type Job,
  type Outcome,
} from './providers'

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
      ? [d.alternate || d.original, d.caption, { ...reelDefaults, ...d.reel }]
      : [
          d.original,
          d.title,
          d.description,
          d.privacy,
          d.audience,
          { ...shortDefaults, ...d.short },
        ]
  return (
    coverOf(p, a) === coverOf(p, b) &&
    JSON.stringify(parts(a)) === JSON.stringify(parts(b))
  )
}
const day = 86400000
// Posts one creator may start per day. YouTube allows the whole app 100.
export const daily = { instagram: 50, youtube: 20 }
async function room(
  e: Env,
  owner: string,
  p: 'instagram' | 'youtube',
  start: number,
  id = '',
) {
  const from = start - (start % day)
  const n = await e.DB.prepare(
    `SELECT count(*) AS n FROM publish_jobs WHERE owner=? AND mode=? AND provider=? AND due>=? AND due<? AND id!=? AND status!='canceled'`,
  )
    .bind(owner, mode(e), p, from, from + day, id)
    .first<number>('n')
  check(
    n! < daily[p],
    `You can start up to ${daily[p]} ${p === 'youtube' ? 'YouTube' : 'Instagram'} posts a day. Choose another day.`,
    409,
  )
}
// Whether the provider may already hold something for this job.
const begun = (checkpoint: string) =>
  Object.keys(JSON.parse(checkpoint)).some((k) => k !== 'simulateFailure')
// Starts a due job. Resolves to whether it runs, or to how long it's early.
export async function begin(e: Env, id: string, version: number) {
  if (await claim(e, id, version)) return true
  const j = await e.DB.prepare(
    "SELECT status,due FROM publish_jobs WHERE id=? AND version=? AND mode=? AND status IN ('scheduled','uploading','processing')",
  )
    .bind(id, version, mode(e))
    .first<Pick<Job, 'status' | 'due'>>()
  if (!j) return false
  // A step can replay after D1 committed but before its result was recorded.
  if (j.status !== 'scheduled') return true
  return Math.max(1000, j.due - Date.now())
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
  const cp: Checkpoint = JSON.parse(j.checkpoint)
  const reached = cp.at ?? 0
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
  let result: Outcome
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
      result = halted(cp, 'Publishing is switched off right now. Try later.')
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
    if (lostAccess(error)) result = revoked
    else {
      report('publish', error, { job: id, tries: j.tries })
      result = { status: j.status as Outcome['status'] }
    }
  }
  // Only steps that got nowhere count, however large the video is.
  const tries = (cp.at ?? 0) > reached ? 0 : j.tries + 1
  if (tries > 480 && ['processing', 'uploading'].includes(result.status))
    result = halted(cp, 'This is taking longer than expected.')
  if (result === revoked) {
    await e.DB.prepare(
      "UPDATE connected_accounts SET problem='reconnect' WHERE owner=? AND provider=? AND external=? AND mode=? AND updated<=?",
    )
      .bind(j.owner, j.provider, j.external, j.mode, j.started)
      .run()
  }
  result = conclude(cp, result)
  await e.DB.batch([
    e.DB.prepare(
      'UPDATE publish_jobs SET status=?,reason=?,fix=?,link=?,remote=coalesce(?,remote),tries=?,updated=? WHERE id=? AND version=? AND status=?',
    ).bind(
      result.status,
      result.reason ?? null,
      result.fix ?? null,
      result.link ?? null,
      result.remote ?? cp.video ?? null,
      tries,
      Date.now(),
      j.id,
      version,
      j.status,
    ),
    e.DB.prepare(
      `INSERT INTO publish_attempts(job,version,at,status,reason) SELECT id,version,updated,status,reason FROM publish_jobs WHERE id=? AND version=? AND status!=? AND changes()=1`,
    ).bind(j.id, version, j.status),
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
  const cover = coverOf(p, d)
  if (cover) await checkImages(e, owner, p, [cover])
  if (p === 'instagram')
    check(
      !crowded(d.caption),
      'Instagram allows up to 30 hashtags and 20 mentions in a caption.',
    )
  if (p === 'youtube' && d.short)
    check(
      tagLength(d.short.tags) <= 500 && !/[<>]/.test(d.short.tags.join()),
      'YouTube allows up to 500 characters of tags, without < or >.',
    )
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
    // The calendar can ask for one stretch of time.
    const { from, to } = c.req.query()
    const span =
      from === undefined && to === undefined ? [] : [from, to].map(Number)
    check(
      span.every(Number.isFinite) && !(span[0] > span[1]),
      'Choose a start and an end',
    )
    const { results } = await c.env.DB.prepare(
      `SELECT j.id,j.post,j.provider,j.external,j.label,j.status,j.version,j.due,j.reason,j.fix,j.remote,j.link,j.updated,p.deleted IS NOT NULL AS gone,
 CASE WHEN j.provider='youtube' THEN json_extract(j.metadata,'$.title') ELSE a.name END AS title,
 CASE WHEN j.status='scheduled' THEN j.metadata END AS metadata,CASE WHEN j.status='scheduled' THEN p.draft END AS draft,c.id AS account
 FROM publish_jobs j JOIN media_assets a ON a.id=j.asset JOIN posts p ON p.id=j.post
 LEFT JOIN connected_accounts c ON c.owner=j.owner AND c.provider=j.provider AND c.mode=j.mode AND c.external=j.external
 WHERE j.owner=? AND j.mode=?${span.length ? ' AND j.due>=? AND j.due<?' : ''} ORDER BY j.status IN ('scheduled','uploading','processing') DESC,j.updated DESC LIMIT 500`,
    )
      .bind(c.var.user.id, mode(c.env), ...span)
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
    await room(e, owner, p, due ?? now)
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
      'SELECT * FROM publish_jobs WHERE post=? AND provider=? AND owner=? AND mode=? AND external=?',
    )
      .bind(post, p, owner, mode(e), external)
      .first<Job>()
    check(job, 'Draft not found', 404)
    // Sending the same request twice is fine. A different one didn't happen.
    check(
      job.id === id ||
        (job.metadata === metadata &&
          job.asset === a.id &&
          (due ? job.due === due : job.due <= Date.now()) &&
          !['failed', 'canceled'].includes(job.status)),
      'This draft already has a post for this account. Refresh to see it.',
      409,
    )
    return c.json({ id: job.id })
  })

  app.patch('/api/jobs/:id', async (c) => {
    const { version, action, due, snapshot } = await input(
      c,
      z.object({
        version: z.int().positive(),
        action: z.enum(['cancel', 'edit', 'move', 'retry', 'resume']),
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
      retry = action === 'retry',
      move = action === 'move'
    check(!move || due, 'Choose a new time')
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
      job.status !== 'canceled' || !begun(job.checkpoint),
      'This post may already have started. Check the provider, then use a new draft.',
      409,
    )
    // It continues with the content the provider already has.
    check(
      (action !== 'edit' && !move) || !begun(job.checkpoint),
      'This post has already started, so it can’t be changed.',
      409,
    )
    if (resume) {
      check(
        job.fix,
        'Check the provider, then use a new draft to post again.',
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
      await room(e, owner, provider.parse(job.provider), time, id)
    }
    // Moving keeps the text, cover and video that were confirmed.
    if (!cancel && !resume && !move) {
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
      `UPDATE publish_jobs SET status=?,asset=?,metadata=?,external=?,label=?,due=?,version=version+1,updated=?,dispatched=NULL,checkpoint=?,started=NULL,reason=NULL,fix=NULL,tries=0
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
