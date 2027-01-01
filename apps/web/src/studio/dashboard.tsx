import { FileName } from '../shared/file-name'
import { PlatformIcon } from '../shared/brand'
import {
  Scheduled,
  ChevronDown,
  History as HistoryIcon,
} from '../shared/icons'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { AccountChoice } from '../shared/choice'
import { Empty, Head, page, Segments, calendar, when } from '../shared/page'
import { addDays, dayKey, sameDay } from '../shared/dates'
import { PostPicture } from '../shared/post-picture'
import { postArt, postRow } from '../shared/skeleton'
import { accountOf, isActive, status, type Job } from '../publishing/delivery'
import { expired, type Account } from '../accounts/accounts'
import { platformName, type Post } from '../compose/draft'
import type { DeleteDraft } from '../compose/drafts'
import { stopped } from './attention'
import { Attempts, Days } from './history'

function Actions({ job, children }: { job: Job; children: ReactNode }) {
  const [opened, open] = useState(false)
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 @max-[42rem]:col-span-2 @min-[42rem]:flex-col @min-[42rem]:items-end">
        {children}
        <button
          className="tap group gap-1 rounded-sm text-caption font-[450] text-muted hover:text-ink"
          aria-expanded={opened}
          onClick={() => open(!opened)}
        >
          Attempts <ChevronDown className="size-3.5 group-aria-expanded:rotate-180" />
        </button>
      </div>
      {opened && (
        <div className="col-span-full min-w-0 border-t border-line pt-2 text-caption text-muted @min-[42rem]:col-[2/-1]">
          <Attempts job={job} />
        </div>
      )}
    </>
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
      className="w-auto max-w-[min(50%,260px)] max-md:in-[.planning~section]:w-full max-md:in-[.planning~section]:max-w-none max-md:sideways:in-[.planning~section]:w-auto max-md:sideways:in-[.planning~section]:flex-[1_1_160px]"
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

// What became of a post. One that failed and lost its draft is only under All.
const outcomes: Record<string, { name: string; has: (j: Job) => boolean }> = {
  review: { name: 'To review', has: stopped },
  published: { name: 'Published', has: (j) => j.status === 'published' },
  canceled: { name: 'Canceled', has: (j) => j.status === 'canceled' },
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
  const [outcome, narrow] = useState('')
  const mine = (j: Job) => isActive(j) !== past
  const all = jobs.filter(mine)
  // Its last post may have moved to the other list meanwhile.
  const current = all.some((j) => channelKey(j) === filter) ? filter : ''
  const ofAccount = all.filter((j) => !current || channelKey(j) === current)
  const kinds = Object.keys(outcomes).filter(
    (key) => past && ofAccount.some(outcomes[key].has),
  )
  // A retry can empty the one that was chosen.
  const kind = kinds.length > 1 && kinds.includes(outcome) ? outcome : ''
  const rows = ofAccount.filter((j) => !kind || outcomes[kind].has(j))
  if (!past) rows.sort((a, b) => a.due - b.due)
  return (
    <section className={page}>
      <Head title={past ? 'History' : 'Scheduled'}>
        {kinds.length > 1 && (
          <Segments
            label="Filter by outcome"
            choices={{
              '': 'All',
              ...Object.fromEntries(kinds.map((k) => [k, outcomes[k].name])),
            }}
            value={kind}
            choose={narrow}
          />
        )}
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
          icon={past ? HistoryIcon : Scheduled}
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
        <Empty icon={Scheduled} title="Nothing is scheduled">
          Posts you schedule or publish show their progress here.
        </Empty>
      )
    if (past)
      return (
        <Days
          jobs={rows}
          posts={posts}
          busy={busy}
          open={open}
          removal={removal}
        />
      )
    const now = new Date()
    const days = new Map<string, Job[]>()
    for (const job of rows) {
      const key = dayKey(new Date(job.due))
      const list = days.get(key)
      if (list) list.push(job)
      else days.set(key, [job])
    }
    return (
      <div className="@container">
        {[...days].map(([day, entries]) => {
          const due = entries[0].due
          const date = new Date(due)
          const relative = sameDay(due, now)
            ? 'Today'
            : sameDay(due, addDays(now, 1))
              ? 'Tomorrow'
              : date.toLocaleDateString(undefined, { calendar, weekday: 'long' })
          return (
            <div key={day} className="mb-6">
              <h2 className="mb-2.5 flex flex-wrap items-baseline gap-x-2.5">
                {relative}
                <small className="font-[420]">
                  {date.toLocaleDateString(undefined, {
                    calendar,
                    day: 'numeric',
                    month: 'long',
                    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
                  })}
                </small>
              </h2>
              <div className="card list">
                {entries.map((j) => (
                  <article key={j.id} className={'record ' + postRow}>
                    <div className="flex flex-wrap items-center gap-2 @max-[42rem]:col-span-2 @max-[42rem]:justify-between @max-[42rem]:mb-1 @min-[42rem]:flex-col @min-[42rem]:items-start">
                      <time
                        className="text-base font-[580] tracking-tight tabular-nums"
                        dateTime={new Date(j.due).toISOString()}
                        title={when(j.due)}
                      >
                        {new Date(j.due).toLocaleTimeString(undefined, { timeStyle: 'short' })}
                      </time>
                      <strong className={'status ' + j.status}>{status(j)}</strong>
                    </div>
                    <PostPicture className={postArt} cover={j.cover} video={j.video} />
                    <div className="grid min-w-0 grid-cols-1 gap-1.5">
                      <h3 className="text-left text-md leading-snug font-[600] tracking-[-0.01em]" dir="auto">
                        <FileName>{j.title || posts.find((p) => p.id === j.post)?.name || 'Video'}</FileName>
                      </h3>
                      {j.excerpt && (
                        <p className="line-clamp-2 max-w-[65ch] text-left text-sm text-muted" dir="auto">{j.excerpt}</p>
                      )}
                      <span className="flex gap-1.5 text-caption">
                        <PlatformIcon name={j.provider} className="on-first-line" />
                        <span className="sr-only">{platformName[j.provider]}</span>
                        <bdi>{j.label || 'Disconnected account'}</bdi>
                      </span>
                      {j.outdated && <small>Draft changed since scheduling</small>}
                      {j.reason && <small>{j.reason}</small>}
                      <Stuck job={j} accounts={accounts} />
                      {j.link && <a className="tap justify-self-start" href={j.link} target="_blank" rel="noreferrer">View post</a>}
                    </div>
                    <Actions job={j}>
                      {j.gone ? (
                        <small>Draft deleted</small>
                      ) : (
                        <button className="secondary" disabled={busy} onClick={() => open(j.post)}>
                          {j.status === 'scheduled' ? 'Edit schedule' : 'Open draft'}
                        </button>
                      )}
                    </Actions>
                  </article>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    )
  }
}
