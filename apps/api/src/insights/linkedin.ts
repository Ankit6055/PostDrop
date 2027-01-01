import type { connections } from '../db/schema'
import { api, linkTo, postUrn } from '../linkedin'
import { number, some, type Ask } from './ask'
import {
  daysIn,
  period,
  shift,
  spans,
  type Detail,
  type Latest,
  type Overview,
  type Post,
  type Posts,
  type Span,
  type Stats,
} from './statistics'

// LinkedIn answers one number per question, and only about the member as a whole
// or a post whose name is known. It doesn't list anyone's posts, so those shown
// are the ones that were published here.
type Env = CloudflareBindings
type Account = typeof connections.$inferSelect

const totals = {
  views: 'IMPRESSION',
  reach: 'MEMBERS_REACHED',
  likes: 'REACTION',
  comments: 'COMMENT',
  shares: 'RESHARE',
  saves: 'POST_SAVE',
}
// The others have no numbers for single days.
const perDay = {
  views: 'IMPRESSION',
  likes: 'REACTION',
  comments: 'COMMENT',
  shares: 'RESHARE',
}
const inList = {
  views: 'IMPRESSION',
  likes: 'REACTION',
  comments: 'COMMENT',
  shares: 'RESHARE',
}
const ofOne = {
  ...inList,
  reach: 'MEMBERS_REACHED',
  saves: 'POST_SAVE',
  sends: 'POST_SEND',
}
const video = { plays: 'VIDEO_PLAY' }
const wholeVideo = {
  ...video,
  viewers: 'VIDEO_VIEWER',
  minutes: 'VIDEO_WATCH_TIME',
}
const date = (day: string) => {
  const [year, month, dayOfMonth] = day.split('-').map(Number)
  return `(year:${year},month:${month},day:${dayOfMonth})`
}
// The end isn't part of it.
const within = ({ from, to }: Span) =>
  `&dateRange=(start:${date(from)},end:${date(shift(to, 1))})`
const about = (urn?: string) =>
  urn
    ? `q=entity&entity=(${urn.split(':')[2] === 'share' ? 'share' : 'ugc'}:${encodeURIComponent(urn)})`
    : 'q=me'
const elements = async (ask: Ask, path: string): Promise<any[]> => {
  const answer = await ask(api + path)
  return Array.isArray(answer?.elements) ? answer.elements : []
}
const question = (type: string, urn?: string, span?: Span) =>
  `${type.startsWith('VIDEO_') ? 'memberCreatorVideoAnalytics' : 'memberCreatorPostAnalytics'}?${about(urn)}&queryType=${type}${span ? within(span) : ''}`

async function total(ask: Ask, type: string, urn?: string, span?: Span) {
  const [row] = await elements(ask, question(type, urn, span) + '&aggregation=TOTAL')
  const n = number(row?.count)
  // Watch time comes in milliseconds.
  return n !== null && type === 'VIDEO_WATCH_TIME' ? n / 60000 : n
}
async function each(ask: Ask, type: string, span: Span, urn?: string) {
  // A page has ten days otherwise.
  const rows = await elements(
    ask,
    question(type, urn, span) + '&aggregation=DAILY&count=100',
  )
  const found = new Map<string, number | null>()
  for (const row of rows) {
    const { year, month, day } = row.dateRange?.start ?? {}
    found.set(
      [year, month, day].map((x) => String(x).padStart(2, '0')).join('-'),
      number(row.count),
    )
  }
  return daysIn(span).map((day) => found.get(day) ?? null)
}
async function named<T>(
  ask: Ask,
  names: Record<string, string>,
  read: (type: string) => Promise<T>,
  otherwise: T,
  part: string,
): Promise<Record<string, T>> {
  return Object.fromEntries(
    await Promise.all(
      Object.entries(names).map(async ([name, type]) => [
        name,
        await ask.optional(read(type), otherwise, part),
      ]),
    ),
  )
}
const interactions = (s: Stats) => {
  const list = [s.likes, s.comments, s.shares, s.saves]
  const has = list.filter((n): n is number => typeof n === 'number')
  return has.length ? has.reduce((a, n) => a + n, 0) : null
}
async function followers(ask: Ask) {
  const [row] = await elements(ask, 'memberFollowersCount?q=me')
  return number(row?.memberFollowersCount)
}

export async function overview(ask: Ask, days: number): Promise<Overview> {
  const { now, before } = spans('linkedin', days)
  const sums = (span: Span, names: Record<string, string> = totals) =>
    named(ask, names, (type) => total(ask, type, undefined, span), null, 'totals')
  // Refused, this says that statistics weren't allowed at all.
  const views = await total(ask, totals.views, undefined, now)
  const { views: _, ...others } = totals
  const [current, earlier, daily, count] = await Promise.all([
    sums(now, others),
    sums(before),
    named(ask, perDay, (type) => each(ask, type, now), [], 'daily'),
    ask.optional(followers(ask), null, 'followers'),
  ])
  const both = { views, ...current, interactions: interactions(current) }
  const had: Stats = { ...earlier, interactions: interactions(earlier) }
  return {
    ...now,
    followers: count,
    totals: Object.fromEntries(
      Object.entries(both).map(([name, n]) => [
        name,
        { now: n, before: had[name] },
      ]),
    ),
    daily: Object.fromEntries(
      Object.entries(daily).filter(([, list]) => list.some((n) => n !== null)),
    ),
    sources: [],
  }
}

type Row = { remote: string; due: number; text: string | null }
const ours = `FROM publish_jobs WHERE owner=? AND mode='live' AND provider='linkedin' AND external=? AND status='published' AND remote IS NOT NULL`
const fields = `remote,due,json_extract(metadata,'$.commentary') AS text`
const postOf = (r: Row, stats: Stats): Post => ({
  id: r.remote,
  title: r.text?.trim().split('\n')[0].slice(0, 200) ?? '',
  kind: 'video',
  at: r.due,
  link: linkTo(r.remote),
  image: '',
  stats,
})
const statsOf = async (ask: Ask, urn: string, names: Record<string, string>) => {
  const stats: Stats = await named(
    ask,
    names,
    (type) => total(ask, type, urn),
    null,
    'numbers',
  )
  return { ...stats, interactions: interactions(stats) }
}
const measured = async (ask: Ask, rows: Row[]) => {
  const stats = await some(ask, rows, (r) =>
    statsOf(ask, r.remote, { ...inList, ...video }),
  )
  return rows.map((r, i) => postOf(r, stats[i] ?? {}))
}

// Each takes five questions, and one request has fewer than 50.
const page = 8
export async function posts(
  e: Env,
  a: Account,
  ask: Ask,
  days: number,
  since: number,
  older?: number,
): Promise<Posts> {
  const { results } = await e.DB.prepare(
    `SELECT ${fields} ${ours} AND due>=? AND due<? ORDER BY due DESC LIMIT ${page + 1}`,
  )
    .bind(a.owner, a.external, since, older ?? Date.now() + 1)
    .all<Row>()
  const more = results.length > page
  const all = results.slice(0, page)
  // The next page starts before a time, so posts of the same time stay together.
  const cut = more ? results[page].due : 0
  const whole = all.filter((r) => r.due !== cut)
  const shown = whole.length ? whole : all
  return {
    ...period('linkedin', days),
    posts: await measured(ask, shown),
    more,
    ...(more && { older: shown.at(-1)!.due }),
  }
}
export async function latest(e: Env, a: Account, ask: Ask): Promise<Latest> {
  const { results } = await e.DB.prepare(
    `SELECT ${fields} ${ours} ORDER BY due DESC LIMIT 5`,
  )
    .bind(a.owner, a.external)
    .all<Row>()
  const [list, count] = await Promise.all([
    measured(ask, results),
    ask.optional(followers(ask), null, 'followers'),
  ])
  return { posts: list, followers: count }
}
export const isPost = (post: string) => postUrn.test(post)
export async function detail(
  e: Env,
  a: Account,
  ask: Ask,
  days: number,
  urn: string,
): Promise<Detail | null> {
  const row = await e.DB.prepare(`SELECT ${fields} ${ours} AND remote=?`)
    .bind(a.owner, a.external, urn)
    .first<Row>()
  if (!row) return null
  const span = period('linkedin', days)
  const [stats, daily] = await Promise.all([
    statsOf(ask, urn, { ...ofOne, ...wholeVideo }),
    named(
      ask,
      { ...video, likes: 'REACTION', comments: 'COMMENT', shares: 'RESHARE' },
      (type) => each(ask, type, span, urn),
      [],
      'daily',
    ),
  ])
  if (Object.values(stats).every((n) => n === null)) ask.nothing()
  return {
    ...span,
    post: postOf(row, stats),
    now: stats,
    readings: [],
    daily: Object.fromEntries(
      Object.entries(daily).filter(([, list]) => list.some((n) => n !== null)),
    ),
  }
}
