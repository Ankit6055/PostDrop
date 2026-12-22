import { PlatformIcon } from './brand'
import { CalendarClock, Send } from 'lucide-react'
import { useState, useRef } from 'react'
import { type Account, type Platform } from './accounts'
import type { Draft } from './studio'
import { api } from './api'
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
  link: string
  remote: string
  updated: number
  gone: number
}
export type Snapshot = Draft & { original: string; alternate: string | null }
export const status = (j: Job) =>
  j.status === 'attention'
    ? 'Needs attention'
    : j.status[0].toUpperCase() + j.status.slice(1)
export function Delivery({
  job,
  account,
  post,
  snapshot,
  p,
  demo,
  submit,
  problem,
}: {
  job?: Job
  account?: Account
  post: string
  snapshot: Snapshot
  p: Platform
  demo: boolean
  submit: (fn: () => Promise<void>, skipSave?: boolean) => void
  problem: string
}) {
  const missing =
    p === 'youtube' &&
    (!snapshot.title.trim() || !snapshot.privacy || !snapshot.audience)
  const reason =
    problem ||
    (!account
      ? 'Connect ' + (p === 'instagram' ? 'Instagram' : 'YouTube')
      : missing
        ? 'Complete YouTube title, visibility and audience.'
        : '')
  const [simulateFailure, fail] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const [action, setAction] = useState<
    'now' | 'schedule' | 'cancel' | 'resume'
  >('now')
  function review(next: typeof action) {
    setAction(next)
    dialog.current?.showModal()
  }
  const retry = job?.status === 'failed'
  const canceled = job?.status === 'canceled'
  function resume() {
    if (job)
      submit(async () => {
        await api(
          '/jobs/' + job.id,
          { action: 'resume', version: job.version },
          'PATCH',
        )
      }, true)
  }
  const waiting = job?.status === 'scheduled'
  const [time, setTime] = useState('')
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const due = new Date(time).getTime()
  function cancel() {
    if (job)
      submit(async () => {
        await api(
          '/jobs/' + job.id,
          { action: 'cancel', version: job.version },
          'PATCH',
        )
      }, true)
  }
  function publish(later: boolean) {
    if (!account) return
    submit(async () => {
      const body = {
        post,
        provider: p,
        external: account.external,
        snapshot,
        confirm: true,
        simulateFailure,
        due: later ? due : undefined,
      }
      if (job)
        await api(
          '/jobs/' + job.id,
          {
            ...body,
            action: retry || canceled ? 'retry' : 'edit',
            version: job.version,
          },
          'PATCH',
        )
      else await api('/jobs', body)
    })
  }
  const later = action === 'schedule'
  const label =
    action === 'cancel'
      ? 'Cancel schedule'
      : action === 'resume'
        ? 'Resume saved post'
        : later
          ? waiting
            ? 'Update schedule'
            : 'Schedule post'
          : retry
            ? 'Retry post'
            : demo
              ? 'Simulate now'
              : 'Publish now'
  const platform = p === 'youtube' ? 'YouTube Short' : 'Instagram Reel'
  return (
    <section className="delivery">
      <dialog className="review" ref={dialog} aria-label={label}>
        <div className="bar">
          <b>
            <PlatformIcon name={p} />
            {platform}
          </b>
          {demo && <small>Demo · No live publishing</small>}
        </div>
        <h2>{label}?</h2>
        <p>
          {job?.label || account?.label} ({job?.external || account?.external})
        </p>
        {action === 'cancel' ? (
          <p>The draft and your other destinations will stay unchanged.</p>
        ) : action === 'resume' ? (
          <p>Continue the original saved post with the reconnected account.</p>
        ) : (
          <>
            <p>
              Publishing starts{' '}
              {later ? new Date(due).toLocaleString() + ' · ' + zone : 'now'}.
            </p>
            {p === 'youtube' && (
              <p>
                Visibility · {snapshot.privacy}
                <br />
                Made for kids · {snapshot.audience === 'kids' ? 'Yes' : 'No'}
              </p>
            )}
            <div className="review-text">
              {p === 'youtube' ? (
                <>
                  <b>{snapshot.title}</b>
                  <br />
                  {snapshot.description}
                </>
              ) : (
                snapshot.caption || 'No caption'
              )}
            </div>
          </>
        )}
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
            onClick={() => {
              dialog.current?.close()
              if (action === 'cancel') cancel()
              else if (action === 'resume') resume()
              else publish(later)
            }}
          >
            Confirm
          </button>
        </div>
      </dialog>
      <b>
        <PlatformIcon name={p} />
        {platform}
        {job || account ? ' · ' : ''}
        {job?.label || account?.label}
      </b>
      {job && (
        <div>
          {status(job)} {job.reason}{' '}
          {job.link && <a href={job.link}>View post</a>}
        </div>
      )}
      {waiting && (
        <>
          <small>
            Starts {new Date(job.due).toLocaleString()} {zone}. Draft edits
            apply only when you update this job.
          </small>
          <button onClick={() => review('cancel')}>Cancel schedule</button>
        </>
      )}
      {job?.status === 'attention' && job.reason?.startsWith('Reconnect') && (
        <button onClick={() => review('resume')}>
          Resume after reconnecting
        </button>
      )}
      {(!job || waiting || retry || canceled) && (
        <>
          {demo && !job && (
            <label className="destination">
              <input
                type="checkbox"
                checked={simulateFailure}
                onChange={(e) => fail(e.target.checked)}
              />
              Simulate a failure on {p}
            </label>
          )}
          {reason &&
            (!account && !problem ? (
              <button
                onClick={() => {
                  const panel =
                    document.querySelector<HTMLDetailsElement>('#connections')
                  if (panel) {
                    panel.open = true
                    panel.scrollIntoView({ block: 'center' })
                    panel
                      .querySelector('summary')
                      ?.focus({ preventScroll: true })
                  }
                }}
              >
                {reason}
              </button>
            ) : (
              <small>{reason}</small>
            ))}
          <button
            className="now"
            disabled={!!reason}
            onClick={() => review('now')}
          >
            <Send />
            {retry ? 'Retry ' + p : demo ? 'Simulate now' : 'Publish now'}
          </button>
          {!retry && (
            <>
              <label>
                Start publishing · {zone}
                <input
                  type="datetime-local"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
              </label>
              {time && !(due > Date.now()) && (
                <small>Choose a future time.</small>
              )}
              <button
                disabled={!!reason || !(due > Date.now())}
                onClick={() => review('schedule')}
              >
                <CalendarClock />
                {waiting ? 'Update schedule' : 'Schedule'}
              </button>
            </>
          )}
        </>
      )}
    </section>
  )
}
