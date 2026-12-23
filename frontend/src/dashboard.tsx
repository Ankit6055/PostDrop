import { PlatformIcon } from './brand'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { api } from './api'
import { status, type Job } from './delivery'
import type { Post } from './studio'

export const isActive = (j: Job) =>
  ['scheduled', 'uploading', 'processing'].includes(j.status)

function History({ job }: { job: Job }) {
  const [items, set] = useState<
    { at: number; status: string; reason: string; version: number }[]
  >([])
  const [error, say] = useState('')
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open)
          api('/jobs/' + job.id + '/attempts')
            .then(set)
            .catch((e) => say(e.message))
      }}
    >
      <summary>
        Attempts <ChevronDown />
      </summary>
      {error}
      {items.length === 0 && <small>No recorded attempts.</small>}
      {items.map((a, i) => (
        <p key={i}>
          {new Date(a.at).toLocaleString()} · v{a.version} · {a.status}{' '}
          {a.reason}
        </p>
      ))}
    </details>
  )
}
export function Posts({
  past = false,
  jobs,
  posts,
  open,
  busy,
}: {
  past?: boolean
  jobs: Job[]
  posts: Post[]
  open: (post: string) => void
  busy: boolean
}) {
  const rows = jobs.filter((j) => isActive(j) !== past)
  if (!past) rows.sort((a, b) => a.due - b.due)
  return (
    <>
      {!rows.length && (
        <div className="panel empty">
          <p>
            {past
              ? 'Published, failed and canceled posts will appear here.'
              : 'Nothing is scheduled. Posts you schedule or publish show their progress here.'}
          </p>
          <a className="secondary" href="#create">
            Create a post
          </a>
        </div>
      )}
      {rows.map((j) => {
        const post = posts.find((p) => p.id === j.post)
        return (
          <article key={j.id} className="record">
            <PlatformIcon name={j.provider} />
            <div>
              <b>{j.title || post?.name || 'Video'}</b>
              <br />
              {j.provider === 'instagram' ? 'Instagram' : 'YouTube'} ·{' '}
              {j.label || 'Disconnected account'}
              <br />
              <small>
                {past ? 'Updated' : 'Start'}{' '}
                {new Date(past ? j.updated : j.due).toLocaleString()}{' '}
                {Intl.DateTimeFormat().resolvedOptions().timeZone}
              </small>
            </div>
            <div>
              <strong className={'status ' + j.status}>{status(j)}</strong>{' '}
              {j.link && (
                <a href={j.link} target="_blank" rel="noreferrer">
                  View post
                </a>
              )}
              <div>{j.reason}</div>
            </div>
            {j.gone ? (
              <small>Draft deleted</small>
            ) : (
              <button disabled={busy} onClick={() => open(j.post)}>
                {j.status === 'scheduled'
                  ? 'Edit schedule'
                  : j.status === 'failed'
                    ? 'Review and retry'
                    : 'Open draft'}
              </button>
            )}
            <History job={j} />
          </article>
        )
      })}
    </>
  )
}
