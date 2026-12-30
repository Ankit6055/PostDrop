import type { jobs } from '../db/schema'
import { graph, seal, unseal } from '../accounts/accounts'
import { coverOf, signed, type Asset, type Content } from '../media/media'
import { report } from '../shared'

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
  // How many requests to start the upload were sent, and when the next one may
  // be. Saved before each, so a crash can't add tries or skip a wait.
  starts?: number
  again?: number
  video?: string
  // Who YouTube says can see the video, once it's out.
  visibility?: string
  // How often the thumbnail was sent. Set once the video itself is out.
  thumbnail?: number
  // What there is to say about the thumbnail, once that is over.
  note?: string
  simulateFailure?: boolean
}
export type Outcome = {
  status: 'published' | 'attention' | 'failed' | 'processing' | 'uploading'
  reason?: string
  fix?: 'reconnect' | 'resume'
  link?: string
  remote?: string
  // How long the provider wants to be left alone, in milliseconds.
  after?: number
}
// Continuing is safe after any of these: a saved checkpoint is checked with the
// provider first, and never published twice.
export const uncertain: Outcome = {
  status: 'attention',
  fix: 'resume',
  reason:
    'It isn’t clear yet whether this post went out. Look for it on the platform first. Check again to update this status.',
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
  reason: 'The platform didn’t accept this post. Check the video, cover and settings, then retry.',
}
const processing: Outcome = { status: 'processing' }
const uploading: Outcome = { status: 'uploading' }
const limited: Outcome = {
  status: 'failed',
  reason:
    'This channel’s daily YouTube upload limit is reached. Nothing was posted. Retry tomorrow.',
}
// PostDrop's own Google project is turned off or set up wrong.
const misconfigured: Outcome = {
  status: 'failed',
  reason:
    'YouTube isn’t accepting PostDrop’s requests right now. Nothing was posted and your account is fine. Retry later.',
}
const barred: Outcome = {
  status: 'failed',
  reason:
    'YouTube didn’t let this channel upload. It may be suspended, or uploads may be paused for its security. Check YouTube Studio, then retry.',
}
// What YouTube names as wrong with the text.
const faults: Record<string, string> = {
  invalidTitle: 'title',
  invalidDescription: 'description',
  invalidTags: 'tags',
}
// Why YouTube gave up on a video it has, by its failureReason or
// rejectionReason.
const verdicts: Record<string, string> = {
  codec: 'it can’t read this video format',
  conversion: 'it couldn’t convert this video',
  invalidFile: 'it can’t read this file',
  emptyFile: 'the file arrived empty',
  tooSmall: 'the file is too small',
  uploadAborted: 'the upload was cut off',
  duplicate: 'it’s a duplicate of a video already on the channel',
  copyright: 'of a copyright claim',
  claim: 'of a content claim',
  trademark: 'of a trademark claim',
  legal: 'of a legal complaint',
  length: 'it’s too long for this channel',
  inappropriate: 'it breaks YouTube’s content rules',
  termsOfUse: 'it breaks YouTube’s terms',
  uploaderAccountClosed: 'the channel is closed',
  uploaderAccountSuspended: 'the channel is suspended',
}
const spent: Outcome = {
  status: 'failed',
  reason:
    'PostDrop has used all the uploads YouTube allows it today, for all creators together. Nothing was uploaded. Retry after midnight Pacific time, or schedule it for a later day.',
}
// Each request to start an upload uses up one of the project's day, so an outage
// ends a post's tries long before it could take them all.
const startTries = 3
// Two minutes, then ten.
const startWait = (n: number) => 120000 * 5 ** (n - 1)
// The longest that a provider's Retry-After is waited for.
const longest = 3600000
const unstarted: Outcome = {
  status: 'failed',
  reason:
    'YouTube isn’t accepting this upload right now, so PostDrop stopped trying. Nothing was posted, so it’s safe to retry. Wait at least an hour first.',
}
const full: Outcome = {
  status: 'failed',
  reason: 'Instagram’s daily posting limit reached. Retry this tomorrow.',
}
// A video that is out. If others can see it than the creator chose, that's for
// them to settle on YouTube. Checking again only looks, so it can't post twice.
function out(cp: Checkpoint, wanted: string, note?: string): Outcome {
  const at = {
    remote: cp.video,
    // Only Shorts are uploaded. Phones open this address in the Shorts player,
    // and YouTube itself sends anything else on to its usual page.
    link: 'https://www.youtube.com/shorts/' + encodeURIComponent(cp.video!),
  }
  if (!cp.visibility || !wanted || cp.visibility === wanted)
    return { ...at, status: 'published', reason: note || undefined }
  return {
    ...at,
    status: 'attention',
    fix: 'resume',
    reason:
      `This video is on YouTube, but it’s ${cp.visibility} instead of ${wanted}. Change it in YouTube Studio, then check again. Posting it again would make a second copy.` +
      (note ? ' ' + note : ''),
  }
}
const refusal =
  'Posted, but YouTube refused your thumbnail. Your channel may not be able to use custom ones yet. You can set it in YouTube Studio.'
const without =
  'Posted, but your thumbnail couldn’t be added. You can set it in YouTube Studio.'
// A video that only waits for its thumbnail is out, so nothing that goes wrong
// from then on may make it look like a post that failed.
export const conclude = (cp: Checkpoint, o: Outcome, wanted: string): Outcome =>
  cp.thumbnail !== undefined &&
  cp.note === undefined &&
  ['failed', 'attention'].includes(o.status)
    ? out(cp, wanted, without)
    : o
// Meta asks for one look a minute at a Reel it prepares, for five minutes at
// most. Its container stays valid for a day, so looking again later is fine.
export const looks = 5
export const unprepared: Outcome = {
  status: 'attention',
  fix: 'resume',
  reason:
    'Instagram hasn’t finished preparing this Reel, so nothing is published yet. Check again in a few minutes to continue.',
}
// Each one takes 50 of the 10,000 quota units all creators share in a day.
const thumbnailTries = 4
// Every look at a video takes a unit too, so they get further apart, up to five
// minutes. All of them take about two and a half hours.
export const checks = 40
export const rest = (n: number) =>
  Math.min(Math.round(5000 * 1.5 ** n), 300000)
// Looks to wait for processing to end before sending the thumbnail anyway,
// which is half an hour.
const patience = 14
// Uploads can be MP4 or MOV. YouTube looks into the file itself.
const fileType = 'application/octet-stream'
// How long a publish call without a clear answer is given to show up.
const grace = 300000
// How long an answer asks to be left alone, as seconds or as a date.
function pause(r: Response) {
  const value = r.headers.get('retry-after') ?? ''
  const ms = /^\s*\d+\s*$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - Date.now()
  return Math.max(ms || 0, 0)
}
// Status codes alone are ambiguous: Instagram reports expired tokens and rate
// limits as 400, and YouTube reports an exhausted quota as 403.
async function wait(r: Response): Promise<Outcome & { unclear?: boolean }> {
  const error = (await r.json<any>().catch(() => null))?.error
  // Google's newer errors say it in the details.
  const reasons: string[] = [error?.errors, error?.details]
    .flat()
    .flatMap((x: any) => x?.reason ?? [])
  const has = (...list: string[]) => reasons.some((x) => list.includes(x))
  report('provider', 'HTTP ' + r.status, {
    code: error?.code,
    subcode: error?.error_subcode,
    reasons,
  })
  if (has('uploadLimitExceeded')) return limited
  if (has('quotaExceeded', 'dailyLimitExceeded')) return spent
  if (error?.code === 9) return full
  // The request may still have worked.
  if (r.status === 408 || r.status >= 500 || [1, 2].includes(error?.code))
    return { ...processing, unclear: true }
  if (
    r.status === 429 ||
    has('rateLimitExceeded', 'userRateLimitExceeded') ||
    [4, 17, 32, 613].includes(error?.code)
  )
    return {
      ...processing,
      after: Math.min(Math.max(pause(r), 60000), longest),
    }
  if (has('accessNotConfigured', 'SERVICE_DISABLED')) return misconfigured
  if (
    has(
      'forbidden',
      'authenticatedUserAccountClosed',
      'authenticatedUserAccountSuspended',
      'channelClosed',
      'channelSuspended',
      'unsupportedSupervisedAccount',
    )
  )
    return barred
  const fault = reasons.find((x) => Object.hasOwn(faults, x))
  if (fault)
    return {
      status: 'failed',
      reason: `YouTube refused the ${faults[fault]}. Change it in the draft, then retry.`,
    }
  if (
    r.status === 401 ||
    r.status === 403 ||
    [10, 190, 200].includes(error?.code)
  )
    return revoked
  return failed
}
const data = async (r: Response) => await r.json<any>()
const igLinkRe = /^https:\/\/(www\.)?instagram\.com\//
const ytLocationRe = /^https:\/\/(www|youtube)\.googleapis\.com\//
const rangeRe = /^bytes=0-(\d+)$/
export async function advance(
  e: CloudflareBindings,
  j: Job,
  a: Asset,
  token: string,
  cp: Checkpoint,
  save: () => Promise<void>,
  // Saves like the above and takes one of the day's YouTube uploads with it, or
  // does neither and resolves to false.
  admit: () => Promise<boolean> = async () => (await save(), true),
  parsed?: Content,
): Promise<Outcome> {
  const d: Content = parsed ?? JSON.parse(j.metadata)
  const cover = coverOf(j.provider, d)
  const headers = { Authorization: 'Bearer ' + token }
  const get = (
    url: string,
    init: Omit<RequestInit, 'headers'> & {
      headers?: Record<string, string>
    } = {},
  ) =>
    fetch(url, {
      ...init,
      headers: { ...headers, ...init.headers },
      redirect: 'manual',
      // Long enough for a part of a video. Without it, a lost connection would
      // hold up the whole step.
      signal: AbortSignal.timeout(120000),
    })
  if (j.provider === 'instagram') {
    const base = graph(e) + '/'
    if (!cp.container) {
      const [videoUrl, coverUrl] = await Promise.all([
        signed(e, a),
        cover ? signed(e, { ...a, id: cover }) : null,
      ])
      const body = new URLSearchParams({
        media_type: 'REELS',
        caption: d.caption,
        video_url: videoUrl,
      })
      if (coverUrl) body.set('cover_url', coverUrl)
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
      return settling ? { ...processing, after: o.after } : uncertain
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
        typeof link === 'string' && igLinkRe.test(link) ? link : undefined,
    }
  }
  if (cp.video) {
    const r = await get(
      'https://www.googleapis.com/youtube/v3/videos?part=status,processingDetails&id=' +
        encodeURIComponent(cp.video),
    )
    // The video exists, so anything but a lost grant means keep polling.
    if (!r.ok) {
      const o = await wait(r)
      if (o === revoked) return revoked
      // The day's quota comes back at midnight Pacific time.
      return { ...processing, after: o === spent ? longest : o.after }
    }
    const item = (await data(r)).items?.[0]
    const status = item?.status?.uploadStatus
    if (
      status === 'processed' ||
      item?.processingDetails?.processingStatus === 'succeeded'
    ) {
      cp.visibility = item?.status?.privacyStatus ?? cp.visibility
      if (!cover || cp.note !== undefined) return out(cp, d.privacy, cp.note)
      const finish = async (note: string) => {
        cp.note = note
        await save()
        return out(cp, d.privacy, note)
      }
      // A Short may ignore a thumbnail set before processing is over.
      if (
        item?.processingDetails?.processingStatus === 'processing' &&
        j.tries < patience
      ) {
        if (cp.thumbnail === undefined) {
          cp.thumbnail = 0
          await save()
        }
        return processing
      }
      if ((cp.thumbnail ?? 0) >= thumbnailTries) return finish(without)
      cp.thumbnail = (cp.thumbnail ?? 0) + 1
      const [, image] = await Promise.all([save(), e.MEDIA.get(cover)])
      if (!image) return finish(without)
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
      if (set.ok) return finish('')
      const o = await wait(set)
      if (o.status === 'processing') return { ...processing, after: o.after }
      if (o === spent || o === misconfigured) return finish(without)
      // Unlike elsewhere, 403 means this channel can't use thumbnails.
      return set.status === 401 ? revoked : finish(refusal)
    }
    if (
      ['failed', 'rejected', 'deleted'].includes(status) ||
      item?.processingDetails?.processingStatus === 'failed'
    ) {
      const why =
        verdicts[item.status?.rejectionReason ?? item.status?.failureReason]
      return {
        status: 'attention',
        fix: 'resume',
        reason: why
          ? `YouTube didn’t accept this video because ${why}. See YouTube Studio for details.`
          : 'YouTube processing failed. Check YouTube Studio.',
      }
    }
    return processing
  }
  if (!cp.session) {
    const starts = cp.starts ?? 0
    const left = (cp.again ?? 0) - Date.now()
    // Also after a crash during the last try, whose answer is lost.
    if (starts >= startTries) return unstarted
    if (left > 0) return { ...uploading, after: left }
    cp.starts = starts + 1
    cp.again = Date.now() + startWait(cp.starts)
    // Google counts every request that starts an upload, even one it refuses.
    if (!(await admit())) return spent
    const { tags = [], ai, paid, partner } = d.short ?? {}
    // YouTube only reads the parts that the address names.
    const parts = [
      'snippet',
      'status',
      ...(paid || partner ? ['paidProductPlacementDetails'] : []),
      ...(partner ? ['brandPartner'] : []),
    ]
    // Without the address in its answer, no video can come of a request. So
    // sending another one is safe, whatever happened to this one.
    const r = await get(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=' +
        parts.join(),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Upload-Content-Length': String(a.size),
          'X-Upload-Content-Type': fileType,
        },
        body: JSON.stringify({
          snippet: {
            title: d.title,
            description: d.description,
            ...(tags.length && { tags }),
          },
          status: {
            privacyStatus: d.privacy,
            selfDeclaredMadeForKids: d.audience === 'kids',
            ...(ai && { containsSyntheticMedia: true }),
          },
          ...((paid || partner) && {
            paidProductPlacementDetails: { hasPaidProductPlacement: true },
          }),
          ...(partner && {
            brandPartner: partner.startsWith('@')
              ? { channelHandle: partner }
              : { channelId: partner },
          }),
        }),
      },
    ).catch((error) => report('provider', error, { job: j.id }))
    if (!r?.ok) {
      const o = r ? await wait(r) : processing
      if (o === failed && partner)
        return {
          ...failed,
          reason:
            'YouTube rejected this video. Check the brand partner’s channel, or leave it out, then retry.',
        }
      if (o.status !== 'processing') return o
      const asked = r ? pause(r) : 0
      // Asking again any sooner than YouTube wants would only waste a try.
      if (cp.starts >= startTries || asked > longest) return unstarted
      const until = Date.now() + asked
      if (until > cp.again) {
        cp.again = until
        await save()
      }
      return { ...uploading, after: Math.max(cp.again - Date.now(), 0) }
    }
    const location = r.headers.get('location')
    if (!location || !ytLocationRe.test(location)) return failed
    cp.session = await seal(e, j.id, location)
    delete cp.again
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
    const start = range ? Number(range.match(rangeRe)?.[1]) + 1 : 0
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
    const [, part] = await Promise.all([
      moved || cp.last ? save() : Promise.resolve(),
      e.MEDIA.get(a.id, { range: { offset: start, length } }),
    ])
    if (!part) return failed
    r = await get(url, {
      method: 'PUT',
      headers: {
        'Content-Range': `bytes ${start}-${start + length - 1}/${a.size}`,
        'Content-Type': fileType,
      },
      body: await part.arrayBuffer(),
    })
    refused = true
  }
  // YouTube forgot this upload, and Google asks to start over then. That's only
  // safe while no run has saved that it sends the end of the video. The starts
  // so far still count, so this can't go on forever.
  const forgotten = [404, 410].includes(r.status)
  if (forgotten && !cp.last) {
    report('provider', 'Upload expired', { job: j.id })
    delete cp.session
    delete cp.at
    delete cp.last
    await save()
    return uploading
  }
  if (!r.ok) {
    const o = await wait(r)
    if (o === revoked) return revoked
    if (o.status === 'processing') return { ...uploading, after: o.after }
    // An answer to the last chunk is clear, unless another run sent it too. A
    // later one may only mean that the finished upload is no longer listed.
    return refused && !forgotten ? o : uncertain
  }
  cp.video = (await data(r)).id
  if (!cp.video) return uncertain
  // The upload is over, so nothing needs its address anymore.
  delete cp.session
  delete cp.at
  delete cp.last
  delete cp.starts
  await save()
  return { status: 'processing', remote: cp.video }
}
