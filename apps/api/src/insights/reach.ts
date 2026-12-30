import { and, eq, gte } from 'drizzle-orm'
import { access, mode } from '../accounts/accounts'
import { createDb } from '../db'
import { reachDays, type connections } from '../db/schema'
import { report } from '../shared'
import { dayOf, type Detail } from './statistics'

// How often a thumbnail was seen, and how many of those led to a view. YouTube
// only gives this as a file a day, from the day somebody first orders it.
type Env = CloudflareBindings
type Account = typeof connections.$inferSelect
const day = 86400000
// YouTube data has to be refreshed or deleted within 30 days.
export const reachKept = 28
const base = 'https://youtubereporting.googleapis.com/v1/'
const kind = 'channel_reach_basic_a1'
// A new order can bring a month of files at once.
const filesAtOnce = 10

async function ask(token: string, url: string, body?: object) {
  // The address of a file comes from an answer, and the token goes along.
  if (!url.startsWith(base)) throw Error('Unexpected address')
  return fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  })
}
async function read(token: string, path: string, body?: object) {
  const r = await ask(token, base + path, body)
  if (!r.ok) throw await problem(r)
  return r.json<any>()
}
// Google says why, such as that this part of its API isn't turned on.
async function problem(r: Response) {
  const error = (await r.json<any>().catch(() => null))?.error
  const reasons = (error?.errors ?? []).map((x: any) => x.reason)
  return Error(
    ['Reach: HTTP ' + r.status, ...reasons, error?.message]
      .filter(Boolean)
      .join(' '),
  )
}
async function order(token: string): Promise<string> {
  // A channel that comes back still has its order, and can't place a second.
  const { jobs = [] } = await read(token, 'jobs')
  const mine = jobs.find((j: any) => j.reportTypeId === kind)
  const job =
    mine ?? (await read(token, 'jobs', { reportTypeId: kind, name: 'PostDrop' }))
  if (!job.id) throw Error('Reach: no order')
  return String(job.id)
}

type Seen = { video: string; impressions: number; rate: number | null }
const lineBreakRe = /\r?\n/
const dateCompactRe = /^(\d{4})(\d\d)(\d\d)$/
// Every file holds one day of one channel. None of its values has a comma.
export function parse(csv: string): { day: string; rows: Seen[] } | null {
  const lines = csv.trim().split(lineBreakRe)
  if (lines.length < 2) return null
  const names = lines[0].split(',')
  const dateIdx = names.indexOf('date')
  const videoIdx = names.indexOf('video_id')
  const impIdx = names.indexOf('video_thumbnail_impressions')
  const ctrIdx = names.indexOf('video_thumbnail_impressions_ctr')
  if (dateIdx < 0 || videoIdx < 0 || impIdx < 0 || ctrIdx < 0) return null
  const firstCells = lines[1].split(',')
  const firstDate = firstCells[dateIdx] ?? ''
  const found = dateCompactRe.exec(firstDate)
  if (!found) return null
  let aboveOne = false
  const rows: Seen[] = []
  for (let i = 1; i < lines.length; i++) {
    const cells = i === 1 ? firstCells : lines[i].split(',')
    if ((cells[dateIdx] ?? '') !== firstDate) continue
    const video = cells[videoIdx] ?? ''
    if (!video) continue
    const impressions = Number(cells[impIdx] ?? '')
    if (!(impressions > 0)) continue
    const ctrText = (cells[ctrIdx] ?? '').trim()
    const ctr = ctrText === '' ? NaN : Number(ctrText)
    if (ctr > 1) aboveOne = true
    rows.push({ video, impressions, rate: Number.isFinite(ctr) ? ctr : null })
  }
  // Google calls it a percentage, but defines it as clicks by impressions.
  // Nothing above 1 means that it's the latter.
  if (!aboveOne)
    for (let i = 0; i < rows.length; i++)
      if (rows[i].rate !== null) rows[i].rate = rows[i].rate! * 100
  return { day: `${found[1]}-${found[2]}-${found[3]}`, rows }
}

type File = { startTime: string; createTime: string; downloadUrl: string }
async function files(token: string, job: string, seen: string | null) {
  const found: File[] = []
  const startTimeAtOrAfter = new Date(
    Date.now() - reachKept * day,
  ).toISOString()
  let page = ''
  do {
    const r = await ask(
      token,
      base +
        `jobs/${encodeURIComponent(job)}/reports?` +
        new URLSearchParams({
          startTimeAtOrAfter,
          ...(seen && { createdAfter: seen }),
          ...(page && { pageToken: page }),
        }),
    )
    if (r.status === 404) return null
    if (!r.ok) throw await problem(r)
    const { reports = [], nextPageToken = '' } = await r.json<any>()
    found.push(...reports)
    page = nextPageToken
  } while (page && found.length < 500)
  return found
    .filter((f) => !seen || f.createTime > seen)
    .sort((a, b) => (a.createTime < b.createTime ? -1 : 1))
}
async function update(e: Env, a: Account, order_: Order) {
  const token = await access(e, a)
  const job = order_.job ?? (await order(token))
  const save = (job: string | null, seen: string | null) =>
    e.DB.prepare('UPDATE reach_orders SET job=?,seen=? WHERE account=?').bind(
      job,
      seen,
      a.id,
    )
  if (!order_.job) await save(job, order_.seen).run()
  const list = await files(token, job, order_.seen)
  // The order is gone at YouTube, so the next run places a new one.
  if (!list) {
    await save(null, null).run()
    return
  }
  for (const f of list.slice(0, filesAtOnce)) {
    const r = await ask(token, f.downloadUrl)
    if (!r.ok) throw await problem(r)
    const file = parse(await r.text())
    await e.DB.batch([
      ...(file
        ? [
            // YouTube corrects a day by sending all of it again.
            e.DB.prepare('DELETE FROM reach_days WHERE account=? AND day=?').bind(
              a.id,
              file.day,
            ),
            e.DB.prepare(
              // The account may have been disconnected meanwhile.
              `INSERT OR REPLACE INTO reach_days(account,day,video,impressions,rate)
 SELECT c.id,?,json_extract(value,'$.video'),json_extract(value,'$.impressions'),json_extract(value,'$.rate')
 FROM json_each(?) JOIN connected_accounts c ON c.id=?`,
            ).bind(
              file.day,
              JSON.stringify(
                file.rows
                  .sort((x, y) => y.impressions - x.impressions)
                  .slice(0, 5000),
              ),
              a.id,
            ),
          ]
        : []),
      save(job, f.createTime),
    ])
  }
}
type Order = { job: string | null; seen: string | null }
// Runs with the cron. Each channel is looked at a few times a day.
export async function collect(e: Env) {
  if (mode(e) !== 'live') return
  const now = Date.now()
  const { results } = await e.DB.prepare(
    `SELECT c.*,o.job,o.seen FROM connected_accounts c LEFT JOIN reach_orders o ON o.account=c.id
 WHERE c.provider='youtube' AND c.mode='live' AND c.insights=1 AND c.problem IS NULL AND coalesce(o.attempted,0)<?
 ORDER BY coalesce(o.attempted,0) LIMIT 3`,
  )
    .bind(now - 6 * 3600000)
    .all<Account & Order>()
  if (!results.length) return
  // First, so one that fails can't hold up the others.
  await e.DB.batch(
    results.map((a) =>
      e.DB.prepare(
        'INSERT INTO reach_orders(account,attempted) SELECT id,? FROM connected_accounts WHERE id=? ON CONFLICT DO UPDATE SET attempted=excluded.attempted',
      ).bind(now, a.id),
    ),
  )
  await Promise.all(
    results.map((a) =>
      // Nothing is flagged. The weekly check does that when access is gone.
      update(e, a, { job: a.job, seen: a.seen }).catch((error) =>
        report('reach', error, { account: a.id }),
      ),
    ),
  )
}

// Whether YouTube took the order, since it counts nothing before that.
export const counting = async (e: Env, account: string) =>
  !!(await e.DB.prepare(
    'SELECT 1 FROM reach_orders WHERE account=? AND job IS NOT NULL',
  )
    .bind(account)
    .first())
export async function reachOf(
  e: Env,
  account: string,
  video: string,
  from: string,
): Promise<NonNullable<Detail['reach']>> {
  return createDb(e.DB)
    .select({
      day: reachDays.day,
      impressions: reachDays.impressions,
      rate: reachDays.rate,
    })
    .from(reachDays)
    .where(
      and(
        eq(reachDays.account, account),
        eq(reachDays.video, video),
        gte(reachDays.day, from),
        // Those the cron is about to delete.
        gte(reachDays.day, dayOf(Date.now() - reachKept * day)),
      ),
    )
    .orderBy(reachDays.day)
}
