import { start } from './dispatch'
import { same } from './drafts'
import type { Hono } from 'hono'
import { z } from 'zod'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { createDb } from '../db'
import { attempts, jobs } from '../db/schema'
import type { AppEnv } from '../index'
import {
  mode,
  platformName,
  provider,
  connection,
  access,
  type Provider,
} from '../accounts/accounts'
import {
  asset,
  checkImages,
  contentFor,
  coverOf,
  draft,
  openDraft,
  type Content,
  type Draft,
  verdict,
} from '../media/media'
import { check, input, lostAccess, report } from '../shared'
import { dayOf, midnight, shift } from '../insights/statistics'
import {
  badPartner,
  crowded,
  fitsTags,
  fitsYouTube,
  isPartner,
} from './text'
import {
  advance,
  checks,
  conclude,
  halted,
  looks,
  rest,
  revoked,
  uncertain,
  unprepared,
  unready,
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
const day = 86400000
// Posts one creator may start per day, so that one can't use up the others'.
export const daily = { instagram: 50, youtube: 20, linkedin: 20 }
// A retry isn't a new post, but Google counts each upload it refuses. So this is
// how many a creator can see fail in a day before they have to wait.
export const failures = 30
// How many YouTube posts may ask a creator to look in a day, before checking them
// again has to wait. Each check reads from the quota that everyone shares.
export const rechecks = 60
// What Google lets the whole app upload per day, unless it granted more. Meta's
// pages say 50 or 100 posts per account in any 24 hours.
export const uploads = 100
export const perAccount = 50
const allowance = (e: Env) => Number(e.YT_DAILY_UPLOADS) || uploads
// Posts of this creator that ended a try this way in a stretch of time.
const ended = (status: 'failed' | 'attention') =>
  `(SELECT count(*) FROM publish_attempts t JOIN publish_jobs f ON f.id=t.job
 WHERE f.owner=? AND f.mode=? AND f.provider='youtube' AND t.status='${status}' AND t.at>=? AND t.at<?)<?`
type Limit = { sql: string; args: (string | number)[]; message: string }
// Conditions for the statement that takes the place, so that two requests at
// once can't both get the last one.
function limitsOn(
  e: Env,
  owner: string,
  p: Provider,
  external: string,
  start: number,
  id = '',
): Limit[] {
  // Google's allowance starts over at midnight in California.
  const pacific = dayOf(start)
  const [from, to] =
    p === 'youtube'
      ? [midnight(pacific), midnight(shift(pacific, 1))]
      : [start - (start % day), start - (start % day) + day]
  const taken = `SELECT count(*) FROM publish_jobs WHERE mode=? AND provider=? AND id!=? AND status!='canceled'`
  const args = [mode(e), p, id]
  const list: Limit[] = [
    {
      sql: `(${taken} AND owner=? AND due>=? AND due<?)<?`,
      args: [...args, owner, from, to, daily[p]],
      message: `You can start up to ${daily[p]} ${platformName[p]} posts a day. Choose another day.`,
    },
  ]
  if (mode(e) === 'demo') return list
  if (p === 'youtube')
    list.push(
      {
        sql: ended('failed'),
        args: [owner, mode(e), from, to, failures],
        message:
          'Too many of your YouTube posts failed today. Choose another day, or try again after midnight Pacific time.',
      },
      {
        sql: `(${taken} AND due>=? AND due<?)<?`,
        args: [...args, from, to, allowance(e)],
        message:
          'PostDrop has reached the number of uploads YouTube allows it that day, for all creators together. Choose another day.',
      },
      {
        // Retries may have used up today without there being as many posts.
        sql: `coalesce((SELECT used FROM youtube_uploads WHERE day=?),0)<?`,
        args: [pacific, allowance(e)],
        message:
          'PostDrop has used all the uploads YouTube allows it today, for all creators together. Choose another day, or try again after midnight Pacific time.',
      },
    )
  if (p === 'instagram')
    list.push({
      // Every stretch of 24 hours that this post would be part of ends with it
      // or with one of the posts in the day after it.
      sql: `NOT EXISTS(SELECT 1 FROM (SELECT ? AS at UNION SELECT due FROM publish_jobs WHERE mode=? AND provider=? AND id!=? AND status!='canceled' AND external=? AND due>? AND due<?) ends
 WHERE (${taken} AND external=? AND due>ends.at-${day} AND due<=ends.at)>=?)`,
      args: [
        start,
        ...args,
        external,
        start,
        start + day,
        ...args,
        external,
        perAccount,
      ],
      message: `Instagram allows this account up to ${perAccount} posts in 24 hours. Choose a time further away.`,
    })
  return list
}
const within = (limits: Limit[]) => limits.map((l) => ' AND ' + l.sql).join('')
const values = (limits: Limit[]) => limits.flatMap((l) => l.args)
// Says which limit kept a statement from changing anything, if one did.
async function explain(e: Env, limits: Limit[]) {
  if (!limits.length) return
  const results = await e.DB.batch<{ ok: number }>(
    limits.map((l) => e.DB.prepare(`SELECT ${l.sql} AS ok`).bind(...l.args)),
  )
  for (let i = 0; i < limits.length; i++)
    check(results[i].results[0]?.ok, limits[i].message, 409)
}
const nonUploadKeys = new Set(['simulateFailure', 'starts', 'again'])
// Whether the provider may already hold something for this job. Requests that
// didn't start an upload leave nothing there.
const begunObj = (cp: Record<string, unknown>) =>
  Object.keys(cp).some((k) => !nonUploadKeys.has(k))
const begun = (checkpoint: string) => begunObj(JSON.parse(checkpoint))
// Starts a due job. Resolves to whether it runs, or to how long it's early.
export async function begin(e: Env, id: string, version: number) {
  if (await claim(e, id, version)) return true
  const j = await createDb(e.DB)
    .select({ status: jobs.status, due: jobs.due })
    .from(jobs)
    .where(
      and(
        eq(jobs.id, id),
        eq(jobs.version, version),
        eq(jobs.mode, mode(e)),
        inArray(jobs.status, ['scheduled', 'uploading', 'processing']),
      ),
    )
    .get()
  if (!j) return false
  // A step can replay after D1 committed but before its result was recorded.
  if (j.status !== 'scheduled') return true
  return Math.max(1000, j.due - Date.now())
}
export async function claim(e: Env, id: string, version: number) {
  const now = Date.now()
  return e.DB.prepare(
    `UPDATE publish_jobs SET status='uploading',updated=?,started=? WHERE id=? AND version=? AND mode=? AND status='scheduled' AND due<=? RETURNING id`,
  )
    .bind(now, now, id, version, mode(e), now)
    .first<{ id: string }>()
}
// Takes one step. Resolves to how long to wait for the next, or to false.
export async function tick(e: Env, id: string, version: number) {
  const db = createDb(e.DB)
  const j = await db
    .select()
    .from(jobs)
    .where(
      and(
        eq(jobs.id, id),
        eq(jobs.version, version),
        eq(jobs.mode, mode(e)),
        inArray(jobs.status, ['uploading', 'processing']),
      ),
    )
    .get()
  if (!j) return false
  const cp: Checkpoint = JSON.parse(j.checkpoint)
  const meta: Content = JSON.parse(j.metadata)
  const before = { ...cp }
  let previous = j.checkpoint
  const save = async () => {
    const next = JSON.stringify(cp)
    const r = await e.DB.prepare(
      'UPDATE publish_jobs SET checkpoint=?,updated=? WHERE id=? AND version=? AND status=? AND checkpoint=?',
    )
      .bind(next, Date.now(), id, version, j.status, previous)
      .run()
    check(r.meta.changes, 'Job changed', 409)
    previous = next
  }
  // Takes one of today's uploads, for all creators together, and saves that this
  // job did. Both or neither, so two runs of a job can't take two, and two jobs
  // can't take the last one. It's never given back: a request without a clear
  // answer may still have counted at Google.
  const admit = async () => {
    const today = dayOf(Date.now())
    const next = JSON.stringify(cp)
    const [saved] = await e.DB.batch([
      e.DB.prepare(
        `UPDATE publish_jobs SET checkpoint=?,updated=? WHERE id=? AND version=? AND status=? AND checkpoint=?
 AND coalesce((SELECT used FROM youtube_uploads WHERE day=?),0)+1<=?`,
      ).bind(
        next,
        Date.now(),
        id,
        version,
        j.status,
        previous,
        today,
        allowance(e),
      ),
      e.DB.prepare(
        `INSERT INTO youtube_uploads(day,used) SELECT ?,1 WHERE changes()=1
 ON CONFLICT(day) DO UPDATE SET used=used+1`,
      ).bind(today),
    ])
    if (saved.meta.changes) {
      previous = next
      return true
    }
    const same = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        and(
          eq(jobs.id, id),
          eq(jobs.version, version),
          eq(jobs.status, j.status),
          eq(jobs.checkpoint, previous),
        ),
      )
      .get()
    check(same, 'Job changed', 409)
    return false
  }
  let result: Outcome
  try {
    if (j.mode === 'demo') {
      await connection(e, j.owner, j.provider, j.external)
      result = cp.simulateFailure
        ? {
            status: 'failed',
            reason: 'This failure was simulated. Retry to see it go through.',
          }
        : j.tries === 0
          ? { status: 'processing' }
          : { status: 'published', remote: 'sample-' + j.id }
    } else if (e.ALLOW_PUBLISH !== 'true') {
      await connection(e, j.owner, j.provider, j.external)
      result = halted(cp, 'Publishing is switched off right now. Try later.')
    } else {
      const [acctRes, assetRes] = await Promise.allSettled([
        connection(e, j.owner, j.provider, j.external),
        asset(e, j.owner, j.asset),
      ])
      if (acctRes.status === 'rejected') throw acctRes.reason
      if (assetRes.status === 'rejected') throw assetRes.reason
      const acct = acctRes.value,
        a = assetRes.value
      // It was confirmed some time ago, maybe under other rules.
      const problem = begunObj(cp)
        ? ''
        : unfit(await verdict(e, a), j.provider)
      result = problem
        ? { status: 'failed', reason: problem }
        : await advance(e, j, a, await access(e, acct), cp, save, admit, meta)
    }
  } catch (error) {
    if (lostAccess(error)) result = revoked
    else {
      report('publish', error, { job: id, tries: j.tries })
      result = { status: j.status as Outcome['status'] }
    }
  }
  // Only steps that got nowhere count, however large the video is.
  const further =
    (cp.at ?? 0) > (before.at ?? 0) ||
    cp.container !== before.container ||
    (!!cp.sending && !before.sending) ||
    (!!cp.video && !before.video)
  const tries = further ? 0 : j.tries + 1
  const reel = j.provider === 'instagram'
  const linkedin = j.provider === 'linkedin'
  if (
    tries >= (reel ? looks : checks) &&
    (result.status === 'processing' || result.status === 'uploading')
  )
    result = linkedin
      ? cp.container
        ? unready
        : halted(cp, 'LinkedIn isn’t responding. Nothing was posted.')
      : !reel
      ? halted(cp, 'This is taking longer than expected.')
      : cp.sending
        ? uncertain
        : cp.container
          ? unprepared
          : halted(cp, 'Instagram isn’t responding. Nothing was published.')
  const wasRevoked = result === revoked
  result = conclude(cp, result, meta.privacy)
  const stmts = [
    e.DB.prepare(
      // Nothing is left to recover once a post is out, and a failed one starts
      // over, so neither keeps what recovery needs. One that waits for its
      // creator gets new tries to start its upload.
      `UPDATE publish_jobs SET status=?1,reason=?2,fix=?3,link=coalesce(?4,link),remote=coalesce(?5,remote),tries=?6,updated=?7,
 checkpoint=CASE WHEN ?1 IN ('published','failed') THEN '{}' WHEN ?1='attention' THEN json_remove(checkpoint,'$.starts','$.again') ELSE checkpoint END WHERE id=?8 AND version=?9 AND status=?10 AND checkpoint=?11`,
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
      previous,
    ),
    e.DB.prepare(
      `INSERT INTO publish_attempts(job,version,at,status,reason) SELECT id,version,updated,status,reason FROM publish_jobs WHERE id=? AND version=? AND status!=? AND changes()=1`,
    ).bind(j.id, version, j.status),
  ]
  if (wasRevoked)
    stmts.push(
      e.DB.prepare(
        `UPDATE connected_accounts SET problem='reconnect' WHERE owner=? AND provider=? AND external=? AND mode=? AND updated<=?`,
      ).bind(j.owner, j.provider, j.external, j.mode, j.started!),
    )
  const [ended] = await e.DB.batch(stmts)
  const pace = j.mode === 'demo' ? 1000 : reel ? 60000 : rest(tries)
  // Another run of this job got further meanwhile, maybe even published it. What
  // this one concluded from the older checkpoint no longer holds, so look again.
  if (!ended.meta.changes) return pace
  if (result.status !== 'processing' && result.status !== 'uploading')
    return false
  return Math.max(pace, result.after ?? 0)
}
// Why a platform wouldn't take a video, or nothing.
const unfit = (v: Awaited<ReturnType<typeof verdict>>, p: string) =>
  v ? v[p as Provider] : 'Replace the video'
async function validate(
  e: Env,
  owner: string,
  post: string,
  p: Provider,
  external: string,
) {
  const [draftRes, acctRes] = await Promise.allSettled([
    openDraft(e, owner, post),
    connection(e, owner, p, external),
  ])
  if (draftRes.status === 'rejected') throw draftRes.reason
  const raw = draftRes.value?.draft
  check(raw, 'Draft not found', 404)
  if (acctRes.status === 'rejected') throw acctRes.reason
  const account = acctRes.value
  const draft: Draft = JSON.parse(raw)
  check(
    draft[p] && draft.channels?.some((c) => c.id === account.id),
    'Select this account in the draft first',
  )
  const d = contentFor(draft, account.id)
  const cover = coverOf(p, d)
  const [assetRes, coverRes] = await Promise.allSettled([
    asset(e, owner, (p === 'instagram' && d.alternate) || d.original),
    cover ? checkImages(e, owner, p, [cover]) : Promise.resolve(),
  ])
  if (assetRes.status === 'rejected') throw assetRes.reason
  const a = assetRes.value
  check(a.status === 'ready', 'Replace the video')
  const problem = unfit(await verdict(e, a), p)
  check(!problem, problem)
  if (coverRes.status === 'rejected') throw coverRes.reason
  if (p === 'instagram')
    check(
      !crowded(d.caption),
      'Instagram allows up to 30 hashtags and 20 mentions in a caption.',
    )
  if (p === 'linkedin')
    check(d.commentary?.trim(), 'Write something for your LinkedIn post.')
  if (p === 'youtube' && d.short)
    check(
      fitsTags(d.short.tags),
      'YouTube allows up to 500 characters of tags, without < or >.',
    )
  if (p === 'youtube' && d.short?.partner)
    check(isPartner(d.short.partner), badPartner)
  if (p === 'youtube')
    check(
      d.privacy && d.audience && fitsYouTube(d.title, d.description),
      'Check title, description, visibility and audience',
    )
  check(
    mode(e) === 'demo' || e.ALLOW_PUBLISH === 'true',
    'Publishing is switched off on PostDrop right now. Your draft is saved, so you can post it later.',
    409,
  )
  return { a, raw, metadata: JSON.stringify(d), account }
}
// Hands a scheduled post over to another account. Both change or neither does, so
// it can't end up on both accounts, or on none.
async function handOver(
  e: Env,
  job: Job,
  to: { provider: Provider; external: string },
  snapshot: Draft | undefined,
  due: number,
) {
  const next = await validate(e, job.owner, job.post, to.provider, to.external)
  check(
    JSON.stringify(snapshot) === next.raw,
    'This draft was changed in another tab or device. Open it again from Drafts, then confirm it.',
    409,
  )
  const same = and(
    eq(jobs.post, job.post),
    eq(jobs.provider, to.provider),
    eq(jobs.owner, job.owner),
    eq(jobs.mode, job.mode),
    eq(jobs.external, to.external),
  )
  // It may have been scheduled there before, and canceled.
  const earlier = await createDb(e.DB).select().from(jobs).where(same).get()
  check(
    !earlier || (earlier.status === 'canceled' && !begun(earlier.checkpoint)),
    'This post was already sent to that account. Look at its status there first.',
    409,
  )
  const now = Date.now()
  // One whose time just came starts right away.
  const limits = limitsOn(
    e,
    job.owner,
    to.provider,
    to.external,
    Math.max(due, now),
    job.id,
  )
  const [taken] = await e.DB.batch([
    e.DB.prepare(
      `INSERT INTO publish_jobs(id,owner,post,provider,mode,asset,external,label,metadata,status,due,updated)
 SELECT ?,owner,post,?,mode,?,?,?,?,'scheduled',?,? FROM publish_jobs WHERE id=? AND version=? AND status='scheduled'
 AND EXISTS(SELECT 1 FROM posts WHERE posts.id=publish_jobs.post AND deleted IS NULL)${within(limits)}
 ON CONFLICT(post,provider,mode,external) WHERE external!='' DO UPDATE SET asset=excluded.asset,label=excluded.label,metadata=excluded.metadata,
 status='scheduled',due=excluded.due,updated=excluded.updated,version=version+1,dispatched=NULL,checkpoint='{}',started=NULL,reason=NULL,fix=NULL,tries=0
 WHERE status='canceled' AND version=?`,
    ).bind(
      crypto.randomUUID(),
      to.provider,
      next.a.id,
      to.external,
      next.account.label,
      next.metadata,
      due,
      now,
      job.id,
      job.version,
      ...values(limits),
      earlier?.version ?? 0,
    ),
    e.DB.prepare(
      `UPDATE publish_jobs SET status='canceled',reason='Moved to another account.',version=version+1,updated=? WHERE id=? AND version=? AND changes()=1`,
    ).bind(now, job.id, job.version),
  ])
  if (!taken.meta.changes) await explain(e, limits)
  check(
    taken.meta.changes,
    'This post has changed meanwhile, or is already being published. Look at its status first.',
    409,
  )
  return createDb(e.DB)
    .select({ id: jobs.id, version: jobs.version })
    .from(jobs)
    .where(same)
    .get()
}
export function jobRoutes(app: Hono<AppEnv>) {
  app.get('/api/jobs/:id/attempts', async (c) => {
    const rows = await createDb(c.env.DB)
      .select({
        version: attempts.version,
        at: attempts.at,
        status: attempts.status,
        reason: attempts.reason,
      })
      .from(attempts)
      .innerJoin(jobs, eq(jobs.id, attempts.job))
      .where(
        and(
          eq(jobs.owner, c.var.user.id),
          eq(jobs.mode, mode(c.env)),
          eq(jobs.id, c.req.param('id')),
        ),
      )
      .orderBy(desc(attempts.id))
      .limit(100)
    return c.json(rows)
  })
  app.get('/api/jobs', async (c) => {
    // The calendar can ask for one stretch of time, and the studio for the
    // platforms and accounts it shows.
    const { from, to, in: shown } = c.req.query()
    const span =
      from === undefined && to === undefined ? [] : [from, to].map(Number)
    check(
      span.every(Number.isFinite) && !(span[0] > span[1]),
      'Choose a start and an end',
    )
    const { results } = await c.env.DB.prepare(
      `SELECT j.id,j.post,j.provider,j.external,j.label,j.status,j.version,j.due,j.reason,j.fix,j.remote,j.link,j.updated,p.deleted IS NOT NULL AS gone,
 CASE WHEN j.status='uploading' THEN json_extract(j.checkpoint,'$.at')*100/a.size END AS uploaded,
 CASE WHEN j.status='uploading' THEN json_extract(j.checkpoint,'$.again') END AS again,
 CASE j.provider WHEN 'youtube' THEN json_extract(j.metadata,'$.title') ELSE a.name END AS title,
 json_extract(j.metadata,CASE j.provider WHEN 'youtube' THEN '$.thumbnail.id' WHEN 'linkedin' THEN '$.still.id' ELSE '$.cover.id' END) AS cover,
 CASE WHEN j.status IN ('scheduled','uploading','processing') THEN j.asset END AS video,
 CASE WHEN j.status IN ('scheduled','uploading','processing') THEN substr(json_extract(j.metadata,CASE j.provider WHEN 'youtube' THEN '$.description' WHEN 'linkedin' THEN '$.commentary' ELSE '$.caption' END),1,180) END AS excerpt,
 CASE WHEN j.status='scheduled' THEN j.metadata END AS metadata,CASE WHEN j.status='scheduled' THEN p.draft END AS draft,c.id AS account
 FROM publish_jobs j JOIN media_assets a ON a.id=j.asset JOIN posts p ON p.id=j.post
 LEFT JOIN connected_accounts c ON c.owner=j.owner AND c.provider=j.provider AND c.mode=j.mode AND c.external=j.external
 WHERE j.owner=? AND j.mode=?${span.length ? ' AND j.due>=? AND j.due<?' : ''}${shown ? ' AND EXISTS(SELECT 1 FROM json_each(?) WHERE value IN (j.provider,c.id))' : ''} ORDER BY j.status IN ('scheduled','uploading','processing') DESC,j.updated DESC LIMIT 500`,
    )
      .bind(
        c.var.user.id,
        mode(c.env),
        ...span,
        ...(shown ? [JSON.stringify(shown.split(','))] : []),
      )
      .all<Row>()
    const parsedDrafts = new Map<string, Draft>()
    return c.json(
      results.map(({ metadata, draft, ...j }) => {
        let outdated = false,
          dropped = false
        if (metadata && draft) {
          let parsed = parsedDrafts.get(draft)
          if (!parsed) {
            parsed = JSON.parse(draft) as Draft
            parsedDrafts.set(draft, parsed)
          }
          dropped =
            !!j.account &&
            !(
              parsed[provider.parse(j.provider)] &&
              parsed.channels?.some((c) => c.id === j.account)
            )
          outdated = !same(
            j.provider,
            JSON.parse(metadata),
            contentFor(parsed, j.account ?? undefined),
          )
        }
        return {
          ...j,
          // The draft was edited after this post was scheduled.
          outdated,
          // The draft no longer goes to this account, but this post still does.
          dropped,
        }
      }),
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
      'This draft was changed in another tab or device. Open it again from Drafts, then confirm it.',
      409,
    )
    const id = crypto.randomUUID(),
      now = Date.now()
    check(!due || due > now, 'Choose a future start time')
    const limits = limitsOn(e, owner, p, external, due ?? now)
    const r = await e.DB.prepare(
      `INSERT INTO publish_jobs(id,owner,post,provider,mode,asset,external,label,metadata,status,due,updated,checkpoint)
 SELECT ?,?,?,?,?,?,?,?,?,'scheduled',?,?,? WHERE EXISTS(SELECT 1 FROM posts WHERE id=? AND deleted IS NULL)${within(limits)} ON CONFLICT(post,provider,mode,external) WHERE external!='' DO NOTHING`,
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
        ...values(limits),
      )
      .run()
    if (r.meta.changes) {
      c.executionCtx.waitUntil(start(e, id, 1, due ?? now))
      return c.json({ id })
    }
    const job = await createDb(e.DB)
      .select({
        id: jobs.id,
        metadata: jobs.metadata,
        asset: jobs.asset,
        due: jobs.due,
        status: jobs.status,
      })
      .from(jobs)
      .where(
        and(
          eq(jobs.post, post),
          eq(jobs.provider, p),
          eq(jobs.owner, owner),
          eq(jobs.mode, mode(e)),
          eq(jobs.external, external),
        ),
      )
      .get()
    if (!job) await explain(e, limits)
    check(job, 'Draft not found', 404)
    // Sending the same request twice is fine. A different one didn't happen.
    check(
      job.metadata === metadata &&
        job.asset === a.id &&
        (due ? job.due === due : job.due <= Date.now()) &&
        job.status !== 'failed' &&
        job.status !== 'canceled',
      'This draft was already sent to this account. Look at its status before you try again.',
      409,
    )
    return c.json({ id: job.id })
  })

  app.patch('/api/jobs/:id', async (c) => {
    const { version, action, due, snapshot, to } = await input(
      c,
      z.object({
        version: z.int().positive(),
        action: z.enum(['cancel', 'edit', 'move', 'retry', 'resume', 'switch']),
        due: z.int().positive().max(8640000000000000).optional(),
        snapshot: draft.optional(),
        // The account that takes over, for a switch.
        to: z.object({ provider, external: z.string().min(1) }).optional(),
      }),
    )
    const e = c.env,
      owner = c.var.user.id,
      id = c.req.param('id')
    const job = await createDb(e.DB)
      .select()
      .from(jobs)
      .where(
        and(eq(jobs.id, id), eq(jobs.owner, owner), eq(jobs.mode, mode(e))),
      )
      .get()
    check(job, 'Job not found', 404)
    const cancel = action === 'cancel',
      resume = action === 'resume',
      retry = action === 'retry',
      move = action === 'move',
      change = action === 'switch'
    check(!move || due, 'Choose a new time')
    const expected = resume
      ? ['attention']
      : retry
        ? ['failed', 'canceled']
        : ['scheduled']
    check(
      expected.includes(job.status) && job.version === version,
      'This post has changed meanwhile. Look at its status, then try again.',
      409,
    )
    const started = begun(job.checkpoint)
    // A resumed job can be canceled after the provider already has its video.
    check(
      job.status !== 'canceled' || !started,
      'This post may already have started. Check the provider, then create a new post.',
      409,
    )
    // It continues with the content the provider already has.
    check(
      (action !== 'edit' && !move && !change) || !started,
      'This post has already started, so it can’t be changed.',
      409,
    )
    if (resume) {
      check(
        job.fix,
        'Check the provider, then create a new post to publish it again.',
        409,
      )
      await connection(e, owner, job.provider, job.external)
    }
    let raw = job.metadata,
      media = job.asset,
      target = { external: job.external, label: job.label }
    // A post that continues took its place when it began.
    const continues = resume && started
    const time = continues ? job.due : (due ?? Date.now())
    // One that keeps its time may be confirmed just as that time comes.
    const keeps = !move && job.status === 'scheduled' && due === job.due
    if (!cancel && !resume)
      check(!due || keeps || due > Date.now(), 'Choose a future start time')
    if (change) {
      check(to, 'Choose the account that takes over')
      check(
        to.provider !== job.provider || to.external !== job.external,
        'This post is already scheduled for that account.',
      )
      const next = await handOver(e, job, to, snapshot, time)
      if (next) c.executionCtx.waitUntil(start(e, next.id, next.version, time))
      return c.json({ ok: true })
    }
    const p = provider.parse(job.provider)
    const limits =
      cancel || continues || (job.status === 'scheduled' && time === job.due)
        ? []
        : limitsOn(e, owner, p, job.external, time, id)
    if (resume && job.provider === 'youtube' && job.mode === 'live') {
      const today = dayOf(Date.now())
      limits.push({
        sql: ended('attention'),
        args: [owner, job.mode, midnight(today), midnight(shift(today, 1)), rechecks],
        message:
          'You’ve checked YouTube posts too often today. Look at them on YouTube, or check again after midnight Pacific time.',
      })
    }
    // Moving keeps the text, cover and video that were confirmed.
    if (!cancel && !resume && !move) {
      const next = await validate(e, owner, job.post, p, job.external)
      check(
        JSON.stringify(snapshot) === next.raw,
        'This draft was changed in another tab or device. Open it again from Drafts, then confirm it.',
        409,
      )
      raw = next.metadata
      media = next.a.id
      target = next.account
    }
    const r = await e.DB.prepare(
      `UPDATE publish_jobs SET status=?,asset=?,metadata=?,external=?,label=?,due=?,version=version+1,updated=?,dispatched=NULL,checkpoint=?,started=NULL,reason=NULL,fix=NULL,tries=0
 WHERE id=? AND owner=? AND version=? AND status=? AND EXISTS(SELECT 1 FROM posts WHERE posts.id=publish_jobs.post AND deleted IS NULL)${within(limits)}`,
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
        ...values(limits),
      )
      .run()
    if (!r.meta.changes) await explain(e, limits)
    check(
      r.meta.changes,
      'This post has changed meanwhile, or is already being published. Look at its status first.',
      409,
    )
    if (!cancel) c.executionCtx.waitUntil(start(e, id, version + 1, time))
    return c.json({ ok: true })
  })
}
