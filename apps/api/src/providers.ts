import type { jobs } from './db/schema'
import { graph, seal, unseal } from './accounts'
import { coverOf, signed, type Asset, type Content } from './media'
import { report } from './shared'

export type Job = typeof jobs.$inferSelect
export type Checkpoint = {
  // Instagram: the prepared Reel, and when its publish call was sent.
  container?: string
  sending?: number | boolean
  // YouTube: the upload address, the bytes received, and whether the last ones
  // were sent.
  session?: string
  at?: number
  last?: boolean
  video?: string
  // How often the thumbnail was sent. Set once the video itself is out.
  thumbnail?: number
  simulateFailure?: boolean
}
export type Outcome = {
  status: 'published' | 'attention' | 'failed' | 'processing' | 'uploading'
  reason?: string
  fix?: 'reconnect' | 'resume'
  link?: string
  remote?: string
}
// Continuing is safe after any of these: a saved checkpoint is checked with the
// provider first, and never published twice.
export const uncertain: Outcome = {
  status: 'attention',
  fix: 'resume',
  reason:
    'The provider didn’t confirm this post. Look for it there first. Check again to update this status.',
}
export const revoked: Outcome = {
  status: 'attention',
  fix: 'reconnect',
  reason: 'Reconnect the original account to continue.',
}
// Stops a job for a reason outside the provider. Starting over is only safe
// while the provider can't have the video.
export function halted(cp: Checkpoint, reason: string): Outcome {
  if (cp.sending) return uncertain
  return cp.session || cp.video
    ? { status: 'attention', fix: 'resume', reason }
    : { status: 'failed', reason }
}
const failed: Outcome = {
  status: 'failed',
  reason: 'Provider rejected this export. Check the video, cover and settings.',
}
const processing: Outcome = { status: 'processing' }
const uploading: Outcome = { status: 'uploading' }
const limited: Outcome = {
  status: 'failed',
  reason: 'YouTube upload limit reached. Retry this destination tomorrow.',
}
const full: Outcome = {
  status: 'failed',
  reason: 'Instagram’s daily posting limit reached. Retry this tomorrow.',
}
// A video that only waits for its thumbnail is out, so nothing that goes wrong
// from then on may make it look like a post that failed.
const out = (cp: Checkpoint, reason?: string): Outcome => ({
  status: 'published',
  remote: cp.video,
  link: 'https://www.youtube.com/watch?v=' + encodeURIComponent(cp.video!),
  reason,
})
const refusal =
  'Posted, but YouTube refused your thumbnail. Your channel may not be able to use custom ones yet. You can set it in YouTube Studio.'
const without =
  'Posted, but your thumbnail couldn’t be added. You can set it in YouTube Studio.'
export const conclude = (cp: Checkpoint, o: Outcome): Outcome =>
  cp.thumbnail !== undefined && !['published', 'processing'].includes(o.status)
    ? out(cp, without)
    : o
const thumbnailTries = 12
// Steps to wait for processing to end before sending the thumbnail anyway, and
// how many of them pass between two looks, since each uses up quota.
const patience = 360
const pace = 6
// How long a publish call without a clear answer is given to show up.
const grace = 300000
// Status codes alone are ambiguous: Instagram reports expired tokens and rate
// limits as 400, and YouTube reports an exhausted quota as 403.
async function wait(r: Response): Promise<Outcome & { unclear?: boolean }> {
  const error = (await r.json<any>().catch(() => null))?.error
  const reasons: string[] = (error?.errors ?? []).map((x: any) => x.reason)
  const has = (...list: string[]) => reasons.some((x) => list.includes(x))
  report('provider', 'HTTP ' + r.status, {
    code: error?.code,
    subcode: error?.error_subcode,
    reasons,
  })
  if (has('quotaExceeded', 'dailyLimitExceeded', 'uploadLimitExceeded'))
    return limited
  if (error?.code === 9) return full
  // The request may still have worked.
  if (r.status === 408 || r.status >= 500 || [1, 2].includes(error?.code))
    return { ...processing, unclear: true }
  if (
    r.status === 429 ||
    has('rateLimitExceeded', 'userRateLimitExceeded') ||
    [4, 17, 32, 613].includes(error?.code)
  )
    return processing
  if (
    r.status === 401 ||
    r.status === 403 ||
    [10, 190, 200].includes(error?.code)
  )
    return revoked
  return failed
}
const data = async (r: Response) => await r.json<any>()
export async function advance(
  e: CloudflareBindings,
  j: Job,
  a: Asset,
  token: string,
  cp: Checkpoint,
  save: () => Promise<void>,
): Promise<Outcome> {
  const d: Content = JSON.parse(j.metadata)
  const cover = coverOf(j.provider, d)
  const headers = { Authorization: 'Bearer ' + token }
  const get = (url: string, init: RequestInit = {}) =>
    fetch(url, {
      ...init,
      headers: { ...headers, ...init.headers },
      redirect: 'manual',
    })
  if (j.provider === 'instagram') {
    const base = graph(e) + '/'
    if (!cp.container) {
      const body = new URLSearchParams({
        media_type: 'REELS',
        caption: d.caption,
        video_url: await signed(e, a),
      })
      if (cover) body.set('cover_url', await signed(e, { ...a, id: cover }))
      const { trial, feed, collaborators, ai } = d.reel ?? {}
      // A trial Reel can't have collaborators, and isn't shown in the feed yet.
      if (trial)
        body.set(
          'trial_params',
          JSON.stringify({
            graduation_strategy: trial === 'auto' ? 'SS_PERFORMANCE' : 'MANUAL',
          }),
        )
      else {
        if (feed === false) body.set('share_to_feed', 'false')
        if (collaborators?.length)
          body.set('collaborators', JSON.stringify(collaborators))
      }
      if (ai) body.set('is_ai_generated', 'true')
      const r = await get(base + j.external + '/media', {
        method: 'POST',
        body,
      })
      if (!r.ok) {
        const o = await wait(r)
        if (o !== failed || !(trial || collaborators?.length)) return o
        return {
          ...failed,
          reason: trial
            ? 'Instagram rejected this trial Reel. It may not offer trials to this account yet. Turn that off, then retry.'
            : 'Instagram rejected this Reel. Check the collaborators’ usernames, the video, the cover and the settings.',
        }
      }
      cp.container = (await data(r)).id
      if (!cp.container) return failed
      await save()
      return processing
    }
    // Checkpoints from before this was a time count as long past.
    const settling = Date.now() - Number(cp.sending || 0) < grace
    const r = await get(base + cp.container + '?fields=status_code')
    if (!r.ok) {
      const o = await wait(r)
      if (!cp.sending || o === revoked) return o
      return settling ? processing : uncertain
    }
    const status = (await data(r)).status_code
    if (status === 'PUBLISHED') return { status: 'published' }
    // Instagram reports both only for a Reel it didn't publish.
    if (['ERROR', 'EXPIRED'].includes(status)) return failed
    if (cp.sending) return settling ? processing : uncertain
    if (status !== 'FINISHED') return processing
    // Persist intent before the only non-idempotent publish call.
    cp.sending = Date.now()
    await save()
    const published = await get(base + j.external + '/media_publish', {
      method: 'POST',
      body: new URLSearchParams({ creation_id: cp.container }),
    })
    if (!published.ok) {
      const o = await wait(published)
      if (o.unclear) return processing
      // Refused, so nothing was published and it can be sent again.
      delete cp.sending
      await save()
      return o
    }
    const id = (await data(published)).id
    if (!id) return processing
    cp.video = id
    await save()
    const link = await get(base + id + '?fields=permalink')
      .then(data)
      .then((x) => x.permalink)
      .catch(() => undefined)
    return {
      status: 'published',
      remote: id,
      link:
        typeof link === 'string' &&
        /^https:\/\/(www\.)?instagram\.com\//.test(link)
          ? link
          : undefined,
    }
  }
  if (cp.video) {
    if (cp.thumbnail !== undefined && j.tries % pace) return processing
    const r = await get(
      'https://www.googleapis.com/youtube/v3/videos?part=status,processingDetails&id=' +
        encodeURIComponent(cp.video),
    )
    // The video exists, so anything but a lost grant means keep polling.
    if (!r.ok) return (await wait(r)) === revoked ? revoked : processing
    const item = (await data(r)).items?.[0]
    const status = item?.status?.uploadStatus
    if (
      status === 'processed' ||
      item?.processingDetails?.processingStatus === 'succeeded'
    ) {
      if (!cover) return out(cp)
      if (cp.thumbnail === undefined) {
        cp.thumbnail = 0
        await save()
      }
      // A Short may ignore a thumbnail set before processing is over.
      if (
        item?.processingDetails?.processingStatus === 'processing' &&
        j.tries < patience
      )
        return processing
      if (cp.thumbnail >= thumbnailTries) return out(cp, without)
      cp.thumbnail++
      await save()
      const image = await e.MEDIA.get(cover)
      if (!image) return out(cp, without)
      // Setting the same thumbnail again after a lost answer changes nothing.
      const set = await get(
        'https://www.googleapis.com/upload/youtube/v3/thumbnails/set?uploadType=media&videoId=' +
          encodeURIComponent(cp.video),
        {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg' },
          body: await image.arrayBuffer(),
        },
      )
      if (set.ok) return out(cp)
      const o = await wait(set)
      if (o.status === 'processing') return processing
      if (o === limited) return out(cp, without)
      // Unlike elsewhere, 403 means this channel can't use thumbnails.
      return set.status === 401 ? revoked : out(cp, refusal)
    }
    if (
      ['failed', 'rejected', 'deleted'].includes(status) ||
      item?.processingDetails?.processingStatus === 'failed'
    )
      return {
        status: 'attention',
        fix: 'resume',
        reason: 'YouTube processing failed. Check YouTube Studio.',
      }
    return processing
  }
  if (!cp.session) {
    const r = await get(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Upload-Content-Length': String(a.size),
          'X-Upload-Content-Type': 'video/mp4',
        },
        body: JSON.stringify({
          snippet: {
            title: d.title,
            description: d.description,
            ...(d.short?.tags.length && { tags: d.short.tags }),
          },
          status: {
            privacyStatus: d.privacy,
            selfDeclaredMadeForKids: d.audience === 'kids',
            ...(d.short?.ai && { containsSyntheticMedia: true }),
          },
        }),
      },
    )
    if (!r.ok) return wait(r)
    const location = r.headers.get('location')
    if (
      !location ||
      !/^https:\/\/(www|youtube)\.googleapis\.com\//.test(location)
    )
      return failed
    cp.session = await seal(e, j.id, location)
    await save()
    return uploading
  }
  const url = await unseal(e, j.id, cp.session)
  // Probe the saved session even after a crash during the final chunk.
  let r = await get(url, {
    method: 'PUT',
    headers: { 'Content-Range': 'bytes */' + a.size },
    body: '',
  })
  let refused = !cp.last
  for (let n = 0; r.status === 308; n++) {
    const range = r.headers.get('range')
    const start = range ? Number(range.match(/^bytes=0-(\d+)$/)?.[1]) + 1 : 0
    if (!Number.isSafeInteger(start) || start >= a.size) return uncertain
    const moved = start !== (cp.at ?? 0)
    cp.at = start
    const length = Math.min(8 * 1024 ** 2, a.size - start)
    cp.last = start + length === a.size
    // Several chunks per step, so a large video doesn't take hours.
    if (n === 4 || (n > 0 && !moved)) {
      cp.last = false
      await save()
      return uploading
    }
    if (moved || cp.last) await save()
    const part = await e.MEDIA.get(a.id, { range: { offset: start, length } })
    if (!part) return failed
    r = await get(url, {
      method: 'PUT',
      headers: {
        'Content-Range': `bytes ${start}-${start + length - 1}/${a.size}`,
        'Content-Type': 'video/mp4',
      },
      body: await part.arrayBuffer(),
    })
    refused = true
  }
  if (!r.ok) {
    const o = await wait(r)
    if (o === revoked) return revoked
    if (o.status === 'processing') return uploading
    // An answer to the last chunk is clear. A later one may only mean that the
    // finished upload is no longer listed.
    return refused ? o : uncertain
  }
  cp.video = (await data(r)).id
  if (!cp.video) return uncertain
  await save()
  return { status: 'processing', remote: cp.video }
}
