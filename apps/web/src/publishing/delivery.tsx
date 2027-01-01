import { PlatformIcon } from '../shared/brand'
import { Clock, Plus, RefreshCw, Scheduled, Send } from '../shared/icons'
import { useEffect, useMemo, useRef, useState } from 'react'
import { expired, type Account, type Platform } from '../accounts/accounts'
import {
  channelsFor,
  platformName,
  platforms,
  textFor,
  type Snapshot,
  type Text,
} from '../compose/draft'
import { api, isLost } from '../shared/api'
import { openDialog } from '../shared/dialog'
import { capitalize, when } from '../shared/page'
import type { Target } from './progress'
import { MomentField } from '../shared/moment'
import { soon } from '../shared/dates'
import { Summary } from './summary'
import {
  badPartner,
  crowded,
  isPartner,
  tagLength,
} from '../../../api/src/publishing/text'
export type Job = {
  title: string
  id: string
  post: string
  provider: Platform
  external: string
  label: string
  status: string
  version: number
  due: number
  reason: string
  // What lets a post that needs attention continue.
  fix: 'reconnect' | 'resume' | null
  link: string
  remote: string
  updated: number
  // The still image it was confirmed with, if the creator chose one.
  cover?: string | null
  // The confirmed version may differ from the current draft.
  video?: string | null
  excerpt?: string | null
  gone: number
  // Whether the draft was edited after this post was scheduled.
  outdated: boolean
  // Whether the draft no longer goes to this account.
  dropped: boolean
  // How much of the video YouTube has, in percent, while it's being sent.
  uploaded: number | null
  // When the next try to start the upload is, if there may be one.
  again: number | null
}
export const isActive = (j: Job) =>
  ['scheduled', 'uploading', 'processing'].includes(j.status)
// Whether its state may change within the next minute.
export const startsSoon = (j: Job) =>
  isActive(j) && (j.status !== 'scheduled' || j.due < Date.now() + 60000)
export const status = (
  j: Pick<Job, 'status'> & Partial<Pick<Job, 'uploaded'>>,
) =>
  j.status === 'attention'
    ? 'Needs attention'
    : capitalize(j.status) +
      (typeof j.uploaded === 'number' ? ` ${j.uploaded}%` : '')
export const accountOf = (j: Job, accounts: Account[]) =>
  accounts.find((a) => a.provider === j.provider && a.external === j.external)

// The API gives the latest 500 posts, of all accounts together. When there may be
// more, this asks for those that a page is about.
export function useOlder(jobs: Job[], query: string) {
  const crowded = !!query && jobs.length >= 500
  const [older, setOlder] = useState<{ query: string; jobs: Job[] }>()
  const [problem, setProblem] = useState('')
  // New posts can change the others too, so they are asked for again.
  const latest = crowded && jobs
  useEffect(() => {
    if (!latest) return
    const controller = new AbortController()
    api('/jobs?' + query, undefined, 'GET', controller.signal).then(
      (jobs) => {
        if (controller.signal.aborted) return
        setOlder({ query, jobs })
        setProblem('')
      },
      (e) => controller.signal.aborted || setProblem(e.message),
    )
    return () => controller.abort()
  }, [latest, query])
  const merged = useMemo(() => {
    if (!crowded) return jobs
    const extra = older?.jobs
    if (!extra?.length) return jobs
    const known = new Set(jobs.map((j) => j.id))
    return [...jobs, ...extra.filter((j) => !known.has(j.id))]
  }, [crowded, jobs, older])
  if (!crowded) return { jobs, complete: true, problem: '' }
  return {
    jobs: merged,
    // Until then, an empty page may only look like one.
    complete: !problem && older?.query === query,
    problem,
  }
}

type Row = {
  key: string
  provider: Platform
  label: string
  external: string
  account?: Account
  job?: Job
  // Missing when the draft no longer posts to this account.
  text?: Text
  // Why this account can't be published to yet.
  reason: string
  // The account whose scheduled post this one takes over.
  from?: Row
  // Whether its scheduled post ends, as the post no longer goes there.
  drop?: boolean
}
type Action = 'publish' | 'schedule' | 'update' | 'cancel' | 'resume'
const isWaiting = (r: Row) => r.job?.status === 'scheduled'
// What's scheduled can still move to another time, but not take a new text.
const isFixed = (r: Row) => isWaiting(r) && (!r.text || !!r.reason)
// Accounts that were chosen take over from those that no longer are, first
// within a platform. Each keeps the time of the one before it.
function pairUp(free: Row[], left: Row[]) {
  const moves = new Map<Row, Row>()
  const rest = new Set(left)
  for (const alike of [true, false])
    for (const r of free) {
      if (moves.has(r)) continue
      const from = [...rest].find((x) => !alike || x.provider === r.provider)
      if (!from) continue
      moves.set(r, from)
      rest.delete(from)
    }
  return { moves, rest: [...rest] }
}
type Review = { action: Action; rows: Row[] }

export const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
export const local = (time: number) =>
  new Date(time - new Date(time).getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
export const count = (n: number) => (n === 1 ? '1 account' : n + ' accounts')

const listFormat = new Intl.ListFormat('en')
const encoder = new TextEncoder()
const angleRe = /[<>]/
function missing(p: Platform, t: Text) {
  if (p === 'instagram')
    return crowded(t.caption)
      ? 'Use up to 30 hashtags and 20 mentions in the caption.'
      : ''
  if (p === 'linkedin') return t.commentary?.trim() ? '' : 'Add some text first.'
  const parts = [
    !t.title.trim() && 'a title',
    !t.privacy && 'the visibility',
    !t.audience && 'the audience',
  ].filter((x) => x !== false)
  if (parts.length)
    return 'Add ' + listFormat.format(parts) + ' first.'
  // YouTube counts bytes, and most letters outside English take two or more.
  if (encoder.encode(t.description).length > 5000)
    return 'Shorten the description. Emoji and non-English letters count as more than one character on YouTube.'
  if (tagLength(t.short?.tags ?? []) > 500)
    return 'Remove some tags. Together they can have up to 500 characters.'
  if (t.short?.partner && !isPartner(t.short.partner)) return badPartner
  return angleRe.test(t.title) || angleRe.test(t.description)
    ? 'Remove < and > from the title and description.'
    : ''
}
function rowsFor(
  d: Snapshot,
  accounts: Account[],
  jobs: Job[],
  problems: Record<Platform, string>,
): Row[] {
  const rows = platforms
    .filter((p) => d[p])
    .flatMap((p) => {
      const picked = channelsFor(d, p, accounts)
      return accounts
        .filter((a) => picked.some((c) => c.id === a.id))
        .map((a) => {
          const text = textFor(d, picked.find((c) => c.id === a.id)!.custom)
          return {
            key: a.id,
            provider: p,
            label: a.label,
            external: a.external,
            account: a,
            job: jobs.find(
              (j) => j.provider === p && j.external === a.external,
            ),
            text,
            reason: expired(a)
              ? 'Reconnect this account first.'
              : problems[p] || missing(p, text),
          }
        })
    })
  return [
    ...rows,
    ...jobs
      // One that was canceled there is over, and only matters in History.
      .filter(
        (j) => j.status !== 'canceled' && !rows.some((r) => r.job === j),
      )
      .map((j) => ({
        key: j.id,
        provider: j.provider,
        label: j.label || 'Disconnected account',
        external: j.external,
        account: accountOf(j, accounts),
        job: j,
        reason: '',
      })),
  ]
}

// By the width of the list, which is beside the preview. In ems, so that large
// text gets the room it needs.
const target = (boxes: boolean) =>
  'grid min-h-13 items-center gap-x-3 gap-y-1.5 py-2.25 pr-4 ' +
  (boxes
    ? 'grid-cols-[15px_auto_minmax(0,1fr)_auto_auto] pl-4 @max-[46em]:grid-cols-[18px_auto_minmax(0,1fr)_auto]'
    : // Nothing to tick, so the icons begin where the boxes would.
      'grid-cols-[0_auto_minmax(0,1fr)_auto_auto] pl-1 @max-[46em]:grid-cols-[0_auto_minmax(0,1fr)_auto]')
const acts =
  'acts flex flex-wrap items-center justify-end gap-1 empty:hidden @max-[46em]:col-[3/-1] @max-[46em]:justify-start @max-[46em]:has-[.quiet:first-child]:-ml-3 max-md:@max-[46em]:has-[.quiet:first-child]:-ml-2 max-md:*:[.quiet]:px-2'
const foot = 'flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5'

export function Publishing({
  post,
  snapshot,
  accounts,
  shows,
  manage,
  jobs,
  problems,
  demo,
  paused,
  upcoming = [],
  unsaved,
  slot,
  submit,
  watch,
}: {
  post: string
  snapshot: Snapshot
  accounts: Account[]
  // Whether an account is one of those the studio shows now.
  shows: (a: Account) => boolean
  // Leads to where a platform or one of its accounts is connected.
  manage: (p: Platform, a?: Account) => void
  jobs: Job[]
  problems: Record<Platform, string>
  demo: boolean
  // Whether PostDrop doesn't send anything right now.
  paused?: boolean
  // Platforms that can't be connected yet.
  upcoming?: Platform[]
  unsaved: boolean
  // A time picked in the calendar.
  slot?: number
  // Saves the draft first, unless what was saved is all that's needed. Shows
  // the message the callback resolves to, or how the targets are doing.
  submit: (
    fn: (fail: (t: Target, problem: string) => void) => Promise<string>,
    how?: {
      asSaved?: boolean
      // What to say didn't happen when the draft couldn't be saved.
      unsent?: string
      keepTime?: boolean
      targets?: Target[]
    },
  ) => void
  // Shows how a post that's on its way is doing.
  watch: (t: Target) => void
}) {
  const rows = rowsFor(snapshot, accounts, jobs, problems)
  const [picks, pick] = useState<Record<string, boolean>>({})
  const [failing, fail] = useState<Record<string, boolean>>({})
  const [time, setTime] = useState('')
  // Whether the accounts planned for the same time move along.
  const [together, bring] = useState(false)
  const [review, setReview] = useState<Review>({ action: 'publish', rows: [] })
  const dialog = useRef<HTMLDialogElement>(null)
  // The time planned for this post, until another one is typed.
  useEffect(() => setTime(slot ? local(slot) : ''), [slot])
  const due = new Date(time).getTime()
  const { action } = review
  const late = action === 'schedule' && !(due > Date.now())
  // A canceled post is only sent again when it's ticked on purpose.
  const open = (r: Row) => !!r.text && (!r.job || r.job.status === 'canceled')
  // Neither is one for an account the studio doesn't show, even when it was
  // ticked while it did.
  const away = (r: Row) => !!r.account && !shows(r.account)
  const box = (r: Row) => r.key + (away(r) ? ' away' : '')
  const ticked = (r: Row) =>
    open(r) && !r.reason && (picks[box(r)] ?? (!r.job && !away(r)))
  const { moves, rest } = pairUp(
    rows
      .filter(
        (r) => open(r) && !r.reason && !away(r) && (picks[box(r)] ?? true),
      )
      // Those it was never sent to come before those where it was canceled.
      .sort((a, b) => Number(!!a.job) - Number(!!b.job)),
    rows.filter((r) => isWaiting(r) && !r.text && r.account && !away(r)),
  )
  const leaving = new Map([...moves].map(([to, from]) => [from, to]))
  // It may still take over once what it lacks is there.
  const unready = rest.length
    ? rows.find((r) => open(r) && r.reason && !away(r))
    : undefined
  const drops = unready ? [] : rest
  const rearranged = moves.size + drops.length > 0
  const chosen = rows.filter((r) => ticked(r) && !moves.has(r))
  const boxes = rows.some(open)
  const outdated = rows.filter(
    (r) =>
      !away(r) &&
      r.text &&
      !r.reason &&
      r.job?.status === 'scheduled' &&
      (r.job.outdated || unsaved),
  )
  const changes = [
    ...[...moves].map(([to, from]) => ({ ...to, from })),
    ...outdated,
    ...drops.map((r) => ({ ...r, drop: true })),
  ]
  // When the post goes out elsewhere, which is likely meant for the others too.
  const planned = rows
    .filter((r) => isWaiting(r) && r.job!.due > Date.now())
    .sort((a, b) => a.job!.due - b.job!.due)
  const usual = (
    planned.find((r) => r.provider === chosen[0]?.provider) ?? planned[0]
  )?.job!.due
  // The accounts that go out with the one whose time changes.
  const [moved] = review.rows
  const along =
    action === 'schedule' && moved && isWaiting(moved)
      ? rows.filter(
          (r) =>
            r.key !== moved.key &&
            isWaiting(r) &&
            r.text &&
            !away(r) &&
            Math.abs(r.job!.due - moved.job!.due) < 60000,
        )
      : []
  const going = together ? [...review.rows, ...along] : review.rows
  function ask(action: Action, rows: Row[], time?: number) {
    bring(false)
    if (time) setTime(local(time))
    setReview({ action, rows })
    openDialog(dialog.current)
  }
  function send(r: Row) {
    const { job, provider, external, key, from, drop } = r
    if (from)
      return api(
        '/jobs/' + from.job!.id,
        {
          action: 'switch',
          version: from.job!.version,
          to: { provider, external },
          snapshot,
          due: from.job!.due,
        },
        'PATCH',
      )
    if (drop)
      return api(
        '/jobs/' + job!.id,
        { action: 'cancel', version: job!.version },
        'PATCH',
      )
    if (action === 'schedule' && isFixed(r))
      return api(
        '/jobs/' + job!.id,
        { action: 'move', version: job!.version, due },
        'PATCH',
      )
    if (action === 'cancel' || action === 'resume')
      return api('/jobs/' + job!.id, { action, version: job!.version }, 'PATCH')
    const start =
      action === 'update' ? job!.due : action === 'schedule' ? due : undefined
    return job
      ? api(
          '/jobs/' + job.id,
          {
            action: job.status === 'scheduled' ? 'edit' : 'retry',
            version: job.version,
            snapshot,
            due: start,
          },
          'PATCH',
        )
      : api('/jobs', {
          post,
          provider,
          external,
          snapshot,
          confirm: true,
          simulateFailure: !!failing[key],
          due: start,
        })
  }
  function confirm() {
    dialog.current?.close()
    // The planned time stays while another account could still move to it,
    // which takes the same as its Change time button.
    const unmoved =
      !!slot &&
      (action === 'publish' || time === local(slot)) &&
      rows.some(
        (r) =>
          r.job?.status === 'scheduled' &&
          r.text &&
          !r.reason &&
          local(r.job.due) !== local(slot) &&
          !going.some((x) => x.key === r.key),
      )
    const targets = going.map(({ provider, external, label, job }) => ({
      provider,
      external,
      label,
      before: job?.version,
    }))
    submit(
      async (fail) => {
        const problems: string[] = []
        // One account's failure must not hold back the others.
        const settled = await Promise.allSettled(going.map((r) => send(r)))
        for (let i = 0; i < settled.length; i++) {
          const outcome = settled[i]
          if (outcome.status === 'fulfilled') continue
          const r = going[i]
          const e = outcome.reason as Error
          // Only the answer may have been lost.
          const problem = isLost(e)
            ? 'Can’t reach PostDrop, so this may have gone through. Check its status before you try again.'
            : e.message
          problems.push(r.label + ': ' + problem)
          fail(targets[i], problem)
        }
        const done = going.length - problems.length
        if (!done) throw Error(problems.join(' '))
        pick({})
        const verb = {
          publish: 'Sent to ',
          schedule: 'Scheduled for ',
          update: 'Updated for ',
          cancel: 'Schedule canceled for ',
          resume: 'Resumed for ',
        }[action]
        return problems.length
          ? `${verb}${done} of ${count(going.length)}. ${problems.join(' ')}`
          : rearranging
            ? 'Schedule updated.'
            : verb + count(done) + '.'
      },
      {
        asSaved:
          action === 'cancel' ||
          action === 'resume' ||
          (action === 'schedule' && going.every(isFixed)),
        unsent:
          action === 'publish'
            ? 'Nothing was posted.'
            : going.some((r) => r.from || isWaiting(r))
              ? 'Your schedule wasn’t changed.'
              : 'Nothing was scheduled.',
        keepTime: unmoved || !['publish', 'schedule'].includes(action),
        targets: ['publish', 'resume'].includes(action) ? targets : undefined,
      },
    )
  }
  const retrying =
    action === 'publish' && review.rows.some((r) => r.job?.status === 'failed')
  const rearranging = review.rows.some((r) => r.from || r.drop)
  const title = {
    publish: retrying ? 'Retry post' : demo ? 'Simulate now' : 'Publish now',
    schedule: review.rows.some((r) => r.job?.status === 'scheduled')
      ? 'Change schedule'
      : 'Schedule post',
    update: rearranging ? 'Update schedule' : 'Update scheduled posts',
    cancel: 'Cancel schedule',
    resume: 'Continue this post',
  }[action]
  return (
    <div className="grid min-w-0 gap-4 @container">
      <h2 className="mt-3">Publishing</h2>
      <div className="card">
        <div className="list">
          {rows.map((r) => {
            const { job } = r
            const waiting = job?.status === 'scheduled'
            const blocked =
              job && !r.account && isActive(job)
                ? 'This account is disconnected. '
                : ''
            const stopped = job?.status === 'attention' ? job.fix : null
            const reconnect = stopped === 'reconnect'
            const from = moves.get(r)
            const heir = leaving.get(r)
            return (
              <div key={r.key} className={target(boxes)}>
                {open(r) ? (
                  <input
                    type="checkbox"
                    className="m-0 size-3.75 accent-ink max-md:size-4.5 @max-[32em]:mt-[calc((1lh-15px)/2)] @max-[32em]:self-start @max-[32em]:max-md:mt-[calc((1lh-18px)/2)]"
                    aria-label={'Include ' + r.label}
                    checked={ticked(r) || !!from}
                    disabled={!!r.reason}
                    onChange={(e) =>
                      pick({ ...picks, [box(r)]: e.target.checked })
                    }
                  />
                ) : (
                  <i />
                )}
                <PlatformIcon
                  name={r.provider}
                  className="@max-[32em]:on-first-line"
                />
                <div className="grid">
                  <b className="min-w-0 wrap-anywhere">
                    <bdi>{r.label}</bdi>
                  </b>
                  {away(r) && <small>Not in view</small>}
                  {waiting && (
                    <small>
                      Starts {when(job.due)}, {zone}
                    </small>
                  )}
                  {(blocked ||
                    (waiting && r.account && expired(r.account))) && (
                    <small className="error">
                      {blocked}Reconnect it before the post starts, or cancel.
                    </small>
                  )}
                  {waiting && !r.text && r.account && (
                    <small className="error">
                      Not selected above, but still scheduled.{' '}
                      {heir ? (
                        <>
                          Update the schedule to move it to{' '}
                          <bdi>{heir.label.trim()}</bdi>.
                        </>
                      ) : (
                        'Cancel it here if you don’t want it.'
                      )}
                    </small>
                  )}
                  {from && (
                    <small>
                      Not scheduled yet. Takes over {when(from.job!.due)} from{' '}
                      <bdi>{from.label.trim()}</bdi>.
                    </small>
                  )}
                  {job?.reason && !from && <small>{job.reason}</small>}
                  {job?.status === 'published' && !job.external && (
                    <small>
                      This video already went to an account you disconnected.
                    </small>
                  )}
                  {r.reason &&
                    (!job || !isActive(job)) &&
                    job?.status !== 'published' && (
                      <small className="error">{r.reason}</small>
                    )}
                </div>
                <strong
                  className={
                    'status has-[+_.acts:empty]:col-[4/-1] has-[+_.acts:empty]:justify-self-end @max-[32em]:col-[3/-1] @max-[32em]:justify-self-start @max-[32em]:has-[+_.acts:empty]:col-[3/-1] @max-[32em]:has-[+_.acts:empty]:justify-self-start ' +
                    (from ? '' : (job?.status ?? ''))
                  }
                >
                  {from
                    ? 'Not scheduled'
                    : job
                      ? status(job)
                      : r.reason
                        ? 'Not ready'
                        : planned.length
                          ? 'Not scheduled'
                          : 'Ready'}
                </strong>
                <div className={acts}>
                  {job?.link && (
                    <a
                      className="link tap"
                      href={job.link}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View post
                    </a>
                  )}
                  {job && isActive(job) && !waiting && (
                    <button
                      type="button"
                      className="quiet"
                      aria-label={'Show progress for ' + r.label}
                      onClick={() => watch(job)}
                    >
                      Show progress
                    </button>
                  )}
                  {waiting && (
                    <>
                      {r.text && !r.reason && (
                        <button
                          type="button"
                          className="quiet"
                          aria-label={
                            (demo ? 'Simulate' : 'Publish') + ' now to ' + r.label
                          }
                          onClick={() => ask('publish', [r])}
                        >
                          <Send />
                          {demo ? 'Simulate now' : 'Publish now'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="quiet"
                        aria-label={'Change time for ' + r.label}
                        onClick={() => ask('schedule', [r], slot ?? job.due)}
                      >
                        <Clock />
                        Change time
                      </button>
                      <button
                        type="button"
                        className="quiet"
                        aria-label={'Cancel schedule for ' + r.label}
                        onClick={() => ask('cancel', [r])}
                      >
                        Cancel
                      </button>
                    </>
                  )}
                  {job?.status === 'failed' && r.text && (
                    <button
                      type="button"
                      className="primary"
                      disabled={!!r.reason}
                      aria-label={'Retry ' + r.label}
                      onClick={() => ask('publish', [r])}
                    >
                      <RefreshCw />
                      Retry
                    </button>
                  )}
                  {stopped && r.account && !expired(r.account) ? (
                    <button
                      type="button"
                      className="primary"
                      aria-label={
                        (reconnect ? 'Resume ' : 'Check again on ') + r.label
                      }
                      onClick={() => ask('resume', [r])}
                    >
                      <RefreshCw />
                      {reconnect ? 'Resume' : 'Check again'}
                    </button>
                  ) : (
                    (reconnect ||
                      blocked ||
                      (r.account && expired(r.account))) && (
                      <button
                        type="button"
                        className="secondary"
                        aria-label={'Reconnect ' + r.label}
                        onClick={() => manage(r.provider, r.account)}
                      >
                        <RefreshCw />
                        Reconnect
                      </button>
                    )
                  )}
                </div>
              </div>
            )
          })}
          {platforms
            .filter(
              (p) =>
                snapshot[p] && !rows.some((r) => r.provider === p && r.text),
            )
            .map((p) => (
              <div key={p} className={target(boxes)}>
                <i />
                <PlatformIcon name={p} />
                {accounts.some((a) => a.provider === p) ? (
                  <div className="grid">
                    <b className="min-w-0 wrap-anywhere">{platformName[p]}</b>
                    <small>Choose at least one account above.</small>
                  </div>
                ) : (
                  <>
                    <div className="grid">
                      <b className="min-w-0 wrap-anywhere">
                        {platformName[p]}
                      </b>
                      <small>
                        {upcoming.includes(p)
                          ? 'Coming soon. Posts can’t go there yet.'
                          : 'No account connected yet.'}
                      </small>
                    </div>
                    {!upcoming.includes(p) && (
                      <div className={acts}>
                        <button
                          type="button"
                          className="secondary max-w-full whitespace-normal"
                          onClick={() => manage(p)}
                        >
                          <Plus />
                          Connect {platformName[p]}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
        </div>
        {unready && (
          <div className={foot}>
            <small>
              What’s scheduled can move to <bdi>{unready.label.trim()}</bdi> once
              that account is ready.
            </small>
          </div>
        )}
        {changes.length > 0 && (
          <div className={foot}>
            <small className="mr-auto min-w-0 flex-1 @max-[46em]:flex-auto @max-[46em]:w-full">
              {rearranged
                ? 'You changed where this post goes. The schedule stays as it was until you update it.'
                : 'Scheduled posts keep the text, cover and video you confirmed.'}
            </small>
            <button
              type="button"
              className={
                (rearranged ? 'primary' : 'secondary') + ' @max-[46em]:flex-1'
              }
              disabled={paused && changes.some((r) => !('drop' in r))}
              onClick={() => ask('update', changes)}
            >
              <Scheduled />
              {rearranged
                ? 'Update schedule'
                : outdated.length === 1
                  ? 'Update scheduled post'
                  : `Update ${outdated.length} scheduled posts`}
            </button>
          </div>
        )}
        {rows.some((r) => open(r) && !moves.has(r)) && (
          <div className={foot}>
            <small className="mr-auto @max-[46em]:w-full">
              {paused
                ? 'Publishing is switched off on PostDrop right now. Save your draft to post it later.'
                : chosen.length
                  ? count(chosen.length) + ' selected'
                  : 'Select an account that’s ready.'}
            </small>
            <button
              type="button"
              className="secondary @max-[46em]:flex-1"
              disabled={paused || !chosen.length}
              onClick={() => ask('schedule', chosen, slot ?? usual)}
            >
              <Scheduled />
              Schedule
            </button>
            <button
              type="button"
              className={
                (rearranged ? 'secondary' : 'primary') + ' @max-[46em]:flex-1'
              }
              disabled={paused || !chosen.length}
              onClick={() => ask('publish', chosen)}
            >
              <Send />
              {demo ? 'Simulate now' : 'Publish now'}
            </button>
          </div>
        )}
      </div>
      <dialog className="review" tabIndex={-1} ref={dialog} aria-label={title}>
        <h2>{title}?</h2>
        {demo && <small>Demo · No live publishing</small>}
        {action === 'cancel' && (
          <p>The draft and your other accounts will stay unchanged.</p>
        )}
        {action === 'resume' && (
          <p>
            PostDrop checks what already happened, then continues the original
            post. It’s never published twice.
          </p>
        )}
        {action === 'publish' && <p>Publishing starts now.</p>}
        {action === 'update' && (
          <p>
            Start times stay the same.{' '}
            {rearranging
              ? 'Each account gets the text, cover and video shown here.'
              : 'Only the text, cover and video change.'}
          </p>
        )}
        {action === 'schedule' && (
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Suggested times">
            {soon().map((t) => (
              <button
                key={t.time}
                type="button"
                className="secondary min-h-8 text-caption"
                aria-pressed={due === t.time}
                onClick={() => setTime(local(t.time))}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
        {action === 'schedule' && (
          <MomentField
            label="Publishing starts"
            value={time}
            set={setTime}
            late={!!time && late}
          />
        )}
        {action === 'schedule' &&
          !review.rows.some(isWaiting) &&
          !slot &&
          usual &&
          time === local(usual) && (
            <small>The same time as what’s already scheduled.</small>
          )}
        {along.length > 0 && (
          <label className="check">
            <input
              type="checkbox"
              checked={together}
              onChange={(e) => bring(e.target.checked)}
            />
            Also move {count(along.length)} planned for the same time
          </label>
        )}
        <div className="review-list">
          {going.map((r) => (
            <div key={r.key}>
              <b>
                <PlatformIcon name={r.provider} />
                <bdi>{r.label}</bdi>
              </b>
              {r.from && (
                <p>
                  Instead of <bdi>{r.from.label.trim()}</bdi>, where it won’t be
                  posted.
                </p>
              )}
              {r.drop && <p>Its schedule is canceled. Nothing is posted here.</p>}
              {action === 'schedule' && isFixed(r) && (
                <p>The text, cover and video stay as you confirmed them.</p>
              )}
              {r.text && !isFixed(r) && action !== 'cancel' && action !== 'resume' && (
                <>
                  <Summary
                    p={r.provider}
                    text={r.text}
                    starts={
                      action === 'update' ? (r.from ?? r).job!.due : undefined
                    }
                  />
                  {demo && !r.job && !r.from && (
                    <label className="check">
                      <input
                        type="checkbox"
                        aria-label={'Simulate a failure on ' + r.label}
                        checked={!!failing[r.key]}
                        onChange={(e) =>
                          fail({ ...failing, [r.key]: e.target.checked })
                        }
                      />
                      Simulate a failure
                    </label>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
        <div className="bar">
          <button
            type="button"
            className="secondary"
            onClick={() => dialog.current?.close()}
          >
            Go back
          </button>
          <button
            type="button"
            className="primary"
            disabled={late}
            onClick={confirm}
          >
            Confirm
          </button>
        </div>
      </dialog>
    </div>
  )
}
