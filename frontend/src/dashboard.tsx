import { PlatformIcon } from './brand'
import {
  CalendarClock,
  ChevronDown,
  History as HistoryIcon,
} from 'lucide-react'
import { useState } from 'react'
import { api } from './api'
import { Empty, when } from './page'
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
        <p key={i} className="meta">
          <span>{when(a.at)}</span>
          <span>Version {a.version}</span>
          <span>
            {a.status} {a.reason}
          </span>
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
  if (!rows.length)
    return past ? (
      <Empty icon={HistoryIcon} title="No history yet">
        Published, failed and canceled posts appear here.
      </Empty>
    ) : (
      <Empty icon={CalendarClock} title="Nothing is scheduled">
        Posts you schedule or publish show their progress here.
      </Empty>
    )
  return (
    <div className="card list">
      {rows.map((j) => {
        const post = posts.find((p) => p.id === j.post)
        return (
          <article key={j.id} className="record">
            <PlatformIcon name={j.provider} />
            <div>
              <b>{j.title || post?.name || 'Video'}</b>
              <small className="meta">
                <span>
                  {j.provider === 'instagram' ? 'Instagram' : 'YouTube'}
                </span>
                <span>{j.label || 'Disconnected account'}</span>
                <span>
                  {past ? 'Updated' : 'Starts'} {when(past ? j.updated : j.due)}
                </span>
              </small>
            </div>
            <div>
              <strong className={'status ' + j.status}>{status(j)}</strong>{' '}
              {j.link && (
                <a href={j.link} target="_blank" rel="noreferrer">
                  View post
                </a>
              )}
              {j.reason && <small>{j.reason}</small>}
            </div>
            {j.gone ? (
              <small>Draft deleted</small>
            ) : (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => open(j.post)}
              >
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
    </div>
  )
}
