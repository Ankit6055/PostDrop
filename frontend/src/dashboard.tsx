import { PlatformIcon } from './brand'
import {
  CalendarClock,
  History as HistoryIcon,
  ChevronDown,
} from 'lucide-react'
import { useState } from 'react'
import { api } from './api'
import { status, type Job } from './delivery'
import type { Post } from './studio'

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
export function Dashboard({
  jobs,
  posts,
  open,
  busy,
}: {
  jobs: Job[]
  posts: Post[]
  open: (post: string) => void
  busy: boolean
}) {
  const active = ['scheduled', 'uploading', 'processing']
  const lists = [
    jobs.filter((j) => active.includes(j.status)).sort((a, b) => a.due - b.due),
    jobs.filter((j) => !active.includes(j.status)),
  ]
  return (
    <section id="dashboard">
      {lists.map((rows, i) => (
        <section key={i}>
          <h2>
            {i ? <HistoryIcon /> : <CalendarClock />}
            {i ? 'History' : 'Upcoming and in progress'}
          </h2>
          {!rows.length && (
            <p>
              {i
                ? 'Published, failed and canceled destinations will appear here.'
                : 'No upcoming posts.'}
            </p>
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
                    {i ? 'Updated' : 'Start'}{' '}
                    {new Date(i ? j.updated : j.due).toLocaleString()}{' '}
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
        </section>
      ))}
    </section>
  )
}
