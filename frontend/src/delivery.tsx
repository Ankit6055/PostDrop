import { useState } from 'react'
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
      ? 'Connect ' + p + ' above.'
      : missing
        ? 'Complete YouTube title, visibility and audience.'
        : '')
  const [simulateFailure, fail] = useState(false)
  const retry = job?.status === 'failed'
  function resume() {
    if (job && confirm('Resume the original saved job for ' + job.label + '?'))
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
    if (job && confirm('Cancel the waiting ' + p + ' job?'))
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
    const detail =
      p === 'youtube'
        ? snapshot.title +
          ' · ' +
          snapshot.privacy +
          ' · ' +
          (snapshot.audience === 'kids'
            ? 'Made for kids'
            : 'Not made for kids') +
          '\n' +
          snapshot.description
        : snapshot.caption
    const when = later ? new Date(due).toLocaleString() + ' ' + zone : 'now'
    if (
      !confirm(
        (demo ? 'Simulate ' : 'Start publishing ') +
          p +
          ' to ' +
          account.label +
          ' (' +
          account.external +
          ') ' +
          when +
          '?\n' +
          detail,
      )
    )
      return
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
          { ...body, action: retry ? 'retry' : 'edit', version: job.version },
          'PATCH',
        )
      else await api('/jobs', body)
    })
  }
  return (
    <section className="delivery">
      <b>
        {p === 'youtube' ? 'YouTube' : 'Instagram'} ·{' '}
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
          <button onClick={cancel}>Cancel schedule</button>
        </>
      )}
      {job?.status === 'attention' && job.reason?.startsWith('Reconnect') && (
        <button onClick={resume}>Resume after reconnecting</button>
      )}
      {(!job || waiting || retry) && (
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
          {reason && <small>{reason}</small>}
          <button disabled={!!reason} onClick={() => publish(false)}>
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
                onClick={() => publish(true)}
              >
                {waiting ? 'Update schedule' : 'Schedule'}
              </button>
            </>
          )}
        </>
      )}
    </section>
  )
}
