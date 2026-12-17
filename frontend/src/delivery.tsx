import { type Account, type Platform } from './accounts'
import type { Draft } from './studio'
import { api } from './api'
export type Job = {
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
  submit: (fn: () => Promise<void>) => void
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
  function publish() {
    if (!account) return
    const detail =
      p === 'youtube'
        ? snapshot.title +
          ' · ' +
          snapshot.privacy +
          ' · ' +
          (snapshot.audience === 'kids' ? 'Made for kids' : 'Not made for kids')
        : snapshot.caption
    if (
      !confirm(
        (demo ? 'Simulate ' : 'Publish ') +
          p +
          ' now to ' +
          account.label +
          ' (' +
          account.external +
          ')?\n' +
          detail,
      )
    )
      return
    submit(async () => {
      await api('/jobs', {
        post,
        provider: p,
        external: account.external,
        snapshot,
        confirm: true,
      })
    })
  }
  return (
    <section className="delivery">
      <b>
        {p === 'youtube' ? 'YouTube' : 'Instagram'} ·{' '}
        {job?.label || account?.label}
      </b>
      {job ? (
        <div>
          {status(job)} {job.reason}{' '}
          {job.link && <a href={job.link}>View post</a>}
        </div>
      ) : (
        <>
          {reason && <small>{reason}</small>}
          <button disabled={!!reason} onClick={publish}>
            {demo ? 'Simulate now' : 'Publish now'}
          </button>
        </>
      )}
    </section>
  )
}
