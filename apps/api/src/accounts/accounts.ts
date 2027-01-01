import { z } from 'zod'
import type { Hono } from 'hono'
import type { AppEnv } from '../index'
import { and, eq } from 'drizzle-orm'
import { createDb } from '../db'
import { connections, grants } from '../db/schema'
import { check, input, lostAccess, Refusal, report } from '../shared'
import { headersFor, misused } from '../linkedin'
import { endAccess, setAside, stillEnding } from './revoke'

type Env = CloudflareBindings
type Account = typeof connections.$inferSelect
export const provider = z.enum(['instagram', 'youtube', 'linkedin'])
export type Provider = z.infer<typeof provider>
export const platformName: Record<Provider, string> = {
  instagram: 'Instagram',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
}
export const mode = (env: Env) => (env.MODE === 'live' ? 'live' : 'demo')
function granted(value: unknown): asserts value {
  if (!value)
    throw new Refusal(
      'reconnect',
      'Reconnect this account and grant all requested permissions.',
      409,
    )
}
const google = 'https://oauth2.googleapis.com/token'
const scopes = {
  instagram: ['instagram_basic', 'instagram_content_publish'],
  youtube: ['youtube.upload', 'youtube.readonly'].map(
    (s) => 'https://www.googleapis.com/auth/' + s,
  ),
}
// LinkedIn gives statistics only to apps it has approved for its Community
// Management API, which can't have the permissions of its open products. So an
// app asks for one of these, and for nothing it doesn't have.
const linkedinScopes = (e: Env) =>
  e.LI_ANALYTICS === 'true'
    ? [
        'r_basicprofile',
        'w_member_social',
        'r_member_postAnalytics',
        'r_member_profileAnalytics',
      ]
    : ['openid', 'profile', 'w_member_social']
// Asked for along with the others, but posting works without it.
const statistics = {
  instagram: 'instagram_manage_insights',
  youtube: 'https://www.googleapis.com/auth/yt-analytics.readonly',
}
// Tells channels of different Google accounts apart. Posting works without it.
const identity = ['openid', 'email']
// Only asked for when the creator turns the feature on, since few need them.
export const extra = z.enum(['manage', 'revenue'])
export type Extra = z.infer<typeof extra>
const extraScopes: Record<Extra, string> = {
  // Google has nothing narrower for comments, playlists, captions and text.
  manage: 'https://www.googleapis.com/auth/youtube.force-ssl',
  revenue: 'https://www.googleapis.com/auth/yt-analytics-monetary.readonly',
}
export const extrasOf = (a: { mode: string; extras: string | null }) => {
  if (a.mode === 'demo') return extra.options
  if (!a.extras) return []
  const parts = a.extras.split(' ')
  return extra.options.filter((x) => parts.includes(x))
}
// Also said when a consent can't be used because an older one is still ending.
const ending = () =>
  new Refusal(
    'unavailable',
    'Google hasn’t confirmed yet that PostDrop’s earlier access has ended. Try again in a few minutes.',
    503,
  )
export const graph = (e: Env) => 'https://graph.facebook.com/' + e.IG_VERSION
const bytes = (s: string) => {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
const toBase64 = (iv: Uint8Array, body: Uint8Array) => {
  let out = ''
  for (let i = 0; i < iv.length; i++) out += String.fromCharCode(iv[i])
  for (let i = 0; i < body.length; i++) out += String.fromCharCode(body[i])
  return btoa(out)
}
let cachedKeyRaw: string | undefined
let cachedKey: CryptoKey | undefined
async function key(e: Env) {
  const raw = e.TOKEN_KEY
  if (raw && raw === cachedKeyRaw && cachedKey) return cachedKey
  const decoded = raw ? bytes(raw) : null
  check(decoded && decoded.length === 32, 'Configure token encryption', 503)
  const imported = await crypto.subtle.importKey(
    'raw',
    decoded,
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  )
  cachedKeyRaw = raw
  cachedKey = imported
  return imported
}
const encoder = new TextEncoder()
const decoder = new TextDecoder()
export async function seal(e: Env, context: string, value: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(context) },
    await key(e),
    encoder.encode(JSON.stringify(value)),
  )
  return toBase64(iv, new Uint8Array(encrypted))
}
export async function unseal(e: Env, context: string, value: string) {
  const data = bytes(value)
  return JSON.parse(
    decoder.decode(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: data.subarray(0, 12),
          additionalData: encoder.encode(context),
        },
        await key(e),
        data.subarray(12),
      ),
    ),
  )
}
// A platform opens once PostDrop has its keys. The demo needs none.
const keysOf = (e: Env, p: Provider) =>
  ({
    instagram: {
      id: e.IG_CLIENT_ID,
      secret: e.IG_CLIENT_SECRET,
      rest: e.IG_CONFIG_ID && e.IG_VERSION,
    },
    youtube: { id: e.YT_CLIENT_ID, secret: e.YT_CLIENT_SECRET, rest: 'none' },
    linkedin: {
      id: e.LI_CLIENT_ID,
      secret: e.LI_CLIENT_SECRET,
      rest: e.LI_VERSION,
    },
  })[p]
const opened = (e: Env, p: Provider) => {
  const { id, secret, rest } = keysOf(e, p)
  return mode(e) === 'demo' || !!(id && secret && rest)
}
function config(e: Env, p: Provider) {
  const { id: client_id, secret: client_secret, rest } = keysOf(e, p)
  check(
    client_id && client_secret && rest && e.TOKEN_KEY,
    'Configure publishing OAuth for ' + p,
    503,
  )
  return {
    client_id,
    client_secret,
    redirect_uri: e.BETTER_AUTH_URL + '/api/connect/' + p + '/callback',
  }
}
async function json(url: string, init: RequestInit) {
  const r = await fetch(url, {
    ...init,
    // Workers reject redirect: 'error'. A manual redirect response is never ok.
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  })
  // An outage must not look like a revoked grant.
  if (r.status === 429 || r.status >= 500)
    throw new Refusal('unavailable', 'Provider unavailable. Try again.', 503)
  if (!r.ok)
    await refusals[new URL(url).hostname.split('.').at(-2)!](r)
  granted(r.ok)
  return await r.json<any>()
}
// Google also refuses when PostDrop's own keys, APIs or quota are the problem.
// Reconnecting can't fix that, so it must not cost anyone their connection.
async function refused(r: Response): Promise<never> {
  const error = (await r.json<any>().catch(() => null))?.error
  const reasons: string[] = (error?.errors ?? []).map((x: any) => x.reason)
  if (reasons.includes('youtubeSignupRequired')) throw noChannel()
  granted(
    typeof error === 'string'
      ? error !== 'invalid_grant'
      : r.status !== 401 && !reasons.includes('insufficientPermissions'),
  )
  report('google', 'HTTP ' + r.status, {
    code: typeof error === 'string' ? error : error?.code,
    reasons,
  })
  throw new Refusal(
    'setup',
    'Google isn’t accepting PostDrop’s requests right now. Your account is fine. Try again later.',
    503,
  )
}
// Anything else means that LinkedIn doesn't take this member's consent anymore.
async function refusedByLinkedIn(r: Response) {
  const error = await r.json<any>().catch(() => null)
  report('linkedin', 'HTTP ' + r.status, { code: error?.error ?? error?.code })
  if (misused(r, error))
    throw new Refusal(
      'setup',
      'LinkedIn isn’t accepting PostDrop’s requests right now. Your account is fine. Try again later.',
      503,
    )
}
const refusals: Record<string, (r: Response) => Promise<unknown>> = {
  googleapis: refused,
  facebook: refusedByMeta,
  linkedin: refusedByLinkedIn,
}
// Meta answers outages and its own limits with a 400 too.
const personalAccountRe = /business or creator/i
const metaTransientCodes = new Set([1, 2, 4, 17, 32, 613])
async function refusedByMeta(r: Response) {
  const error = (await r.json<any>().catch(() => null))?.error
  report('meta', 'HTTP ' + r.status, {
    code: error?.code,
    subcode: error?.error_subcode,
  })
  if (error?.code === 10 && personalAccountRe.test(error.message))
    throw new Refusal(
      'personal',
      'Choose an Instagram Creator or Business account.',
    )
  if (error?.is_transient || metaTransientCodes.has(error?.code))
    throw new Refusal('unavailable', 'Provider unavailable. Try again.', 503)
}
const noChannel = () =>
  new Refusal('channel', 'Choose a Google identity with one YouTube channel.')
// Mark jobs whose account is no longer connected, and unmark the rest.
const hasAccount = `EXISTS(SELECT 1 FROM connected_accounts c WHERE c.owner=publish_jobs.owner AND c.provider=publish_jobs.provider AND c.mode=publish_jobs.mode AND c.external=publish_jobs.external)`
export const detach = `UPDATE publish_jobs SET detached=CASE WHEN ${hasAccount} THEN NULL ELSE ? END WHERE ((detached IS NULL AND NOT ${hasAccount}) OR (detached IS NOT NULL AND ${hasAccount}))`
export async function channel(token: string) {
  const list = await json(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
    { headers: { Authorization: 'Bearer ' + token } },
  )
  if (list.items?.length !== 1) throw noChannel()
  const { id, snippet } = list.items[0]
  return {
    external: String(id),
    // The mark keeps the @ in front of the handle after an Arabic name.
    label:
      snippet.title +
      ' ' +
      (snippet.customUrl ? '\u200e' + snippet.customUrl : ''),
  }
}
// The token comes straight from Google, so its signature needs no check.
function emailOf(token?: string) {
  try {
    const claims = token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const { email } = JSON.parse(decoder.decode(bytes(claims)))
    // A Brand Account has a made-up address that its owner has never seen.
    return typeof email === 'string' && !email.endsWith('@pages.plusgoogle.com')
      ? email
      : ''
  } catch {
    return ''
  }
}
// Access that Meta says never ends still needs a date here.
const never = () => Date.now() + 3650 * 86400000
// One consent covers every Instagram account that was shared in it.
async function exchangeInstagram(e: Env, code: string) {
  const { client_id, client_secret, redirect_uri } = config(e, 'instagram')
  const { access_token: token } = await json(
    graph(e) + '/oauth/access_token',
    {
      method: 'POST',
      body: new URLSearchParams({
        client_id,
        client_secret,
        redirect_uri,
        code,
      }),
    },
  )
  granted(token)
  const { data: grant } = await json(
    graph(e) + '/debug_token?' + new URLSearchParams({ input_token: token }),
    { headers: { Authorization: `Bearer ${client_id}|${client_secret}` } },
  )
  const allowed: string[] = grant?.scopes ?? []
  granted(grant?.is_valid && scopes.instagram.every((s) => allowed.includes(s)))
  const shared = await json(
    graph(e) + '/me/assigned_instagram_accounts?fields=id,username&limit=100',
    { headers: { Authorization: 'Bearer ' + token } },
  )
  const accounts: { id?: string; username?: string }[] = (
    shared.data ?? []
  ).filter((a: any) => a.id && a.username)
  if (!accounts.length)
    throw new Refusal('account', 'No Instagram account was shared.')
  return Promise.all(
    accounts.map(async ({ id, username }) => ({
      external: String(id),
      label: '@' + username,
      email: null,
      secret: await seal(e, 'instagram' + id, { access: token }),
      // Zero stands for access without an end.
      expires: grant.expires_at ? grant.expires_at * 1000 : never(),
      insights: allowed.includes(statistics.instagram) ? 1 : 0,
      extras: '',
    })),
  )
}
async function exchangeYouTube(e: Env, code: string) {
  const token = await json(google, {
    method: 'POST',
    body: new URLSearchParams({
      ...config(e, 'youtube'),
      code,
      grant_type: 'authorization_code',
    }),
  })
  const allowed = String(token.scope || '').split(' ')
  granted(scopes.youtube.every((s) => allowed.includes(s)))
  granted(token.access_token && token.expires_in && token.refresh_token)
  const { external, label } = await channel(token.access_token)
  return {
    external,
    label,
    email: emailOf(token.id_token),
    secret: await seal(e, 'youtube' + external, {
      access: token.access_token,
      refresh: token.refresh_token,
    }),
    expires: Date.now() + token.expires_in * 1000,
    insights: allowed.includes(statistics.youtube) ? 1 : 0,
    extras: extra.options
      .filter((x) => allowed.includes(extraScopes[x]))
      .join(' '),
  }
}
const linkedinTokens = 'https://www.linkedin.com/oauth/v2/accessToken'
// Who gave the consent. The two kinds of app each have their own way to ask.
async function member(e: Env, token: string, approved: boolean) {
  const me = await json(
    'https://api.linkedin.com/v2/' + (approved ? 'me' : 'userinfo'),
    { headers: { Authorization: 'Bearer ' + token, ...headersFor(e) } },
  )
  const external = approved ? me.id : me.sub
  granted(external)
  const name = approved
    ? [me.localizedFirstName, me.localizedLastName].filter(Boolean).join(' ')
    : me.name
  return { external: String(external), label: String(name || 'LinkedIn member') }
}
async function exchangeLinkedIn(e: Env, code: string) {
  const token = await json(linkedinTokens, {
    method: 'POST',
    body: new URLSearchParams({
      ...config(e, 'linkedin'),
      code,
      grant_type: 'authorization_code',
    }),
  })
  // LinkedIn separates these with commas, although its pages say spaces.
  const allowed = String(token.scope || '').split(/[\s,]+/)
  granted(allowed.includes('w_member_social'))
  granted(token.access_token && token.expires_in)
  const { external, label } = await member(
    e,
    token.access_token,
    allowed.includes('r_basicprofile'),
  )
  return {
    external,
    label,
    email: null,
    secret: await seal(e, 'linkedin' + external, {
      access: token.access_token,
      // Only approved apps get one. It ends a year after the consent, and
      // renewing the access doesn't change that.
      refresh: token.refresh_token,
      ends:
        token.refresh_token_expires_in &&
        Date.now() + token.refresh_token_expires_in * 1000,
    }),
    expires: Date.now() + token.expires_in * 1000,
    insights: allowed.includes('r_member_postAnalytics') ? 1 : 0,
    extras: '',
  }
}
// When an account has to be reconnected, if its access can be renewed until then.
const renewedUntil = (
  e: Env,
  a: Pick<Account, 'provider' | 'external'>,
  secret: string,
) =>
  unseal(e, a.provider + a.external, secret).then(
    (token): number | undefined =>
      token.refresh && (token.ends ?? never()),
    () => undefined,
  )
// The accounts a consent gives access to.
export const exchange = async (e: Env, p: Provider, code: string) =>
  p === 'instagram'
    ? exchangeInstagram(e, code)
    : [await (p === 'youtube' ? exchangeYouTube : exchangeLinkedIn)(e, code)]
export async function connection(
  e: Env,
  owner: string,
  p: string,
  external: string,
) {
  const a = await createDb(e.DB)
    .select()
    .from(connections)
    .where(
      and(
        eq(connections.owner, owner),
        eq(connections.provider, p),
        eq(connections.mode, mode(e)),
        eq(connections.external, external),
      ),
    )
    .get()
  granted(a && !a.problem)
  return a
}
export async function access(e: Env, a: Account): Promise<string> {
  granted(a.mode === 'live' && mode(e) === 'live')
  const ctx = a.provider + a.external
  const token = await unseal(e, ctx, a.secret)
  if (a.expires > Date.now() + 120000) return token.access
  const p = provider.parse(a.provider)
  granted(p !== 'instagram' && token.refresh)
  const { client_id, client_secret } = config(e, p)
  const next = await json(p === 'youtube' ? google : linkedinTokens, {
    method: 'POST',
    body: new URLSearchParams({
      client_id,
      client_secret,
      grant_type: 'refresh_token',
      refresh_token: token.refresh,
    }),
  })
  granted(next.access_token)
  token.access = next.access_token
  // The platform may replace this one too, and then the old one stops working.
  if (next.refresh_token) token.refresh = next.refresh_token
  // The creator may have reconnected meanwhile, which is newer than this.
  await createDb(e.DB)
    .update(connections)
    .set({
      secret: await seal(e, ctx, token),
      expires: Date.now() + next.expires_in * 1000,
    })
    .where(and(eq(connections.id, a.id), eq(connections.secret, a.secret)))
  return token.access
}
type Sample = { external: string; label: string }
const sampleEmail = (external: string) =>
  external.replace('demo-youtube', 'sample') + '@example.com'
// Demo accounts are numbered, so several can be connected.
async function nextSample(e: Env, owner: string, p: string): Promise<Sample> {
  const { results } = await e.DB.prepare(
    `SELECT external FROM connected_accounts WHERE owner=?1 AND provider=?2 AND mode='demo'
 UNION SELECT external FROM oauth_grants WHERE owner=?1 AND provider=?2 AND mode='demo' AND stage='preview' AND updated>?3`,
  )
    .bind(owner, p, Date.now() - 600000)
    .all<{ external: string }>()
  const taken = new Set(results.map((r) => r.external))
  for (let n = 1; ; n++) {
    const external = 'demo-' + p + (n > 1 ? '-' + n : '')
    if (!taken.has(external))
      return {
        external,
        label:
          p !== 'instagram'
            ? (p === 'youtube' ? 'Sample channel' : 'Sample Member') +
              (n > 1 ? ' ' + n : '')
            : '@sample.creator' + (n > 1 ? n : ''),
      }
  }
}
export function accountRoutes(app: Hono<AppEnv>) {
  app.get('/api/accounts', async (c) => {
    const owner = c.var.user.id,
      m = mode(c.env)
    const [rawAccounts, rawPending] = await c.env.DB.batch([
      c.env.DB.prepare(
        "SELECT id,provider,external,label,email,problem,expires,mode,extras,secret,(mode='demo' OR insights IS 1) AS insights FROM connected_accounts WHERE owner=? AND mode=? ORDER BY provider,label COLLATE NOCASE,external",
      ).bind(owner, m),
      c.env.DB.prepare(
        "SELECT id,provider,external,label,email,account FROM oauth_grants WHERE owner=? AND mode=? AND session=? AND stage='preview' AND updated>? ORDER BY updated DESC",
      ).bind(owner, m, c.var.session.id, Date.now() - 600000),
    ])
    const accounts = await Promise.all(
      (rawAccounts.results as Account[]).map(
        async ({ mode, extras, secret, ...a }) => ({
          ...a,
          insights: !!a.insights,
          ...(a.provider === 'youtube' && {
            extras: extrasOf({ mode, extras }),
          }),
          ...(a.provider === 'linkedin' &&
            mode === 'live' && {
              // What can be renewed has no end that a creator should know of.
              expires: (await renewedUntil(c.env, a, secret)) ?? a.expires,
              ...(c.env.LI_ANALYTICS !== 'true' && { posting: true }),
            }),
        }),
      ),
    )
    const pending = rawPending.results
    const soon = provider.options.filter((p) => !opened(c.env, p))
    // Said before someone fills in a post that can't go out.
    const paused = m === 'live' && c.env.ALLOW_PUBLISH !== 'true'
    return c.json({ mode: m, accounts, pending, soon, paused })
  })
  app.post('/api/connect/:provider', async (c) => {
    const p = provider.parse(c.req.param('provider')),
      e = c.env,
      id = crypto.randomUUID(),
      demo = mode(e) === 'demo'
    check(
      opened(e, p),
      platformName[p] + ' is coming soon.',
      503,
    )
    const { account, extras } = await input(
      c,
      z.object({
        account: z.uuid().optional(),
        // What to ask for on top of what this account already allows.
        extras: z.array(extra).default([]),
      }),
    )
    const renewed = account
      ? await createDb(e.DB)
          .select({
            external: connections.external,
            label: connections.label,
            mode: connections.mode,
            extras: connections.extras,
          })
          .from(connections)
          .where(
            and(
              eq(connections.id, account),
              eq(connections.owner, c.var.user.id),
              eq(connections.provider, p),
              eq(connections.mode, mode(e)),
            ),
          )
          .get()
      : null
    check(!account || renewed, 'This account is no longer connected.', 404)
    // Ending the old consent later would end the new one with it.
    if (!demo && p === 'youtube' && (await stillEnding(e, c.var.user.id)))
      throw ending()
    const sample = demo
      ? (renewed ?? (await nextSample(e, c.var.user.id, p)))
      : null
    let url = ''
    if (!demo) {
      const { client_id, redirect_uri } = config(e, p)
      // A new consent replaces the old one, so it has to name everything again.
      const wanted = new Set([...(renewed ? extrasOf(renewed) : []), ...extras])
      const more = [...wanted].map((x) => extraScopes[x])
      if (p === 'linkedin')
        url =
          'https://www.linkedin.com/oauth/v2/authorization?' +
          new URLSearchParams({
            client_id,
            redirect_uri,
            state: id,
            response_type: 'code',
            scope: linkedinScopes(e).join(' '),
          })
      else
        url = p === 'instagram'
        ? 'https://www.facebook.com/dialog/oauth?' +
          new URLSearchParams({
            client_id,
            redirect_uri,
            state: id,
            response_type: 'code',
            override_default_response_type: 'true',
            // Names the permissions, which are set in Meta's dashboard.
            config_id: e.IG_CONFIG_ID!,
            // Offers Instagram as well as Facebook, and other accounts.
            prompt: 'login',
            // Despite its name, this keeps Instagram's sign-in in the same tab.
            // Otherwise Meta opens a window for it, and PostDrop ends up there.
            display: 'popup',
          })
        : 'https://accounts.google.com/o/oauth2/v2/auth?' +
          new URLSearchParams({
            client_id,
            redirect_uri,
            state: id,
            response_type: 'code',
            scope: [...scopes[p], statistics[p], ...identity, ...more].join(' '),
            access_type: 'offline',
            prompt: 'consent select_account',
          })
    }
    await createDb(e.DB)
      .insert(grants)
      .values({
        id,
        owner: c.var.user.id,
        session: c.var.session.id,
        provider: p,
        updated: Date.now(),
        stage: demo ? 'preview' : 'state',
        mode: mode(e),
        external: sample?.external ?? '',
        label: sample?.label ?? '',
        email: sample && p === 'youtube' ? sampleEmail(sample.external) : null,
        secret: '',
        // Demo accounts don't expire.
        expires: never(),
        account,
      })
    return c.json({ url })
  })
  app.get('/api/connect/:provider/callback', async (c) => {
    const e = c.env,
      p = provider.parse(c.req.param('provider')),
      id = c.req.query('state'),
      code = c.req.query('code')
    c.header('Referrer-Policy', 'no-referrer')
    const back = (problem?: string) =>
      c.redirect((problem ? '/?connection=' + problem : '/') + '#connections')
    if (!id || mode(e) !== 'live') return back('expired')
    const used = await e.DB.prepare(
      "UPDATE oauth_grants SET stage='exchanging' WHERE id=? AND owner=? AND session=? AND provider=? AND mode='live' AND stage='state' AND updated>?",
    )
      .bind(id, c.var.user.id, c.var.session.id, p, Date.now() - 600000)
      .run()
    if (!used.meta.changes) return back('expired')
    if (!code)
      return back(
        [
          'access_denied',
          // LinkedIn's words for closing its sign-in, or its question.
          'user_cancelled_login',
          'user_cancelled_authorize',
        ].includes(c.req.query('error') ?? '')
          ? 'denied'
          : 'failed',
      )
    try {
      const found = await exchange(e, p, code)
      if (
        p === 'youtube' &&
        (await stillEnding(e, c.var.user.id, found[0].external))
      )
        throw ending()
      const db = createDb(e.DB)
      const grant = await db
        .select()
        .from(grants)
        .where(eq(grants.id, id))
        .get()
      check(grant, 'This took too long. Connect the account again.', 409)
      const meant =
        grant.account &&
        (await db
          .select({ external: connections.external })
          .from(connections)
          .where(eq(connections.id, grant.account))
          .get())
      const wanted = found.find((a) => meant && a.external === meant.external)
      const first = wanted ?? found[0]
      // Each account is confirmed by itself. The others weren't meant to renew
      // anything, so nothing is said about the one that was.
      const others = found
        .filter((a) => a !== first)
        .map((a) => ({
          ...grant,
          ...a,
          id: crypto.randomUUID(),
          stage: 'preview',
          account: null,
          // The one that was meant is asked about first.
          updated: grant.updated - 1,
        }))
      await db.batch([
        db
          .update(grants)
          .set({ ...first, stage: 'preview' })
          .where(eq(grants.id, id)),
        ...others.map((a) => db.insert(grants).values(a)),
      ])
      return back()
    } catch (error) {
      report('connect', error, { provider: p })
      if (lostAccess(error)) return back('permissions')
      return back(error instanceof Refusal ? error.code : 'failed')
    }
  })
  app.post('/api/confirm', async (c) => {
    const { id } = await input(c, z.object({ id: z.uuid() }))
    const m = mode(c.env),
      args = [id, c.var.user.id, c.var.session.id, m]
    const db = c.env.DB
    if (m === 'live') {
      const grant = await createDb(db)
        .select({ provider: grants.provider })
        .from(grants)
        .where(
          and(
            eq(grants.id, id),
            eq(grants.owner, c.var.user.id),
            eq(grants.session, c.var.session.id),
            eq(grants.mode, m),
            eq(grants.stage, 'preview'),
          ),
        )
        .get()
      if (grant?.provider === 'youtube' && (await stillEnding(c.env, c.var.user.id)))
        throw ending()
    }
    const [r] = await db.batch([
      db
        .prepare(
          `INSERT INTO connected_accounts(id,owner,provider,mode,external,label,email,secret,expires,updated,insights,extras)
 SELECT id,owner,provider,mode,external,label,email,secret,expires,updated,insights,extras FROM oauth_grants WHERE id=? AND owner=? AND session=? AND mode=? AND stage='preview' AND updated>?
 ON CONFLICT(owner,mode,provider,external) DO UPDATE SET label=excluded.label,email=excluded.email,secret=excluded.secret,expires=excluded.expires,updated=excluded.updated,insights=excluded.insights,extras=excluded.extras,problem=NULL,checked=NULL`,
        )
        .bind(...args, Date.now() - 600000),
      // What may be read has changed, so nothing older is shown.
      db
        .prepare(
          `DELETE FROM account_insights WHERE account IN (SELECT c.id FROM connected_accounts c JOIN oauth_grants g
 ON (c.owner,c.mode,c.provider,c.external)=(g.owner,g.mode,g.provider,g.external) WHERE g.id=? AND g.owner=? AND g.session=? AND g.mode=?)`,
        )
        .bind(...args),
      db
        .prepare(
          `DELETE FROM oauth_grants WHERE stage='preview' AND (provider,external)=(SELECT provider,external FROM oauth_grants WHERE id=? AND owner=? AND session=? AND mode=?)
 AND owner=? AND session=? AND mode=?`,
        )
        .bind(...args, ...args.slice(1)),
      db
        .prepare(detach + ' AND owner=? AND mode=?')
        .bind(Date.now(), c.var.user.id, m),
    ])
    check(r.meta.changes, 'This took too long, so the connection expired. Connect the account again.', 409)
    return c.json({ ok: true })
  })
  app.delete('/api/confirm/:id', async (c) => {
    await createDb(c.env.DB)
      .delete(grants)
      .where(
        and(
          eq(grants.id, c.req.param('id')),
          eq(grants.owner, c.var.user.id),
          eq(grants.session, c.var.session.id),
          eq(grants.stage, 'preview'),
        ),
      )
    return c.json({ ok: true })
  })
  app.delete('/api/accounts/:id', async (c) => {
    const db = c.env.DB,
      args = [c.req.param('id'), c.var.user.id, mode(c.env)]
    const same = `(owner,mode,provider,external)=(SELECT owner,mode,provider,external FROM connected_accounts WHERE id=? AND owner=? AND mode=?)`
    const [, , , r] = await db.batch([
      setAside(db, 'connected_accounts', 'id=? AND owner=? AND mode=?', ...args),
      // A consent waiting for confirmation holds the same channel's tokens.
      setAside(db, 'oauth_grants', same, ...args),
      db.prepare(`DELETE FROM oauth_grants WHERE ${same}`).bind(...args),
      db
        .prepare(
          'DELETE FROM connected_accounts WHERE id=? AND owner=? AND mode=?',
        )
        .bind(...args),
      db
        .prepare(detach + ' AND owner=? AND mode=?')
        .bind(Date.now(), ...args.slice(1)),
    ])
    check(r.meta.changes, 'This account is no longer connected.', 404)
    // Its tokens are already gone from the account, whatever Google answers.
    return c.json({ ok: true, access: await endAccess(c.env, c.var.user.id) })
  })
}
