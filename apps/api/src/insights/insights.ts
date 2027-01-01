import type { Context, Hono } from 'hono'
import { z } from 'zod'
import { access, mode, platformName, provider } from '../accounts/accounts'
import { and, eq } from 'drizzle-orm'
import { createDb } from '../db'
import { connections } from '../db/schema'
import type { AppEnv } from '../index'
import { asker, denied, Limited, odd, outage, partly, type Ask } from './ask'
import { published, readings, record } from './history'
import * as instagram from './instagram'
import * as linkedin from './linkedin'
import {
  filled,
  keep,
  moved,
  patched,
  recall,
  recallMany,
  rest,
  resting,
  restPause,
} from './kept'
import { remember } from './stories'
import * as youtube from './youtube'
import * as sample from './sample'
import { headersFor } from '../linkedin'
import { check, Refusal, report } from '../shared'
import {
  began,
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
  // A page takes up to 40 questions, and an app that LinkedIn is still looking
  // at may ask 100 a day about each member.
  // Posting needs some of them.
  linkedin: 3 * 60 * minute,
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
  only?: 'instagram'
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
  (x.without ?? []).reduce(
    (n: number, s: Span) =>
      n + Math.round((Date.parse(s.to) - Date.parse(s.from)) / 86400000) + 1,
    0,
  )
// Puts what is known from the last time in place of what couldn't be read. After
// a day, that's too old to pass for what there is now.
function mended(
  got: Found,
  empty: string[],
  kept: { at: number; data: Found } | undefined,
  name: string,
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
      `${name} sent no numbers this time, although it had some before. PostDrop asks again in a few minutes.`
    out.missing = [...new Set([...(got.missing ?? []), 'totals'])]
  } else if (filledIn) {
    out.problem ??= partly()
    out.missing = [...missing]
  } else out.known = at
  return out
}

const daysSchema = z.enum(['1', '7', '30', '90'])
const olderSchema = z.coerce.number().int().min(1e12).max(1e13).optional()
const listKinds = ['latest', 'shelf', 'posts:7', 'posts:30', 'posts:90']
function countStats(list: Post[]) {
  let n = 0
  for (const p of list)
    for (const v of Object.values(p.stats)) if (v != null) n++
  return n
}

export function insightRoutes(app: Hono<AppEnv>) {
  async function question(c: Context<AppEnv>): Promise<Question> {
    const e = c.env
    const days = daysSchema.safeParse(c.req.query('days') ?? '30')
    check(days.success, 'Choose 1, 7, 30 or 90 days')
    const older = olderSchema.safeParse(c.req.query('older'))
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
      a.provider === 'youtube'
        ? 'YouTube takes up to three days to count views. Choose 7, 30 or 90 days.'
        : 'LinkedIn only counts whole days. Choose 7, 30 or 90 days.',
    )
    const post = c.req.param('post') ?? ''
    // Goes into an address, or a filter that takes more than one name.
    const valid =
      a.mode === 'demo' || a.provider === 'youtube'
        ? youtube.videoId.safeParse(post).success
        : a.provider === 'linkedin'
          ? linkedin.isPost(post)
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
      const foundKept = await recallMany(e, a, [name, 'rest'])
      const kept = foundKept.get(name)
      const restAt = foundKept.get('rest')?.at ?? 0
      const old = kept && { ...kept.data, at: kept.at }
      // The last 24 hours move on all the time.
      const usual =
        a.provider === 'linkedin'
          ? Math.max(kind.fresh, fresh.linkedin)
          : q.days > 1
            ? kind.fresh
            : Math.min(kind.fresh, fresh.one)
      const limit =
        q.again || kept?.data.problem
          ? again
          : q.older
            ? Math.max(usual, fresh.older)
            : kept?.data.missing
              ? Math.min(usual, fresh.reports)
              : usual
      const nowMs = Date.now()
      if (kept && nowMs - kept.at < limit && !kept.data.left)
        return c.json(old)
      let isResting = nowMs - restAt < restPause
      try {
        if (a.problem)
          throw new Refusal(
            'reconnect',
            'Reconnect this account to see its statistics.',
            409,
          )
        if (isResting) throw new Limited()
        if (
          e.LIMITER &&
          !(await e.LIMITER.limit({ key: 'insights ' + a.owner })).success
        )
          throw new Refusal(
            'busy',
            'Too many requests. Wait a minute, then try again.',
            429,
          )
        const ask = asker(
          await access(e, a),
          a.provider === 'linkedin' ? headersFor(e) : {},
        )
        const found: Found = await kind.live(e, q, ask)
        const gaps = ask.gaps()
        if (gaps?.limited) {
          isResting = true
          await rest(e, a)
        }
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
              platformName[provider.parse(a.provider)],
            )
          : found
        const at = Date.now()
        await keep(e, a, name, data, at)
        return c.json({ ...data, at })
      } catch (error) {
        // Its own refusals don't make it rest for longer.
        if (error instanceof Limited && !isResting && !(await resting(e, a)))
          await rest(e, a)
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
  async function shared(
    { a, again: asked }: Question,
    e: Env,
    ask: Ask,
    cached?: { at: number; data: any },
  ) {
    const kept = cached ?? (await recall(e, a, 'shared'))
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
    const kept = await recallMany(e, a, listKinds)
    return listKinds.flatMap((k) => kept.get(k)?.data.posts ?? [])
  }
  answer<Overview>('', {
    name: (q) => 'overview:' + q.days,
    fresh: fresh.reports,
    sample: (q) => sample.overview(q.a, q.days),
    live: (e, { a, days }, ask) =>
      a.provider === 'instagram'
        ? instagram.overview(e, a, ask, days)
        : a.provider === 'linkedin'
          ? linkedin.overview(ask, days)
          : youtube.overview(e, a, ask, days),
  })
  answer<Posts>('/posts', {
    name: (q) => `posts:${q.days}${q.older ? ':' + q.older : ''}`,
    fresh: fresh.reports,
    sample: (q) => sample.posts(q.a, q.days, q.older),
    live: async (e, q, ask) => {
      const { a, days, older } = q
      if (a.provider === 'linkedin')
        return linkedin.posts(e, a, ask, days, began(period(a.provider, days)), older)
      if (a.provider === 'youtube')
        return grown(e, a, ask, await youtube.posts(e, a, ask, days, listed(e, a)))
      const [others, data] = await Promise.all([
        older ? Promise.resolve<Post[]>([]) : shared(q, e, ask),
        instagram.posts(e, a, ask, days, older),
      ])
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
      if (a.provider === 'linkedin') {
        const found = await linkedin.detail(e, a, ask, days, post)
        check(found, 'This post wasn’t published with PostDrop.', 404)
        return found
      }
      const isThis = (p: Post) => p.id === post
      let other: Post | undefined
      if (a.provider === 'instagram') {
        const keptShared = await recall(e, a, 'shared')
        const known: Post[] = keptShared?.data.posts ?? []
        // Somebody else's, whose statistics Instagram keeps from this account.
        if (known.some(isThis))
          other = (await shared(q, e, ask, keptShared)).find(isThis)
      }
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
      // Nothing is kept about how its posts grow, since LinkedIn allows 48 hours.
      if (a.provider === 'linkedin') return linkedin.latest(e, a, ask)
      if (a.provider === 'instagram') {
        const [others, data] = await Promise.all([
          shared(q, e, ask),
          instagram.latest(e, a, ask, []),
        ])
        return grown(e, a, ask, {
          ...data,
          posts: instagram.merged(data.posts, others).slice(0, 5),
        })
      }
      const now = Date.now()
      const [kept, sent] = await Promise.all([
        recall(e, a, 'shelf'),
        published(e, a, now - 2 * 24 * 60 * minute),
      ])
      const age = now - (kept?.at ?? 0)
      const had: youtube.Shelf | undefined = kept?.data
      const hadIds = had ? new Set(had.ids) : null
      // Something new was posted here, or may have been somewhere else.
      const soon = asked || sent.some((id) => !hadIds?.has(id))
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
      const [now, keptRow] = await Promise.all([
        instagram.stories(e, a, ask),
        recall(e, a, 'stories:kept'),
      ])
      const all = await remember(
        e,
        a,
        now.posts,
        keptRow?.data.posts ?? [],
      )
      // With what PostDrop knew of those that came without numbers.
      const known = new Map(all.map((p) => [p.id, p]))
      const posts = now.posts.map((p) => known.get(p.id) ?? p)
      if (countStats(posts) > countStats(now.posts))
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
