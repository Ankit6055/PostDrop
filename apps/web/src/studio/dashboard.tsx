import { PlatformIcon } from '../shared/brand'
import {
  CalendarClock,
  ChevronDown,
  History as HistoryIcon,
} from 'lucide-react'
import { useState } from 'react'
import { api } from '../shared/api'
import { Empty, Head, page, when } from '../shared/page'
import { accountOf, isActive, status, type Job } from '../publishing/delivery'
import { expired, type Account } from '../accounts/accounts'
import { platformName, platforms, type Post } from '../compose/draft'

function History({ job }: { job: Job }) {
  const [items, set] = useState<
    { at: number; status: string; reason: string; version: number }[]
  >()
  const [error, say] = useState('')
  return (
    <details
      className="group col-[2/-1] text-caption text-muted"
      onToggle={(e) => {
        if (!e.currentTarget.open) return
        say('')
        api('/jobs/' + job.id + '/attempts')
          .then(set)
          .catch((e) => say(e.message))
      }}
    >
      <summary className="inline-flex list-none items-center gap-1 rounded-sm hover:text-ink">
        Attempts <ChevronDown className="size-3.5 group-open:rotate-180" />
      </summary>
      {error ? (
        <p className="mt-1.5" role="alert">
          {error}
        </p>
      ) : (
        !items && <small>Loading…</small>
      )}
      {items?.length === 0 && <small>No recorded attempts.</small>}
      {items?.map((a, i) => (
        <p key={i} className="mt-1.5 flex flex-wrap gap-x-3">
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
export const channelKey = (j: Job) => j.provider + ':' + j.external

export function ChannelFilter({
  jobs,
  value,
  choose,
}: {
  jobs: Job[]
  value: string
  choose: (channel: string) => void
}) {
  // Records keep the name an account had, so list each account once.
  const channels = [...new Map(jobs.map((j) => [channelKey(j), j])).values()]
  if (channels.length < 2) return null
  return (
    <select
      className="w-auto max-w-[min(50%,260px)] text-ellipsis max-md:in-[.planning~section]:w-full max-md:in-[.planning~section]:max-w-none"
      aria-label="Filter by account"
      value={value}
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
  )
}
// Tells when the account a post is waiting for can't publish it.
export function Stuck({ job, accounts }: { job: Job; accounts?: Account[] }) {
  if (!accounts || !isActive(job)) return null
  const account = accountOf(job, accounts)
  if (account && !expired(account)) return null
  return (
    <small className="error">
      Account {account ? 'needs reconnecting' : 'disconnected'}.{' '}
      <a href="#connections">Reconnect</a>
    </small>
  )
}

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
  // Its last post may have moved to the other list meanwhile.
  const current = all.some((j) => channelKey(j) === filter) ? filter : ''
  const rows = all.filter((j) => !current || channelKey(j) === current)
  if (!past) rows.sort((a, b) => a.due - b.due)
  return (
    <section className={page}>
      <Head title={past ? 'History' : 'Scheduled'}>
        <ChannelFilter jobs={all} value={current} choose={choose} />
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
          return (
            // Every row is its own grid, so a fixed last column keeps them aligned.
            <article key={j.id} className="record grid grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)_140px] items-center gap-x-3.5 gap-y-1 px-4 py-3 max-md:grid-cols-[auto_minmax(0,1fr)] max-md:items-start max-md:gap-x-3 max-md:gap-y-2 max-md:py-3.5 max-md:*:nth-[n+3]:col-start-2 max-md:*:nth-[n+3]:col-end-auto max-md:*:nth-[n+3]:justify-self-start">
              <PlatformIcon name={j.provider} />
              <div>
                <b dir="auto">{j.title || post?.name || 'Video'}</b>
                <small className="flex flex-wrap gap-x-3">
                  <span>{platformName[j.provider]}</span>
                  <span dir="auto">{j.label || 'Disconnected account'}</span>
                  <span>
                    {past ? 'Updated' : 'Starts'}{' '}
                    {when(past ? j.updated : j.due)}
                  </span>
                </small>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <strong className={'status ' + j.status}>{status(j)}</strong>{' '}
                {j.link && (
                  <a href={j.link} target="_blank" rel="noreferrer">
                    View post
                  </a>
                )}
                {j.reason && <small>{j.reason}</small>}
                <Stuck job={j} accounts={accounts} />
              </div>
              {j.gone ? (
                <small className="justify-self-end">Draft deleted</small>
              ) : (
                <button
                  className="secondary justify-self-end"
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
