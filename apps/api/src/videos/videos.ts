import { and, eq } from 'drizzle-orm'
import type { Context, Hono } from 'hono'
import { z } from 'zod'
import { access, extrasOf, mode } from '../accounts/accounts'
import { createDb } from '../db'
import { connections } from '../db/schema'
import type { AppEnv } from '../index'
import { videoId } from '../insights/youtube'
import { fitsTags, fitsYouTube } from '../publishing/text'
import { check, input, Refusal, report } from '../shared'
import { spend } from './quota'
import * as sample from './sample'
import type { Caption, Comment, Playlist, Reply } from './types'

// What a creator can do with a video that is already on YouTube. All of it is
// read when it's asked for, and none of it is stored.
type Account = typeof connections.$inferSelect
const base = 'https://www.googleapis.com/youtube/v3/'
// What a change costs, as Google lists it.
const cost = { read: 1, change: 50, readCaptions: 50, addCaptions: 400 }
// Refusals that the creator can do something about.
const reasons: Record<string, string> = {
  commentsDisabled: 'Comments are turned off for this video.',
  captionExists:
    'This video already has captions in that language. Replace them in YouTube Studio.',
  playlistContainsMaximumNumberOfVideos: 'This playlist is full.',
  videoAlreadyInPlaylist: 'This video is already in that playlist.',
  commentTextTooLong: 'This reply is too long for YouTube.',
  UPDATE_TITLE_NOT_ALLOWED_DURING_TEST_AND_COMPARE:
    'YouTube is testing titles for this video. End the test in YouTube Studio first.',
}
type Request = { method?: string; headers?: Record<string, string>; body?: string }
async function ask(token: string, url: string, init: Request = {}) {
  const changes = !!init.method
  // A change is never sent twice, since it may have worked the first time.
  const unclear = () =>
    new Refusal(
      'unavailable',
      changes
        ? 'YouTube didn’t confirm this, so it may or may not have worked. Reload and look before you try again.'
        : 'YouTube isn’t responding. Try again in a few minutes.',
      503,
    )
  const r = await fetch(url, {
    ...init,
    headers: { ...init.headers, Authorization: 'Bearer ' + token },
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  }).catch((error) => {
    report('videos', error)
    throw unclear()
  })
  if (r.status === 204) return null
  if (r.ok) return r.json<any>().catch(() => null)
  const error = (await r.json<any>().catch(() => null))?.error
  const found: string[] = [error?.errors, error?.details]
    .flat()
    .flatMap((x: any) => x?.reason ?? [])
  report('videos', 'HTTP ' + r.status, { code: error?.code, reasons: found })
  const has = (...list: string[]) => found.some((x) => list.includes(x))
  if (r.status >= 500 || r.status === 408) throw unclear()
  if (r.status === 401)
    throw new Refusal('reconnect', 'Reconnect this account to continue.', 409)
  if (has('insufficientPermissions', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'))
    throw missing()
  if (
    r.status === 429 ||
    has('quotaExceeded', 'rateLimitExceeded', 'userRateLimitExceeded')
  )
    throw new Refusal(
      'busy',
      'YouTube’s limit for PostDrop is used up. Nothing was changed. Try again later.',
      429,
    )
  const known = found.find((x) => Object.hasOwn(reasons, x))
  check(!known, reasons[known!], 409)
  check(r.status !== 404, 'YouTube can’t find this anymore.', 404)
  check(false, 'YouTube didn’t allow this. Nothing was changed.', 409)
}
const missing = () =>
  new Refusal(
    'extra',
    'Allow PostDrop to manage this channel’s videos first.',
    409,
  )
const json = (method: string, body: unknown): Request => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
const web = (part: string, params: Record<string, string>) =>
  base + part + '?' + new URLSearchParams(params)

type Where = {
  c: Context<AppEnv>
  e: CloudflareBindings
  account: Account
  video: string
  token: string
}
async function snippet({ e, token, account, video }: Where) {
  await spend(e, account.owner, cost.read)
  const list = await ask(token, web('videos', { part: 'snippet', id: video }))
  const found = list?.items?.[0]?.snippet
  // Others' videos can be read too, but there's nothing to do with them here.
  check(
    found?.channelId === account.external,
    'This video isn’t on the channel anymore.',
    404,
  )
  return found
}
const time = (x: unknown) => Date.parse(String(x)) || 0
const reply = (x: any): Reply => ({
  id: String(x.id),
  author: String(x.snippet?.authorDisplayName ?? ''),
  text: String(x.snippet?.textDisplay ?? ''),
  at: time(x.snippet?.publishedAt),
})
const text = z.object({
  title: z.string().max(100),
  description: z.string().max(5000),
  tags: z.array(z.string().min(1).max(100)).max(100),
})
const asrRe = /^asr$/i
const captionTimeRe = /^(\d+:)?\d\d:\d\d[.,]\d{3}\s+-->/m
const language = z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/)
const maxCaptions = 500_000

export function videoRoutes(app: Hono<AppEnv>) {
  // Looks up the account and its permission, or answers for the demo.
  const route = <T extends object>(
    method: 'GET' | 'PUT' | 'POST',
    path: string,
    demo: (c: Context<AppEnv>, video: string) => T | Promise<T>,
    live: (w: Where) => Promise<T>,
  ) =>
    app.on(method, '/api/videos/:account/:video' + path, async (c) => {
      const e = c.env
      const video = c.req.param('video')!
      check(videoId.safeParse(video).success, 'Choose a video')
      const account = await createDb(e.DB)
        .select()
        .from(connections)
        .where(
          and(
            eq(connections.id, c.req.param('account')!),
            eq(connections.owner, c.var.user.id),
            eq(connections.mode, mode(e)),
            eq(connections.provider, 'youtube'),
          ),
        )
        .get()
      check(account, 'This account is no longer connected.', 404)
      if (account.mode === 'demo') return c.json(await demo(c, video))
      if (!extrasOf(account).includes('manage')) throw missing()
      if (account.problem)
        throw new Refusal(
          'reconnect',
          'Reconnect this account to continue.',
          409,
        )
      // Changes are counted for the whole API already.
      if (
        method === 'GET' &&
        e.LIMITER &&
        !(await e.LIMITER.limit({ key: 'insights ' + account.owner })).success
      )
        throw new Refusal(
          'busy',
          'Too many requests. Wait a minute, then try again.',
          429,
        )
      const token = await access(e, account)
      return c.json(await live({ c, e, account, video, token }))
    })
  const done = { ok: true }

  route('GET', '', (_, video) => sample.details(video), async (w) => {
    const s = await snippet(w)
    return {
      title: String(s.title ?? ''),
      description: String(s.description ?? ''),
      tags: s.tags ?? [],
      link: 'https://www.youtube.com/watch?v=' + encodeURIComponent(w.video),
    }
  })
  const wanted = async (c: Context<AppEnv>) => {
    const t = await input(c, text)
    check(
      fitsYouTube(t.title, t.description) && fitsTags(t.tags),
      'Check the title, description and tags',
    )
    return t
  }
  route(
    'PUT',
    '',
    async (c) => (await wanted(c), done),
    async (w) => {
      const next = await wanted(w.c)
      const now = await snippet(w)
      await spend(w.e, w.account.owner, cost.change)
      // YouTube clears whatever is left out, so the rest goes back as it was.
      await ask(
        w.token,
        web('videos', { part: 'snippet' }),
        json('PUT', {
          id: w.video,
          snippet: {
            ...next,
            categoryId: now.categoryId,
            defaultLanguage: now.defaultLanguage,
            defaultAudioLanguage: now.defaultAudioLanguage,
          },
        }),
      )
      return done
    },
  )

  route(
    'GET',
    '/comments',
    (c) => sample.comments(!!c.req.query('held')),
    async ({ c, e, account, token, video }) => {
      const page = c.req.query('page')
      await spend(e, account.owner, cost.read)
      const list = await ask(
        token,
        web('commentThreads', {
          part: 'snippet,replies',
          videoId: video,
          maxResults: '20',
          order: 'time',
          textFormat: 'plainText',
          moderationStatus: c.req.query('held') ? 'heldForReview' : 'published',
          ...(page && { pageToken: page }),
        }),
      )
      return {
        next: String(list?.nextPageToken ?? ''),
        comments: (list?.items ?? []).map((x: any): Comment => {
          const top = x.snippet?.topLevelComment ?? {}
          return {
            ...reply(top),
            likes: Number(top.snippet?.likeCount ?? 0),
            // The newest come first, but a conversation reads downwards.
            replies: (x.replies?.comments ?? [])
              .map(reply)
              .sort((a: Reply, b: Reply) => a.at - b.at),
            open: !!x.snippet?.canReply,
          }
        }),
      }
    },
  )
  const comment = z.string().regex(/^[\w.-]{1,100}$/)
  const said = z.object({
    comment,
    text: z.string().trim().min(1).max(5000),
  })
  route(
    'POST',
    '/replies',
    async (c) => (await input(c, said), done),
    async ({ c, e, account, token }) => {
      const { comment, text } = await input(c, said)
      await spend(e, account.owner, cost.change)
      await ask(
        token,
        web('comments', { part: 'snippet' }),
        json('POST', { snippet: { parentId: comment, textOriginal: text } }),
      )
      return done
    },
  )
  const verdict = z.object({
    comment,
    status: z.enum(['published', 'rejected']),
  })
  route(
    'POST',
    '/moderation',
    async (c) => (await input(c, verdict), done),
    async ({ c, e, account, token }) => {
      const { comment, status } = await input(c, verdict)
      await spend(e, account.owner, cost.change)
      await ask(
        token,
        web('comments/setModerationStatus', {
          id: comment,
          moderationStatus: status,
        }),
        { method: 'POST' },
      )
      return done
    },
  )

  route(
    'GET',
    '/playlists',
    () => ({ playlists: sample.playlists }),
    async ({ e, account, token }) => {
      await spend(e, account.owner, cost.read)
      const list = await ask(
        token,
        web('playlists', { part: 'snippet', mine: 'true', maxResults: '50' }),
      )
      return {
        playlists: (list?.items ?? []).map(
          (x: any): Playlist => ({
            id: String(x.id),
            title: String(x.snippet?.title ?? ''),
          }),
        ),
      }
    },
  )
  const place = z.object({ playlist: z.string().regex(/^[\w-]{2,60}$/) })
  route(
    'POST',
    '/playlists',
    async (c) => (await input(c, place), done),
    async (w) => {
      const { playlist } = await input(w.c, place)
      await snippet(w)
      // YouTube would add it a second time without a word.
      await spend(w.e, w.account.owner, cost.read)
      const there = await ask(
        w.token,
        web('playlistItems', {
          part: 'id',
          playlistId: playlist,
          videoId: w.video,
        }),
      )
      check(!there?.items?.length, reasons.videoAlreadyInPlaylist, 409)
      await spend(w.e, w.account.owner, cost.change)
      await ask(
        w.token,
        web('playlistItems', { part: 'snippet' }),
        json('POST', {
          snippet: {
            playlistId: playlist,
            resourceId: { kind: 'youtube#video', videoId: w.video },
          },
        }),
      )
      return done
    },
  )

  route(
    'GET',
    '/captions',
    () => ({ captions: sample.captions }),
    async ({ e, account, token, video }) => {
      await spend(e, account.owner, cost.readCaptions)
      const list = await ask(
        token,
        web('captions', { part: 'snippet', videoId: video }),
      )
      return {
        captions: (list?.items ?? []).map(
          (x: any): Caption => ({
            id: String(x.id),
            language: String(x.snippet?.language ?? ''),
            name: String(x.snippet?.name ?? ''),
            automatic: asrRe.test(x.snippet?.trackKind),
          }),
        ),
      }
    },
  )
  const track = z.object({
    language,
    text: z.string().max(maxCaptions),
  })
  const timed = async (c: Context<AppEnv>) => {
    const t = await input(c, track)
    check(
      captionTimeRe.test(t.text),
      'Choose an SRT or VTT file, which says when each line is shown.',
    )
    return t
  }
  route(
    'POST',
    '/captions',
    async (c) => (await timed(c), done),
    async (w) => {
      const { language, text } = await timed(w.c)
      await snippet(w)
      await spend(w.e, w.account.owner, cost.addCaptions)
      const edge = crypto.randomUUID()
      const about = { snippet: { videoId: w.video, language, name: '' } }
      await ask(
        w.token,
        'https://www.googleapis.com/upload/youtube/v3/captions?uploadType=multipart&part=snippet',
        {
          method: 'POST',
          headers: { 'Content-Type': 'multipart/related; boundary=' + edge },
          body: [
            '--' + edge,
            'Content-Type: application/json; charset=UTF-8',
            '',
            JSON.stringify(about),
            '--' + edge,
            'Content-Type: application/octet-stream',
            '',
            text,
            `--${edge}--`,
            '',
          ].join('\r\n'),
        },
      )
      return done
    },
  )
}
