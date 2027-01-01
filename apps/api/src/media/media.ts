import { sweep } from './cleanup'
import { AwsClient } from 'aws4fetch'
import { CustomSource, Input, MP4, QTFF } from 'mediabunny'
import { z } from 'zod'
import { mode, type Provider } from '../accounts/accounts'
import type { Hono } from 'hono'
import type { AppEnv } from '../index'
import { byteLength, longestPost } from '../publishing/text'
import { check, input, report } from '../shared'
import { indexFirst, judge, maxReel, measured, picture, type Facts } from './video'
import { and, eq, isNull } from 'drizzle-orm'
import { createDb } from '../db'
import { assets, posts } from '../db/schema'

const chunk = 16 * 1024 * 1024
export type Asset = typeof assets.$inferSelect
// A cover is stored as an image. One taken from a video remembers its frame.
const image = z
  .object({
    id: z.uuid(),
    frame: z
      .object({ video: z.uuid(), at: z.number().nonnegative() })
      .nullable(),
  })
  .nullable()
  // Drafts saved before covers existed have none.
  .optional()
// Drafts saved before these options existed have none, which means the defaults.
const reelOptions = z
  .object({
    // A trial goes to people who don't follow the account first. Afterwards the
    // creator shares it with everyone, or Instagram does if it does well.
    trial: z.enum(['', 'manual', 'auto']),
    feed: z.boolean(),
    collaborators: z.array(z.string().regex(/^[a-z0-9._]{1,30}$/)).max(3),
    ai: z.boolean(),
  })
  .optional()
const shortOptions = z
  .object({
    tags: z.array(z.string().min(1).max(100)).max(100),
    ai: z.boolean(),
    // Newer than the two above, so some drafts lack them.
    paid: z.boolean().optional(),
    partner: z.string().max(60).optional(),
  })
  .optional()
const reel = z.object({
  caption: z.string().max(2200),
  cover: image,
  reel: reelOptions,
})
const short = z.object({
  title: z.string().max(100),
  description: z.string().max(5000),
  privacy: z.enum(['', 'private', 'public', 'unlisted']),
  audience: z.enum(['', 'kids', 'general']),
  thumbnail: image,
  short: shortOptions,
})
// Drafts saved before LinkedIn was added have none of this. Filling it in would
// make them differ from what was saved.
const update = z.object({
  commentary: z.string().max(longestPost).optional(),
  viewers: z.enum(['public', 'connections']).optional(),
  still: image,
})
// A channel without its own text uses the text shared by its platform.
const channels = z
  .array(
    z.discriminatedUnion('provider', [
      z.object({
        provider: z.literal('instagram'),
        id: z.uuid(),
        custom: reel.nullable(),
      }),
      z.object({
        provider: z.literal('youtube'),
        id: z.uuid(),
        custom: short.nullable(),
      }),
      z.object({
        provider: z.literal('linkedin'),
        id: z.uuid(),
        custom: update.nullable(),
      }),
    ]),
  )
  .max(50)
  .refine((list) => new Set(list.map((c) => c.id)).size === list.length)
export const draft = z
  .object({
    original: z.uuid(),
    alternate: z.uuid().nullable(),
    instagram: z.boolean(),
    youtube: z.boolean(),
    linkedin: z.boolean().optional(),
    ...reel.shape,
    ...short.shape,
    ...update.shape,
    // Drafts saved before several accounts could be connected have none.
    channels: channels.default([]),
  })
  .refine((d) => d.instagram || d.youtube || d.linkedin)
export type Draft = z.infer<typeof draft>
export type Content = Omit<Draft, 'channels'>
const bare = {
  cover: undefined,
  thumbnail: undefined,
  still: undefined,
  reel: undefined,
  short: undefined,
  viewers: undefined,
}
// What one channel receives. Jobs freeze this when they are confirmed.
export function contentFor(d: Draft, id?: string): Content {
  const { channels, ...shared } = d
  const custom = channels?.find((c) => c.id === id)?.custom
  // Its own text comes with its own image and options, even if it has none.
  return custom ? { ...shared, ...bare, ...custom } : shared
}
// The image one platform gets, if the creator chose one.
const imageKeys = {
  instagram: 'cover',
  youtube: 'thumbnail',
  linkedin: 'still',
} as const
type Images = (typeof imageKeys)[Provider]
export const coverOf = (p: string, d: Pick<Content, Images>) =>
  d[imageKeys[p as Provider]]?.id ?? null
const isImage = (a: Pick<Asset, 'fingerprint'>) =>
  a.fingerprint.startsWith('image:')
// Every image a draft uses per platform, once each.
function draftImages(d: Draft) {
  const texts: Partial<Content>[] = [d]
  for (const c of d.channels) if (c.custom) texts.push(c.custom)
  const per = Object.entries(imageKeys).map(([p, key]) => ({
    p,
    ids: [...new Set(texts.flatMap((t) => t[key]?.id ?? []))],
  }))
  return { per, images: [...new Set(per.flatMap((x) => x.ids))] }
}
// Counts which of these images an owner can use.
const usable = `(SELECT count(*) FROM json_each(?) j JOIN media_assets a ON a.id=j.value WHERE a.owner=? AND a.status='ready' AND a.fingerprint LIKE 'image:%')`
export async function checkImages(
  env: CloudflareBindings,
  owner: string,
  p: string,
  ids: string[],
) {
  if (!ids.length) return
  const n = await env.DB.prepare(`SELECT ${usable} AS n`)
    .bind(JSON.stringify(ids), owner)
    .first<number>('n')
  const names: Record<string, string> = {
    instagram: 'Instagram cover',
    youtube: 'YouTube thumbnail',
    linkedin: 'LinkedIn cover',
  }
  // Says which, since that platform may be unticked right now.
  check(
    n === ids.length,
    `The ${names[p]} is no longer available. Choose it again.`,
  )
}
const partSize = (a: Pick<Asset, 'size'>, part: number) =>
  Math.min(chunk, a.size - (part - 1) * chunk)
let cachedAwsKey: string | undefined
let cachedAws: AwsClient | undefined
function awsClient(accessKeyId: string, secretAccessKey: string) {
  const key = accessKeyId + '\0' + secretAccessKey
  if (key !== cachedAwsKey || !cachedAws) {
    cachedAwsKey = key
    cachedAws = new AwsClient({
      accessKeyId,
      secretAccessKey,
      region: 'auto',
      service: 's3',
    })
  }
  return cachedAws
}
export async function signed(
  env: CloudflareBindings,
  a: Pick<Asset, 'id' | 'size' | 'upload'>,
  part?: number,
) {
  const {
    R2_ACCOUNT_ID: account,
    R2_ACCESS_KEY_ID: accessKeyId,
    R2_SECRET_ACCESS_KEY: secretAccessKey,
  } = env
  check(
    account && accessKeyId && secretAccessKey,
    'Configure private R2 signing',
    503,
  )
  const client = awsClient(accessKeyId, secretAccessKey)
  const url = new URL(
    'https://' + account + '.r2.cloudflarestorage.com/postdrop-media/' + a.id,
  )
  url.searchParams.set('X-Amz-Expires', part ? '900' : '3600')
  const headers: Record<string, string> = {}
  if (part) {
    // Signed too, so the link can't store more than was reserved.
    headers['Content-Length'] = String(partSize(a, part))
    url.searchParams.set('partNumber', String(part))
    url.searchParams.set('uploadId', a.upload)
  }
  return (
    await client.sign(url, {
      method: part ? 'PUT' : 'GET',
      headers,
      aws: { signQuery: true, allHeaders: true },
    })
  ).url
}
async function inspect(env: CloudflareBindings, a: Asset) {
  let outage: unknown
  try {
    return await measure(env, a, (e) => (outage = e))
  } catch (e) {
    // The video is fine, so the upload stays open for another try.
    if (outage) {
      report('inspect', outage, { asset: a.id })
      check(false, 'Couldn’t check the video. Select it again to retry.', 503)
    }
    report('inspect', e, { asset: a.id })
    return null
  }
}
const octets = (x: ArrayBufferLike | ArrayBufferView) =>
  ArrayBuffer.isView(x)
    ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength)
    : new Uint8Array(x)
async function measure(
  env: CloudflareBindings,
  a: Asset,
  failed: (e: unknown) => void,
): Promise<Facts> {
  const read = async (start: number, end: number) => {
    check(end - start <= 16 * 1024 * 1024, 'Metadata too large')
    try {
      const data = await env.MEDIA.get(a.id, {
        range: { offset: start, length: end - start },
      })
      check(data, 'Media missing')
      return new Uint8Array(await data.arrayBuffer())
    } catch (e) {
      failed(e)
      throw e
    }
  }
  const source = new CustomSource({
    getSize: () => a.size,
    prefetchProfile: 'fileSystem',
    read,
  })
  const file = new Input({ source, formats: [MP4, QTFF] })
  try {
    const [v, audio] = await Promise.all([
      file.getPrimaryVideoTrack(),
      file.getPrimaryAudioTrack(),
    ])
    if (!v) throw Error()
    const [width, height, duration, codec] = await Promise.all([
      v.getDisplayWidth(),
      v.getDisplayHeight(),
      file.computeDuration(),
      v.getCodec(),
    ])
    if (
      !width ||
      !height ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      !codec
    )
      throw Error()
    // The whole file can't be under the limit while its picture is over it, so
    // only a dense one is added up. Files too large for a Reel don't matter.
    const dense = (a.size * 8) / duration > 25e6 && a.size <= maxReel
    const [stats, decoderConfig, audioInfo, front, format] = await Promise.all([
      v.computePacketStats(100),
      v.getDecoderConfig(),
      audio
        ? Promise.all([
            audio.getCodec(),
            audio.getSampleRate(),
            audio.getNumberOfChannels(),
          ]).then(([acodec, rate, channels]) => ({
            codec: acodec,
            rate,
            channels,
          }))
        : null,
      indexFirst(a.size, read),
      file.getFormat(),
    ])
    const header = decoderConfig?.description
    return {
      measured,
      width,
      height,
      duration,
      codec,
      fps: stats.averagePacketRate,
      audio: audioInfo,
      bitrate: dense ? (await v.computePacketStats()).averageBitrate : undefined,
      ...picture(codec, header && octets(header)),
      front,
      mov: format === QTFF,
    }
  } finally {
    file.dispose()
  }
}
export async function asset(
  env: CloudflareBindings,
  owner: string,
  id: string,
) {
  const a = await createDb(env.DB)
    .select()
    .from(assets)
    .where(and(eq(assets.owner, owner), eq(assets.id, id)))
    .get()
  check(a, 'Video not found', 404)
  return a
}
// Judged when asked, since the rules may have changed since the upload.
function view(a: Asset) {
  const facts: Facts = JSON.parse(a.info!)
  return { id: a.id, name: a.name, size: a.size, ...facts, ...judge(facts, a.size) }
}
// What the platforms say to a stored video today, or null if it can't be read.
// One that was measured by an older version is measured again first.
export async function verdict(env: CloudflareBindings, a: Asset) {
  let facts: Facts | null = JSON.parse(a.info ?? 'null')
  if (facts?.measured !== measured) {
    facts = await inspect(env, a)
    if (!facts) return null
    a.info = JSON.stringify(facts)
    await createDb(env.DB)
      .update(assets)
      .set({ info: a.info })
      .where(and(eq(assets.id, a.id), eq(assets.status, 'ready')))
  }
  return judge(facts, a.size)
}
// Opening a draft shouldn't fail because its video can't be measured again.
async function shownAsset(env: CloudflareBindings, a: Asset) {
  if (a.status === 'ready') await verdict(env, a).catch(() => null)
  return view(a)
}
// A hosted demo can use the private bucket binding without S3 credentials.
// Live uploads always require signed URLs.
export const proxyUpload = (env: CloudflareBindings) =>
  env.MODE === 'demo' &&
  (env.BETTER_AUTH_URL.startsWith('http://localhost:')
    ? env.LOCAL_UPLOAD === 'true'
    : !env.R2_ACCESS_KEY_ID)
const mib = 1024 ** 2
const size = (n: number) =>
  n < 1024 * mib ? n / mib + ' MB' : n / 1024 / mib + ' GB'
// Bytes per file, per creator and, for the public demo, for everyone together.
const limits = (env: CloudflareBindings) =>
  mode(env) === 'demo' && env.BETTER_AUTH_URL.startsWith('https://')
    ? { file: 64 * mib, owner: 256 * mib, total: 1024 * mib }
    : { file: 4096 * mib, owner: 20480 * mib, total: 0 }
// Files and drafts live in one database for everyone, so each creator only gets
// a part of it, far above what anyone needs.
export const most = { files: 10000, drafts: 5000, text: 10 * mib }
// Reserves the declared bytes atomically across concurrent uploads.
export async function hold(
  env: CloudflareBindings,
  a: Pick<
    Asset,
    'id' | 'owner' | 'name' | 'size' | 'upload' | 'fingerprint'
  >,
  refused?: () => Promise<unknown>,
) {
  const max = limits(env)
  const inserted = await env.DB.prepare(
    `INSERT INTO media_assets(id,owner,updated,name,size,upload,fingerprint,status)
 SELECT ?1,?2,?3,?4,?5,?6,?7,'uploading'
 WHERE EXISTS(SELECT 1 FROM (SELECT coalesce(sum(size),0) AS used,count(*) AS files FROM media_assets WHERE owner=?2 AND status!='removed') WHERE used+?5<=?8 AND files<?10)
 AND (?9=0 OR (SELECT coalesce(sum(size),0) FROM media_assets WHERE status!='removed')+?5<=?9)`,
  )
    .bind(
      a.id,
      a.owner,
      Date.now(),
      a.name,
      a.size,
      a.upload,
      a.fingerprint,
      max.owner,
      max.total,
      most.files,
    )
    .run()
  if (inserted.meta.changes) return
  await refused?.()
  const { used, files } = (await env.DB.prepare(
    "SELECT coalesce(sum(size),0) AS used,count(*) AS files FROM media_assets WHERE owner=? AND status!='removed'",
  )
    .bind(a.owner)
    .first<{ used: number; files: number }>())!
  check(
    files < most.files,
    'You have too many files. Delete drafts you no longer need, or published ones from History, then try again. Files not saved in a draft are removed after a day.',
    409,
  )
  check(
    used + a.size <= max.owner,
    `This ${isImage(a) ? 'image' : 'video'} doesn’t fit in your ${size(max.owner)} of storage. Delete drafts you no longer need, or published ones from History, then try again. Files not saved in a draft are removed after a day.`,
    409,
  )
  check(false, 'Demo storage is full. Try again later.', 503)
}
// Whether a creator's other drafts leave room for this one.
const room = `(SELECT count(*)<? AND coalesce(sum(length(CAST(draft AS BLOB))),0)+?<=? FROM posts WHERE owner=? AND deleted IS NULL AND id!=?)`
// The draft with this ID, unless it's someone else's or was deleted.
export const openDraft = (env: CloudflareBindings, owner: string, id: string) =>
  createDb(env.DB)
    .select({ draft: posts.draft, updated: posts.updated })
    .from(posts)
    .where(and(eq(posts.owner, owner), eq(posts.id, id), isNull(posts.deleted)))
    .get()
const uploadSchema = z.object({
  name: z.string().min(1).max(255),
  size: z
    .int()
    .positive()
    .max(4 * 1024 ** 3),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
})
const partSchema = z.object({ part: z.int().positive() })
const ackSchema = partSchema.extend({ etag: z.string().min(1).max(1024) })
const uuidSchema = z.uuid()
const baseSchema = z.coerce.number().int().optional()

async function uploadAsset(env: CloudflareBindings, owner: string, id: string) {
  const a = await createDb(env.DB)
    .select({
      id: assets.id,
      size: assets.size,
      upload: assets.upload,
      status: assets.status,
    })
    .from(assets)
    .where(and(eq(assets.owner, owner), eq(assets.id, id)))
    .get()
  check(a, 'Video not found', 404)
  return a
}

export function mediaRoutes(app: Hono<AppEnv>) {
  app.post('/api/uploads', async (c) => {
    const body = await input(c, uploadSchema)
    const owner = c.var.user.id,
      db = c.env.DB
    const max = limits(c.env)
    check(
      body.size <= max.file,
      `Choose a video up to ${size(max.file)}${mode(c.env) === 'demo' ? ' for this demo' : ''}.`,
    )
    // The same file continues where it stopped, or is reused once it's stored.
    const a = await db
      .prepare(
        `UPDATE media_assets SET updated=? WHERE status IN ('uploading','ready') AND id=(SELECT id FROM media_assets
 WHERE owner=? AND fingerprint=? AND size=? AND status IN ('uploading','ready') ORDER BY status='ready' DESC,updated DESC LIMIT 1) RETURNING id,parts`,
      )
      .bind(Date.now(), owner, body.fingerprint, body.size)
      .first<{ id: string; parts: string }>()
    if (a) return c.json({ id: a.id, chunk, parts: JSON.parse(a.parts) })
    const id = crypto.randomUUID()
    const upload = await c.env.MEDIA.createMultipartUpload(id, {
      httpMetadata: { contentType: 'video/mp4' },
    })
    await hold(
      c.env,
      {
        id,
        owner,
        name: body.name,
        size: body.size,
        upload: upload.uploadId,
        fingerprint: body.fingerprint,
      },
      () => upload.abort().catch((e) => report('upload', e)),
    )
    return c.json({ id, chunk, parts: {} })
  })
  app.post('/api/uploads/:id/sign', async (c) => {
    const a = await uploadAsset(c.env, c.var.user.id, c.req.param('id'))
    const { part } = await input(c, partSchema)
    check(
      a.status === 'uploading' && part <= Math.ceil(a.size / chunk),
      'Invalid part',
    )
    return c.json({
      url: proxyUpload(c.env)
        ? '/api/uploads/' + a.id + '/local/' + part
        : await signed(c.env, a, part),
    })
  })
  app.put('/api/uploads/:id/local/:part', async (c) => {
    check(proxyUpload(c.env), 'Unavailable', 404)
    const a = await uploadAsset(c.env, c.var.user.id, c.req.param('id')),
      part = Number(c.req.param('part'))
    check(
      a.status === 'uploading' &&
        Number.isInteger(part) &&
        part > 0 &&
        part <= Math.ceil(a.size / chunk) &&
        Number(c.req.header('Content-Length')) ===
          partSize(a, part) &&
        c.req.raw.body,
      'Invalid part',
    )
    const result = await c.env.MEDIA.resumeMultipartUpload(
      a.id,
      a.upload,
    ).uploadPart(part, c.req.raw.body)
    c.header('ETag', result.etag)
    return c.body(null, 200)
  })
  app.post('/api/uploads/:id/ack', async (c) => {
    const owner = c.var.user.id,
      id = c.req.param('id')
    const { part, etag } = await input(c, ackSchema)
    const r = await c.env.DB.prepare(
      // Only a new part keeps an unfinished upload from expiring.
      `UPDATE media_assets SET updated=CASE WHEN json_extract(parts,?1) IS NULL THEN ?2 ELSE updated END,
 parts=json_set(parts,?1,?3) WHERE id=?4 AND owner=?5 AND status='uploading' AND ?6<=(size+?7-1)/?7`,
    )
      .bind('$."' + part + '"', Date.now(), etag, id, owner, part, chunk)
      .run()
    if (!r.meta.changes) {
      await uploadAsset(c.env, owner, id)
      check(false, 'Invalid part')
    }
    return c.json({ ok: true })
  })
  app.post('/api/uploads/:id/finish', async (c) => {
    const a = await asset(c.env, c.var.user.id, c.req.param('id'))
    if (a.status === 'ready') return c.json(view(a))
    check(a.status === 'uploading', 'This video can’t be used. Select another file.')
    const parts = JSON.parse(a.parts)
    const list = Array.from({ length: Math.ceil(a.size / chunk) }, (_, i) => ({
      partNumber: i + 1,
      etag: parts[i + 1],
    }))
    check(
      list.every((p) => p.etag),
      'The upload isn’t complete. Select the same file to resume.',
    )
    const obj =
      (await c.env.MEDIA.head(a.id)) ??
      (await c.env.MEDIA.resumeMultipartUpload(a.id, a.upload).complete(list))
    const info =
      obj.size === a.size ? await inspect(c.env, a) : null
    a.info = JSON.stringify(info)
    await createDb(c.env.DB)
      .update(assets)
      .set({
        // Nothing can use an invalid video, so the next cleanup removes it.
        updated: info ? Date.now() : 0,
        status: info ? 'ready' : 'invalid',
        info: a.info,
      })
      .where(
        and(
          eq(assets.owner, a.owner),
          eq(assets.id, a.id),
          eq(assets.status, 'uploading'),
        ),
      )
    check(info, 'This video can’t be read. Export it again as MP4 or MOV, then select the new file.')
    return c.json(view(a))
  })
  app.get('/api/media/:id', async (c) => {
    const a = await createDb(c.env.DB)
      .select({
        id: assets.id,
        status: assets.status,
        fingerprint: assets.fingerprint,
      })
      .from(assets)
      .where(
        and(eq(assets.owner, c.var.user.id), eq(assets.id, c.req.param('id'))),
      )
      .get()
    check(a, 'Video not found', 404)
    check(a.status === 'ready', 'Media unavailable', 404)
    const type = isImage(a) ? 'image/jpeg' : 'video/mp4'
    const obj = await c.env.MEDIA.get(a.id, {
      range: c.req.raw.headers,
      onlyIf: c.req.raw.headers,
    })
    check(obj, 'Media missing', 404)
    c.header('Accept-Ranges', 'bytes')
    c.header('Content-Type', type)
    c.header('X-Content-Type-Options', 'nosniff')
    if (obj.httpEtag) {
      c.header('ETag', obj.httpEtag)
      c.header('Cache-Control', 'private, no-cache')
    }
    if (!('body' in obj)) return c.body(null, 304)
    const r = obj.range
    if (
      c.req.header('Range') &&
      r &&
      'offset' in r &&
      r.offset !== undefined &&
      r.length !== undefined
    ) {
      c.header(
        'Content-Range',
        `bytes ${r.offset}-${r.offset + r.length - 1}/${obj.size}`,
      )
      c.header('Content-Length', String(r.length))
      return c.body(obj.body, 206)
    }
    if (obj.size !== undefined) c.header('Content-Length', String(obj.size))
    return c.body(obj.body)
  })
  app.get('/api/posts/:id', async (c) => {
    const owner = c.var.user.id
    type Joined = {
      draft: string
      updated: number
      o_id: string | null
      o_owner: string
      o_updated: number
      o_name: string
      o_size: number
      o_upload: string
      o_fingerprint: string
      o_status: string
      o_parts: string
      o_info: string | null
      a_id: string | null
      a_owner: string
      a_updated: number
      a_name: string
      a_size: number
      a_upload: string
      a_fingerprint: string
      a_status: string
      a_parts: string
      a_info: string | null
    }
    const row = await c.env.DB.prepare(
      `SELECT p.draft,p.updated,
 o.id AS o_id,o.owner AS o_owner,o.updated AS o_updated,o.name AS o_name,o.size AS o_size,o.upload AS o_upload,o.fingerprint AS o_fingerprint,o.status AS o_status,o.parts AS o_parts,o.info AS o_info,
 a.id AS a_id,a.owner AS a_owner,a.updated AS a_updated,a.name AS a_name,a.size AS a_size,a.upload AS a_upload,a.fingerprint AS a_fingerprint,a.status AS a_status,a.parts AS a_parts,a.info AS a_info
 FROM posts p
 LEFT JOIN media_assets o ON o.id=p.original AND o.owner=p.owner
 LEFT JOIN media_assets a ON a.id=p.alternate AND a.owner=p.owner
 WHERE p.owner=? AND p.id=? AND p.deleted IS NULL`,
    )
      .bind(owner, c.req.param('id'))
      .first<Joined>()
    check(row, 'Draft not found', 404)
    const d = JSON.parse(row.draft)
    check(row.o_id, 'Video not found', 404)
    const orig: Asset = {
      id: row.o_id,
      owner: row.o_owner,
      updated: row.o_updated,
      name: row.o_name,
      size: row.o_size,
      upload: row.o_upload,
      fingerprint: row.o_fingerprint,
      status: row.o_status,
      parts: row.o_parts,
      info: row.o_info,
    }
    let alt: Asset | null = null
    if (d.alternate) {
      check(row.a_id, 'Video not found', 404)
      alt = {
        id: row.a_id,
        owner: row.a_owner,
        updated: row.a_updated,
        name: row.a_name,
        size: row.a_size,
        upload: row.a_upload,
        fingerprint: row.a_fingerprint,
        status: row.a_status,
        parts: row.a_parts,
        info: row.a_info,
      }
    }
    const [video, extra] = await Promise.all([
      shownAsset(c.env, orig),
      alt ? shownAsset(c.env, alt) : null,
    ])
    return c.json({ draft: d, updated: row.updated, video, extra })
  })
  app.put('/api/posts/:id', async (c) => {
    const owner = c.var.user.id,
      id = c.req.param('id'),
      d = await input(c, draft)
    check(uuidSchema.safeParse(id).success, 'Invalid draft ID')
    // The version this edit started from, or 0 for a new draft.
    const base = baseSchema.safeParse(c.req.query('base'))
    check(base.success, 'Invalid draft version')
    const now = Date.now(),
      raw = JSON.stringify(d),
      fits = [most.drafts, byteLength(raw), most.text, owner, id]
    const { per, images } = draftImages(d)
    const result = await c.env.DB.prepare(
      `INSERT INTO posts(id,updated,owner,draft,original,alternate)
 SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM media_assets WHERE id=? AND owner=? AND status='ready' AND fingerprint NOT LIKE 'image:%')
 AND (? IS NULL OR EXISTS(SELECT 1 FROM media_assets WHERE id=? AND owner=? AND status='ready' AND fingerprint NOT LIKE 'image:%'))
 AND ${usable}=? AND ${room}
 ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,draft=excluded.draft,original=excluded.original,alternate=excluded.alternate WHERE owner=excluded.owner AND deleted IS NULL
 AND (? IS NULL OR posts.updated=? OR posts.draft=excluded.draft)`,
    )
      .bind(
        id,
        now,
        owner,
        raw,
        d.original,
        d.alternate,
        d.original,
        owner,
        d.alternate,
        d.alternate,
        owner,
        JSON.stringify(images),
        owner,
        images.length,
        ...fits,
        base.data ?? null,
        base.data ?? null,
      )
      .run()
    if (!result.meta.changes) {
      for (const key of [d.original, d.alternate])
        if (key) {
          const a = await asset(c.env, owner, key)
          check(a.status === 'ready' && !isImage(a), 'Finish uploading first')
        }
      for (const { p, ids } of per) await checkImages(c.env, owner, p, ids)
      check(
        await c.env.DB.prepare(`SELECT ${room} AS ok`)
          .bind(...fits)
          .first<number>('ok'),
        // Not a 409, which the studio takes for a change made elsewhere.
        'You’ve reached the limit for saved posts. Delete drafts you no longer need, or published ones from History, then try again.',
      )
      const live = await openDraft(c.env, owner, id)
      check(!live, 'This draft was changed in another tab or device.', 409)
      check(false, 'Draft not found', 404)
    }
    return c.json({ id, updated: now })
  })
  app.delete('/api/posts/:id', async (c) => {
    const owner = c.var.user.id,
      id = c.req.param('id'),
      db = c.env.DB,
      now = Date.now()
    const open = `id=? AND owner=? AND deleted IS NULL
 AND NOT EXISTS(SELECT 1 FROM publish_jobs WHERE post=posts.id AND status IN ('scheduled','uploading','processing'))`
    const [, r] = await db.batch([
      // Skip the grace period, while the draft still names its files. Cleanup
      // keeps the ones another draft uses.
      db
        .prepare(
          `UPDATE media_assets SET updated=0 WHERE owner=? AND status!='removed' AND EXISTS(SELECT 1 FROM posts WHERE ${open}
 AND (media_assets.id IN (original,alternate) OR instr(draft,media_assets.id)))`,
        )
        .bind(owner, id, owner),
      db
        .prepare(
          `UPDATE posts SET deleted=?,updated=?,draft='{}' WHERE ${open}`,
        )
        .bind(now, now, id, owner),
    ])
    if (!r.meta.changes) {
      const live = await openDraft(c.env, owner, id)
      check(live, 'Draft not found', 404)
      check(
        false,
        'Cancel this draft’s scheduled posts, or wait for publishing to finish.',
        409,
      )
    }
    // The scheduled cleanup retries anything this misses.
    c.executionCtx.waitUntil(sweep(c.env))
    return c.json({ ok: true })
  })
}
