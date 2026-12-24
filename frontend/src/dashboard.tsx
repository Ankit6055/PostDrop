import { PlatformIcon } from './brand'
import {
  CalendarClock,
  ChevronDown,
  History as HistoryIcon,
} from 'lucide-react'
import { useState } from 'react'
import { api } from './api'
import { Empty, Head, when } from './page'
import { accountOf, isActive, status, type Job } from './delivery'
import { expired, type Account } from './accounts'
import { platformName, platforms, type Post } from './draft'

function History({ job }: { job: Job }) {
  const [items, set] = useState<
    { at: number; status: string; reason: string; version: number }[]
  >()
  const [error, say] = useState('')
  return (
    <details
      onToggle={(e) => {
        if (!e.currentTarget.open) return
        say('')
        api('/jobs/' + job.id + '/attempts')
          .then(set)
          .catch((e) => say(e.message))
      }}
    >
      <summary>
        Attempts <ChevronDown />
      </summary>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        !items && <small>Loading…</small>
      )}
      {items?.length === 0 && <small>No recorded attempts.</small>}
      {items?.map((a, i) => (
        <p key={i} className="meta">
          <span>{when(a.at)}</span>
          <span>Version {a.version}</span>
          <span>
            {status(a)}
            {a.reason && '. ' + a.reason}
          </span>
        </p>
      ))}
    </details>
  )
}
const channelKey = (j: Job) => j.provider + ':' + j.external

export function Posts({
  past = false,
  jobs,
  posts,
  accounts,
  open,
  busy,
}: {
  past?: boolean
  jobs: Job[]
  posts: Post[]
  accounts?: Account[]
  open: (post: string) => void
  busy: boolean
}) {
  const [filter, choose] = useState('')
  const all = jobs.filter((j) => isActive(j) !== past)
  // Records keep the name an account had, so list each account once.
  const channels = [...new Map(all.map((j) => [channelKey(j), j])).values()]
  // Its last post may have moved to the other list meanwhile.
  const current = channels.some((j) => channelKey(j) === filter) ? filter : ''
  const rows = all.filter((j) => !current || channelKey(j) === current)
  if (!past) rows.sort((a, b) => a.due - b.due)
  return (
    <section>
      <Head title={past ? 'History' : 'Scheduled'}>
        {channels.length > 1 && (
          <select
            aria-label="Filter by account"
            value={current}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">All accounts</option>
            {platforms.map((p) => {
              const mine = channels.filter((j) => j.provider === p)
              return (
                mine.length > 0 && (
                  <optgroup key={p} label={platformName[p]}>
                    {mine.map((j) => (
                      <option key={channelKey(j)} value={channelKey(j)}>
                        {j.label || 'Disconnected accounts'}
                      </option>
                    ))}
                  </optgroup>
                )
              )
            })}
          </select>
        )}
      </Head>
      {list()}
    </section>
  )
  function list() {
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
          const account = accounts && accountOf(j, accounts)
          const stuck =
            accounts && isActive(j) && (!account || expired(account))
          return (
            <article key={j.id} className="record">
              <PlatformIcon name={j.provider} />
              <div>
                <b dir="auto">{j.title || post?.name || 'Video'}</b>
                <small className="meta">
                  <span>{platformName[j.provider]}</span>
                  <span dir="auto">{j.label || 'Disconnected account'}</span>
                  <span>
                    {past ? 'Updated' : 'Starts'}{' '}
                    {when(past ? j.updated : j.due)}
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
                {stuck && (
                  <small className="error">
                    Account {account ? 'needs reconnecting' : 'disconnected'}.{' '}
                    <a href="#connections">Reconnect</a>
                  </small>
                )}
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
}
