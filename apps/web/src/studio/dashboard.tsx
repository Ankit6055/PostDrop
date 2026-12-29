import { FileName } from '../shared/file-name'
import { PlatformIcon } from '../shared/brand'
import {
  CalendarClock,
  ChevronDown,
  History as HistoryIcon,
} from 'lucide-react'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { api } from '../shared/api'
import { AccountChoice } from '../shared/choice'
import { Empty, Head, page, when } from '../shared/page'
import { Bone, Loading, postRow } from '../shared/skeleton'
import { accountOf, isActive, status, type Job } from '../publishing/delivery'
import { expired, type Account } from '../accounts/accounts'
import { platformName, type Post } from '../compose/draft'
import { DeleteDraft } from '../compose/drafts'

function History({ job }: { job: Job }) {
  const [items, set] = useState<
    { at: number; status: string; reason: string; version: number }[]
  >()
  const [error, say] = useState('')
  // A closed one has nothing on its way.
  const [opened, open] = useState(false)
  return (
    <details
      className="group col-[2/-1] text-caption text-muted"
      onToggle={(e) => {
        open(e.currentTarget.open)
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
        opened &&
        !items && (
          <Loading what="attempts" className="grid gap-3 py-2">
            <Bone className="w-64" />
            <Bone className="w-48" after={1} />
          </Loading>
        )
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
  some,
  value,
  choose,
}: {
  jobs: Job[]
  // Whether these are only posts of the accounts chosen in the sidebar.
  some?: boolean
  value: string
  choose: (channel: string) => void
}) {
  // Records keep the name an account had, so list each account once.
  const channels = [...new Map(jobs.map((j) => [channelKey(j), j])).values()]
  if (channels.length < 2) return null
  return (
    <AccountChoice
      className="w-auto max-w-[min(50%,260px)] max-md:in-[.planning~section]:w-full max-md:in-[.planning~section]:max-w-none"
      label="Filter by account"
      some={some}
      accounts={channels.map((j) => ({
        provider: j.provider,
        value: channelKey(j),
        label: j.label || 'Disconnected accounts',
      }))}
      value={value}
      choose={choose}
    />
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
  pending,
  jobs,
  hidden,
  problem,
  posts,
  accounts,
  open,
  removal,
  busy,
}: {
  past?: boolean
  // Takes the place of the posts until they're known.
  pending?: ReactNode
  jobs: Job[]
  // The posts of accounts that aren't shown, when only some are.
  hidden?: { these: string; jobs: Job[]; show: () => void }
  // Why older posts are missing.
  problem?: string
  posts: Post[]
  accounts?: Account[]
  open: (post: string) => void
  // What deleting a draft does and affects.
  removal: (post: Post) => Omit<ComponentProps<typeof DeleteDraft>, 'post'>
  busy: boolean
}) {
  const [filter, choose] = useState('')
  const mine = (j: Job) => isActive(j) !== past
  const all = jobs.filter(mine)
  // Its last post may have moved to the other list meanwhile.
  const current = all.some((j) => channelKey(j) === filter) ? filter : ''
  const rows = all.filter((j) => !current || channelKey(j) === current)
  if (!past) rows.sort((a, b) => a.due - b.due)
  return (
    <section className={page}>
      <Head title={past ? 'History' : 'Scheduled'}>
        <ChannelFilter
          jobs={all}
          some={!!hidden}
          value={current}
          choose={choose}
        />
      </Head>
      {problem && (
        <p className="error mb-3">Some older posts are missing. {problem}</p>
      )}
      {list()}
    </section>
  )
  function list() {
    if (pending) return pending
    if (!rows.length && hidden?.jobs.some(mine))
      return (
        <Empty
          icon={past ? HistoryIcon : CalendarClock}
          title={
            (past ? 'No history for ' : 'Nothing is scheduled for ') +
            hidden.these
          }
          action={{ label: 'Show all accounts', run: hidden.show }}
        >
          Posts of your other accounts are hidden.
        </Empty>
      )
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
            <article key={j.id} className={'record ' + postRow}>
              <PlatformIcon name={j.provider} />
              <div>
                <b dir="auto">
                  <FileName>{j.title || post?.name || 'Video'}</FileName>
                </b>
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
                <div className="flex items-center gap-1 justify-self-end">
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
                  {/* It's no longer listed under Drafts. */}
                  {j.status === 'published' && post?.done && (
                    <DeleteDraft post={post} {...removal(post)} />
                  )}
                </div>
              )}
              <History job={j} />
            </article>
          )
        })}
      </div>
    )
  }
}
