import type { jobs } from './db/schema'
import { graph, seal, unseal } from './accounts'
import { signed, type Asset, type Content } from './media'

export type Job = typeof jobs.$inferSelect
type Checkpoint = {
  container?: string
  sending?: boolean
  session?: string
  video?: string
}
type Outcome = {
  status: 'published' | 'attention' | 'failed' | 'processing' | 'uploading'
  reason?: string
  link?: string
  remote?: string
}
export const uncertain: Outcome = {
  status: 'attention',
  reason: 'Outcome unknown. Check the provider before taking any action.',
}
export const revoked: Outcome = {
  status: 'attention',
  reason: 'Reconnect the original account to continue.',
}
const failed: Outcome = {
  status: 'failed',
  reason: 'Provider rejected this export. Check the video and settings.',
}
const processing: Outcome = { status: 'processing' }
const uploading: Outcome = { status: 'uploading' }
const limited: Outcome = {
  status: 'failed',
  reason: 'YouTube upload limit reached. Retry this destination tomorrow.',
}
// Status codes alone are ambiguous: Instagram reports expired tokens and rate
// limits as 400, and YouTube reports an exhausted quota as 403.
async function wait(r: Response): Promise<Outcome> {
  const error = (await r.json<any>().catch(() => null))?.error
  const reasons: string[] = (error?.errors ?? []).map((x: any) => x.reason)
  const has = (...list: string[]) => reasons.some((x) => list.includes(x))
  if (has('quotaExceeded', 'dailyLimitExceeded', 'uploadLimitExceeded'))
    return limited
  if (
    r.status === 429 ||
    r.status >= 500 ||
    has('rateLimitExceeded', 'userRateLimitExceeded') ||
    [1, 2, 4, 17, 32, 613].includes(error?.code)
  )
    return processing
  if (r.status === 401 || r.status === 403 || [10, 190, 200].includes(error?.code))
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
      const r = await get(base + j.external + '/media', {
        method: 'POST',
        body,
      })
      if (!r.ok) return wait(r)
      cp.container = (await data(r)).id
      if (!cp.container) return failed
      await save()
      return processing
    }
    const r = await get(base + cp.container + '?fields=status_code')
    if (!r.ok) return cp.sending ? uncertain : wait(r)
    const status = (await data(r)).status_code
    if (status === 'PUBLISHED') return { status: 'published' }
    if (cp.sending) return uncertain
    if (['ERROR', 'EXPIRED'].includes(status)) return failed
    if (status !== 'FINISHED') return processing
    // Persist intent before the only non-idempotent publish call.
    cp.sending = true
    await save()
    const published = await get(base + j.external + '/media_publish', {
      method: 'POST',
      body: new URLSearchParams({ creation_id: cp.container }),
    })
    if (!published.ok) return processing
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
    )
      return {
        status: 'published',
        remote: cp.video,
        link: 'https://www.youtube.com/watch?v=' + encodeURIComponent(cp.video),
      }
    if (
      ['failed', 'rejected', 'deleted'].includes(status) ||
      item?.processingDetails?.processingStatus === 'failed'
    )
      return {
        status: 'attention',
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
          snippet: { title: d.title, description: d.description },
          status: {
            privacyStatus: d.privacy,
            selfDeclaredMadeForKids: d.audience === 'kids',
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
  if (r.status === 308) {
    const range = r.headers.get('range')
    const start = range ? Number(range.match(/^bytes=0-(\d+)$/)?.[1]) + 1 : 0
    if (!Number.isSafeInteger(start) || start >= a.size) return uncertain
    const length = Math.min(8 * 1024 ** 2, a.size - start)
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
    if (r.status === 308) return uploading
  }
  if (!r.ok)
    return [401, 403].includes(r.status)
      ? await wait(r)
      : r.status >= 500 || r.status === 429
        ? uploading
        : uncertain
  cp.video = (await data(r)).id
  if (!cp.video) return uncertain
  await save()
  return { status: 'processing', remote: cp.video }
}
