import type { Context, Hono } from 'hono'
import { z } from 'zod'
import { access, mode } from '../accounts/accounts'
import { and, eq } from 'drizzle-orm'
import { createDb } from '../db'
import { connections } from '../db/schema'
import type { AppEnv } from '../index'
import { asker, denied, Limited, odd, outage, partly, type Ask } from './ask'
import { published, readings, record } from './history'
import * as instagram from './instagram'
import { filled, keep, moved, patched, recall, rest, resting } from './kept'
import { remember } from './stories'
import * as youtube from './youtube'
import * as sample from './sample'
import { check, Refusal, report } from '../shared'
import {
  began,
  daysIn,
  period,
  type Audience,
  type Days,
  type Detail,
  type Latest,
  type Overview,
  type Post,
  type Posts,
  type Span,
  type Stories,
  type Total,
} from './statistics'

type Env = CloudflareBindings
type Account = typeof connections.$inferSelect

const minute = 60000
// How long an answer stands. The reports change a few times a day at most, and
// what is counted right now all the time.
const fresh = {
  reports: 15 * minute,
  one: 5 * minute,
  now: 2 * minute,
  // Posts beyond the newest ones hardly change, and each takes a call.
  older: 60 * minute,
  people: 6 * 60 * minute,
}
// Asking by hand gets a newer one, but not over and over. One with gaps is worth
// another try as soon.
const again = minute

type Question = {
  a: Account
  days: number
  // One post, or where the older ones begin.
  post: string
  older?: number
  // Whether somebody pressed a button for it.
  again: boolean
}
type Kind<T> = {
  // Its name among the kept answers. Those for one period differ by it.
  name: (q: Question) => string
  fresh: number
  only?: 'instagram' | 'youtube'
  sample: (q: Question) => T
  live: (e: Env, q: Question, ask: Ask) => Promise<T>
}
// What any of the answers can have.
type Found = Record<string, any> & {
  problem?: string
  // The parts that couldn't be read this time.
  missing?: string[]
  // Since when the oldest number in it is known, if some of them are older.
  known?: number
  posts?: Post[]
  post?: Post
}
// What isn't about a period.
const lasting = ['followers', 'posts', 'post', 'now']
const counters = ['numbers', 'now']
// What is counted for all of its days together.
const whole = ['totals', 'places', 'subscribed', 'interacted', 'interactors']
const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y)
const any = (x: unknown): boolean =>
  typeof x === 'number'
    ? x > 0
    : typeof x === 'object' && x !== null && Object.values(x).some(any)
// A zero is an answer too.
const counted = (x: Found) =>
  Object.values<Total>(x.totals ?? {}).some(({ now }) => now !== null)
const lost = (x: Found) =>
  (x.without ?? []).reduce((n: number, s: Span) => n + daysIn(s).length, 0)
// Puts what is known from the last time in place of what couldn't be read. After
// a day, that's too old to pass for what there is now.
function mended(
  got: Found,
  empty: string[],
  kept: { at: number; data: Found } | undefined,
) {
  const at = Date.now()
  const known = kept?.data.known ?? kept?.at ?? at
  if (!kept || at - known > 24 * 60 * minute) return { ...got, known: at }
  const { data: had } = kept
  const { rolling } = got
  // Another period has other numbers.
  const alike = had.from === got.from && had.to === got.to
  const missing = new Set([
    ...(got.missing ?? []),
    // It's quite usual that not much happened in the last 24 hours.
    ...(rolling ? empty.filter((name) => counters.includes(name)) : empty),
  ])
  let found = got
  // The same days had more numbers a moment ago, so some are only gone for now.
  // The ones from then belong together.
  if (
    alike &&
    !rolling &&
    any(had.totals) &&
    (!counted(got) || lost(got) > lost(had))
  ) {
    found = { ...got, without: had.without }
    for (const name of whole) {
      missing.add(name)
      found[name] = undefined
    }
  }
  const out: Found = { ...found, known }
  const has = (name: string) => missing.has(name)
  let filledIn = false
  const fill = (name: string, value: unknown) => {
    if (same(value, out[name])) return
    // What the platform sent last time it does have, so it's out of order.
    filledIn = true
    // Another 24 hours have other numbers too.
    if (lasting.includes(name) || !(name === 'day' || rolling)) out[name] = value
  }
  for (const name of missing)
    if (name === 'posts' || name === 'now') continue
    // Sums of other days don't go with the ones there are.
    else if (whole.includes(name) && !same(had.without, found.without)) continue
    else if (alike || lasting.includes(name))
      fill(name, patched(found[name], had[name]))
    // A new day has begun since, but the others are still the same.
    else if (name === 'daily' && had.daily && !rolling)
      fill(name, patched(found.daily, moved(had as Overview, got as Overview)))
  if (found.posts && (has('numbers') || has('posts')))
    fill('posts', filled(found.posts, had.posts, alike && has('posts')))
  if (found.post && had.post && has('now')) {
    fill('post', filled([found.post], [had.post])[0])
    fill('now', patched(found.now, had.now))
  }
  // One day later, it's no account without numbers either.
  const gone =
    !rolling &&
    empty.includes('totals') &&
    !counted(out) &&
    (any(had.totals) || (!!had.problem && !!had.missing?.includes('totals')))
  if (gone) {
    // Whether that's right can't be known.
    out.problem ??=
      'Instagram sent no numbers this time, although it had some before. PostDrop asks again in a few minutes.'
    out.missing = [...new Set([...(got.missing ?? []), 'totals'])]
  } else if (filledIn) {
    out.problem ??= partly()
    out.missing = [...missing]
  } else out.known = at
  return out
}

export function insightRoutes(app: Hono<AppEnv>) {
  async function question(c: Context<AppEnv>): Promise<Question> {
    const e = c.env
    const days = z
      .enum(['1', '7', '30', '90'])
      .safeParse(c.req.query('days') ?? '30')
    check(days.success, 'Choose 1, 7, 30 or 90 days')
    const older = z.coerce
      .number()
      .int()
      .min(1e12)
      .max(1e13)
      .optional()
      .safeParse(c.req.query('older'))
    check(older.success, 'Choose where to go on')
    const a = await createDb(e.DB)
      .select()
      .from(connections)
      .where(
        and(
          eq(connections.id, c.req.param('id')!),
          eq(connections.owner, c.var.user.id),
          eq(connections.mode, mode(e)),
        ),
      )
      .get()
    check(a, 'This account is no longer connected.', 404)
    check(
      days.data !== '1' || a.provider === 'instagram',
      'YouTube takes up to three days to count views. Choose 7, 30 or 90 days.',
    )
    const post = c.req.param('post') ?? ''
    // Goes into an address, or a filter that takes more than one name.
    const valid =
      a.mode === 'demo' || a.provider === 'youtube'
        ? youtube.videoId.safeParse(post).success
        : instagram.mediaId.test(post)
    check(!post || valid, 'Choose a post')
    return {
      a,
      days: Number(days.data),
      post,
      older: older.data,
      again: !!c.req.query('fresh'),
    }
  }
  const answer = <T extends object>(path: string, kind: Kind<T>) =>
    app.get('/api/analytics/:id' + path, async (c) => {
      const e = c.env
      const q = await question(c)
      const { a } = q
      check(
        !kind.only || kind.only === a.provider,
        'This account doesn’t have these statistics',
      )
      if (a.mode === 'demo')
        return c.json({ ...kind.sample(q), at: Date.now(), sample: true })
      if (!a.insights) throw denied()
      const name = kind.name(q)
      const kept = await recall(e, a, name)
      const old = kept && { ...kept.data, at: kept.at }
      // The last 24 hours move on all the time.
      const usual = q.days > 1 ? kind.fresh : Math.min(kind.fresh, fresh.one)
      const limit =
        q.again || kept?.data.problem
          ? again
          : q.older
            ? fresh.older
            : kept?.data.missing
              ? Math.min(usual, fresh.reports)
              : usual
      if (kept && Date.now() - kept.at < limit && !kept.data.left)
        return c.json(old)
      try {
        if (a.problem)
          throw new Refusal(
            'reconnect',
            'Reconnect this account to see its statistics.',
            409,
          )
        if (await resting(e, a)) throw new Limited()
        if (
          e.LIMITER &&
          !(await e.LIMITER.limit({ key: 'insights ' + a.owner })).success
        )
          throw new Refusal(
            'busy',
            'Too many requests. Wait a minute, then try again.',
            429,
          )
        const ask = asker(await access(e, a))
        const found: Found = await kind.live(e, q, ask)
        const gaps = ask.gaps()
        if (gaps?.limited) await rest(e, a)
        const { problem, missing } = gaps ?? {}
        const data = gaps
          ? mended(
              {
                ...(problem && { problem }),
                ...(missing?.length && { missing }),
                ...found,
              },
              gaps.empty,
              kept,
            )
          : found
        const at = Date.now()
        await keep(e, a, name, data, at)
        return c.json({ ...data, at })
      } catch (error) {
        // Its own refusals don't make it rest for longer.
        if (error instanceof Limited && !(await resting(e, a))) await rest(e, a)
        if (!old) throw error
        if (!(error instanceof Refusal))
          report('insights', error, { account: a.id })
        // Older numbers say more than an error does.
        return c.json({
          ...old,
          old: true,
          ...(error instanceof Refusal
            ? { problem: error.message, code: error.code }
            : {
                problem:
                  'These statistics couldn’t be updated. Try again later.',
              }),
        })
      }
    })
  // Where growth is kept, every look at a post counts.
  const grown = async <T extends { posts: Post[] }>(
    e: Env,
    a: Account,
    ask: Ask,
    data: T,
  ) => {
    // For YouTube, only the counters are what a post has right now.
    // Those of others may be from the last time, as if they had stopped growing.
    const stale = ask.gaps()?.missing.includes('shared')
    await record(
      e,
      a,
      data.posts.filter((p) =>
        a.provider === 'instagram' ? !(stale && p.by) : p.live,
      ),
    )
    return data
  }
  // Few accounts are collaborators on somebody's post, so those without one are
  // asked less often.
  async function shared({ a, again: asked }: Question, e: Env, ask: Ask) {
    const kept = await recall(e, a, 'shared')
    const had: Post[] | undefined = kept?.data.posts
    const limit = asked ? again : had?.length ? fresh.now : fresh.reports
    if (had && Date.now() - kept!.at < limit) return had
    const counted = !!had?.some((p) => p.stats.views !== null)
    const posts = await instagram.shared(e, a, ask, counted).catch((error) => {
      // Without any before, Instagram may not have this for the account.
      if (had?.length || !odd(error)) ask.lacks(error, 'shared')
      return had ?? []
    })
    if (!ask.gaps()?.missing.includes('shared'))
      await keep(e, a, 'shared', { posts })
    return posts
  }
  // Videos as they were when one of the lists was read, the newest list first.
  const listed = (e: Env, a: Account) => async (): Promise<Post[]> => {
    const kinds = ['latest', 'shelf', 'posts:7', 'posts:30', 'posts:90']
    const kept = await Promise.all(kinds.map((kind) => recall(e, a, kind)))
    return kept.flatMap((x) => x?.data.posts ?? [])
  }
  answer<Overview>('', {
    name: (q) => 'overview:' + q.days,
    fresh: fresh.reports,
    sample: (q) => sample.overview(q.a, q.days),
    live: (e, { a, days }, ask) =>
      a.provider === 'instagram'
        ? instagram.overview(e, a, ask, days)
        : youtube.overview(e, a, ask, days),
  })
  answer<Posts>('/posts', {
    name: (q) => `posts:${q.days}${q.older ? ':' + q.older : ''}`,
    fresh: fresh.reports,
    sample: (q) => sample.posts(q.a, q.days, q.older),
    live: async (e, q, ask) => {
      const { a, days, older } = q
      if (a.provider === 'youtube')
        return grown(e, a, ask, await youtube.posts(e, a, ask, days, listed(e, a)))
      const others = older ? [] : await shared(q, e, ask)
      const data = await instagram.posts(e, a, ask, days, older)
      const since = began(data)
      return grown(e, a, ask, {
        ...data,
        posts: instagram.merged(
          data.posts,
          others.filter((p) => p.at >= since),
        ),
      })
    },
  })
  answer<Detail>('/posts/:post', {
    name: (q) => `post:${q.post}:${q.days}`,
    fresh: fresh.one,
    sample: (q) => sample.detail(q.a, q.days, q.post),
    live: async (e, q, ask) => {
      const { a, days, post } = q
      const isThis = (p: Post) => p.id === post
      const known: Post[] = (await recall(e, a, 'shared'))?.data.posts ?? []
      // Somebody else's, whose statistics Instagram keeps from this account.
      const other = known.some(isThis)
        ? (await shared(q, e, ask)).find(isThis)
        : undefined
      const data = other
        ? { ...period(a.provider, days), post: other, now: other.stats }
        : a.provider === 'instagram'
          ? await instagram.detail(e, a, ask, days, post)
          : await youtube.detail(e, a, ask, days, post, listed(e, a))
      await grown(e, a, ask, { posts: [data.post] })
      return { ...data, readings: await readings(e, a.id, post) }
    },
  })
  answer<Latest>('/latest', {
    name: () => 'latest',
    fresh: fresh.now,
    sample: (q) => sample.latest(q.a),
    live: async (e, q, ask) => {
      const { a, again: asked } = q
      if (a.provider === 'instagram') {
        const others = await shared(q, e, ask)
        return grown(e, a, ask, await instagram.latest(e, a, ask, others))
      }
      const kept = await recall(e, a, 'shelf')
      const age = Date.now() - (kept?.at ?? 0)
      const had: youtube.Shelf | undefined = kept?.data
      const sent = await published(e, a, Date.now() - 2 * 24 * 60 * minute)
      // Something new was posted here, or may have been somewhere else.
      const soon = asked || sent.some((id) => !had?.ids.includes(id))
      const stands = soon
        ? again
        : // Only this tells how many are watching a live video.
          had?.posts.some((p) => p.state === 'live')
          ? fresh.now
          : 10 * minute
      const counters = async (shelf: youtube.Shelf) => {
        const data = await youtube.latest(e, a, ask, shelf)
        // Old counts would look as if the videos had stopped growing.
        return data.problem ? data : grown(e, a, ask, data)
      }
      if (had && age < stands) return counters(had)
      try {
        const { ids, ...shelf } = await youtube.shelf(e, a, ask, sent)
        await keep(e, a, 'shelf', { ...shelf, ids })
        return grown(e, a, ask, shelf)
      } catch (error) {
        // The counters have an allowance and an address of their own.
        const why = error instanceof Refusal && error.code
        const spent = why === 'busy' && !(error instanceof Limited)
        if (!had || !(spent || why === 'unavailable')) throw error
        return {
          problem: spent
            ? 'PostDrop can’t look for new videos until midnight Pacific time, since its YouTube allowance for today is used up.'
            : 'New videos may be missing, since YouTube’s list of them couldn’t be read just now. PostDrop tries again in a few minutes.',
          ...(await counters(had)),
        }
      }
    },
  })
  answer<Audience>('/audience', {
    name: () => 'audience',
    fresh: fresh.people,
    only: 'instagram',
    sample: (q) => sample.audience(q.a),
    live: (e, { a }, ask) => instagram.audience(e, a, ask),
  })
  answer<Stories>('/stories', {
    name: () => 'stories',
    fresh: fresh.now * 2,
    only: 'instagram',
    sample: (q) => sample.stories(q.a),
    live: async (e, { a }, ask) => {
      const now = await instagram.stories(e, a, ask)
      const all = await remember(e, a, now.posts)
      // With what PostDrop knew of those that came without numbers.
      const known = new Map(all.map((p) => [p.id, p]))
      const posts = now.posts.map((p) => known.get(p.id) ?? p)
      const numbers = (list: Post[]) =>
        list.flatMap((p) => Object.values(p.stats)).filter((n) => n != null)
      if (numbers(posts).length > numbers(now.posts).length)
        ask.lacks(outage(), 'numbers')
      const up = new Set(posts.map((p) => p.id))
      // Not all that are up are among them.
      const over = Date.now() - 24 * 60 * minute
      return {
        ...now,
        posts,
        earlier: all.filter((p) => p.at < over && !up.has(p.id)).slice(0, 20),
      }
    },
  })
  answer<Days>('/days', {
    name: (q) => 'days:' + q.days,
    fresh: fresh.reports,
    only: 'instagram',
    sample: (q) => sample.byDay(q.a, q.days),
    live: async (e, { a, days }, ask) => {
      const kept = await recall(e, a, 'days')
      const { data, known } = await instagram.byDay(
        e,
        a,
        ask,
        days,
        kept?.data ?? {},
      )
      await keep(e, a, 'days', known)
      return data
    },
  })
}
