import { ArrowUpRight, ChevronDown, Film } from 'lucide-react'
import { useEffect, useState, type ComponentProps } from 'react'
import { api } from '../shared/api'
import { PlatformIcon } from '../shared/brand'
import { addDays, dayKey, sameDay } from '../shared/dates'
import { FileName } from '../shared/file-name'
import { calendar, when } from '../shared/page'
import {
  Bone,
  dayRow,
  entryRow,
  Loading,
  stopRow,
  thumb,
} from '../shared/skeleton'
import { status, type Job } from '../publishing/delivery'
import { platformName, type Post } from '../compose/draft'
import { DeleteDraft } from '../compose/drafts'
import { stopped } from './attention'

// What deleting a draft does and affects.
type Removal = (post: Post) => Omit<ComponentProps<typeof DeleteDraft>, 'post'>

// One video, with every account it went to.
type Entry = { post: string; at: number; jobs: Job[] }

// A post has one job per account, so a retry stays with the rest.
function entriesOf(jobs: Job[]) {
  const entries = new Map<string, Entry>()
  for (const j of jobs) {
    const entry = entries.get(j.post)
    if (entry) {
      entry.jobs.push(j)
      entry.at = Math.max(entry.at, j.updated)
    } else entries.set(j.post, { post: j.post, at: j.updated, jobs: [j] })
  }
  return [...entries.values()].sort((a, b) => b.at - a.at)
}

function dayName(at: number) {
  const now = new Date()
  const day = new Date(at)
  const write = (options: Intl.DateTimeFormatOptions) =>
    day.toLocaleDateString(undefined, { calendar, ...options })
  return {
    name: sameDay(at, now)
      ? 'Today'
      : sameDay(at, addDays(now, -1))
        ? 'Yesterday'
        : write({ weekday: 'long' }),
    date: write({
      day: 'numeric',
      month: 'long',
      year: day.getFullYear() === now.getFullYear() ? undefined : 'numeric',
    }),
  }
}

// Only what the heading of its day doesn't say already.
function moment(at: number, day: number) {
  const d = new Date(at)
  if (sameDay(at, new Date(day)))
    return d.toLocaleTimeString(undefined, { timeStyle: 'short' })
  if (d.getFullYear() !== new Date().getFullYear()) return when(at)
  return d.toLocaleString(undefined, {
    calendar,
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

// The image chosen here, or else the one YouTube shows. Its middle is the whole
// picture of a Short.
const picturesOf = (jobs: Job[]) => [
  ...new Set([
    ...jobs.flatMap((j) => (j.cover ? '/api/media/' + j.cover : [])),
    ...jobs.flatMap((j) =>
      j.provider === 'youtube' && /^[\w-]{11}$/.test(j.remote ?? '')
        ? `https://i.ytimg.com/vi/${j.remote}/hqdefault.jpg`
        : [],
    ),
  ]),
]

function Picture({ sources }: { sources: string[] }) {
  const [broken, setBroken] = useState<string[]>([])
  const src = sources.find((s) => !broken.includes(s))
  const skip = () => src && setBroken((list) => [...list, src])
  return (
    <span
      className={
        thumb +
        'relative grid place-items-center overflow-hidden bg-soft text-muted after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-line'
      }
    >
      {src ? (
        <img
          key={src}
          className="absolute inset-0 size-full object-cover"
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={skip}
          // YouTube answers with a small gray picture when it has none.
          onLoad={(e) =>
            src.startsWith('https:') &&
            e.currentTarget.naturalWidth <= 120 &&
            skip()
          }
        />
      ) : (
        <Film />
      )}
    </span>
  )
}

const dots: Record<string, string> = {
  published: 'bg-success',
  failed: 'bg-danger',
  attention: 'bg-danger',
}
export function Attempts({ job }: { job: Job }) {
  const [items, set] =
    useState<{ at: number; status: string; reason: string }[]>()
  const [error, say] = useState('')
  useEffect(() => {
    let stale = false
    api('/jobs/' + job.id + '/attempts').then(
      (items) => stale || set(items),
      (e) => stale || say(e.message),
    )
    return () => {
      stale = true
    }
  }, [job.id])
  if (error)
    return (
      <p className="mt-1.5" role="alert">
        {error}
      </p>
    )
  if (!items)
    return (
      <Loading what="attempts" className="grid gap-3 py-2">
        <Bone className="w-64" />
        <Bone className="w-48" after={1} />
      </Loading>
    )
  if (!items.length) return <small>No recorded attempts.</small>
  return (
    <ol className="mt-1.5 text-caption">
      {items.map((a, i) => (
        <li
          key={i}
          className="group/try relative grid gap-x-3 pb-2.5 pl-4.5 last:pb-0.5"
        >
          <i
            className={
              'absolute top-[calc(0.5lh-3px)] left-0.5 size-1.5 rounded-full ' +
              (dots[a.status] ?? 'bg-muted')
            }
          />
          {/* Leads to the one before it. */}
          <i className="absolute top-[calc(0.5lh+6px)] -bottom-[calc(0.5lh-6px)] left-1 w-0.5 bg-line group-last/try:hidden" />
          <span className="flex flex-wrap gap-x-2">
            <span className="text-ink">{status(a)}</span>
            <span className="text-muted">{when(a.at)}</span>
          </span>
          {a.reason && <span className="text-muted">{a.reason}</span>}
        </li>
      ))}
    </ol>
  )
}

function Stop({ job: j, day }: { job: Job; day: number }) {
  const [opened, open] = useState(false)
  const account = j.label.trim() || 'Disconnected account'
  return (
    <li className={'record ' + stopRow}>
      <PlatformIcon name={j.provider} />
      <span className="min-w-0">
        <span className="sr-only">{platformName[j.provider]} </span>
        <bdi>{account}</bdi>
      </span>
      {/* What happened opens right below the status it explains. */}
      <button
        type="button"
        className="group/toggle tap col-start-2 min-h-6 flex-wrap justify-start justify-self-start gap-x-2.5 gap-y-1 rounded-sm text-left text-muted hover:text-ink @min-[48rem]:col-start-3"
        aria-expanded={opened}
        onClick={() => open(!opened)}
      >
        <span className="sr-only">Attempts: </span>
        <strong className={'status ' + j.status}>{status(j)}</strong>
        <span className="flex items-center gap-1 text-caption font-normal whitespace-nowrap">
          <time
            dateTime={new Date(j.updated).toISOString()}
            title={when(j.updated)}
          >
            {moment(j.updated, day)}
          </time>
          <ChevronDown className="size-3.5 transition-transform group-aria-expanded/toggle:rotate-180 motion-reduce:transition-none" />
        </span>
      </button>
      {j.reason && (
        <small className="col-start-2 max-w-[75ch] self-start @min-[48rem]:row-start-2">
          {j.reason}
        </small>
      )}
      {opened && (
        <div className="col-start-2 self-start @min-[48rem]:col-[3/-1] @min-[48rem]:row-start-2">
          <Attempts job={j} />
        </div>
      )}
      {j.link && (
        <a
          className="tap col-start-2 min-h-6 gap-0.5 justify-self-start rounded-sm text-caption font-[520] underline-offset-3 hover:underline @min-[48rem]:col-start-4 @min-[48rem]:row-start-1 @min-[48rem]:justify-self-end"
          href={j.link}
          target="_blank"
          rel="noreferrer"
        >
          View post
          <ArrowUpRight className="size-3.5 text-muted" />
        </a>
      )}
    </li>
  )
}

function Item({
  entry: { post: id, at, jobs },
  post,
  busy,
  open,
  removal,
}: {
  entry: Entry
  post?: Post
  busy: boolean
  open: (post: string) => void
  removal: Removal
}) {
  // Only YouTube has titles. Instagram's jobs are named after their file.
  const title =
    jobs.find((j) => j.provider === 'youtube' && j.title)?.title ||
    post?.draft.title.trim() ||
    jobs.find((j) => j.title)?.title ||
    post?.name ||
    'Video'
  return (
    <article className={entryRow}>
      <Picture sources={picturesOf(jobs)} />
      <h3
        className="min-w-0 self-center text-sm leading-[1.4] font-[580] tracking-[-0.01em] @min-[42rem]:text-md @min-[42rem]:max-w-[70ch]"
        dir="auto"
      >
        <FileName>{title}</FileName>
      </h3>
      <ul className="col-span-2 grid content-start gap-3 @min-[42rem]:col-[2/-1] @min-[42rem]:row-start-2 @min-[42rem]:gap-2.5">
        {jobs.map((j) => (
          <Stop key={j.id} job={j} day={at} />
        ))}
      </ul>
      {jobs[0].gone ? (
        <small className="col-span-2 self-center @min-[42rem]:col-[3] @min-[42rem]:row-start-1">
          Draft deleted
        </small>
      ) : (
        <div className="col-span-2 flex items-center gap-1 self-start @min-[42rem]:col-[3] @min-[42rem]:row-start-1">
          <button
            className="secondary flex-1"
            disabled={busy}
            onClick={() => open(id)}
          >
            {jobs.some(stopped)
              ? 'Review and retry'
              : post?.done
                ? 'Open post'
                : 'Open draft'}
          </button>
          {/* It's no longer listed under Drafts. */}
          {post?.done && <DeleteDraft post={post} {...removal(post)} />}
        </div>
      )}
    </article>
  )
}

export function Days({
  jobs,
  posts,
  busy,
  open,
  removal,
}: {
  jobs: Job[]
  posts: Post[]
  busy: boolean
  open: (post: string) => void
  removal: Removal
}) {
  const days = new Map<string, Entry[]>()
  for (const e of entriesOf(jobs)) {
    const key = dayKey(new Date(e.at))
    days.set(key, [...(days.get(key) ?? []), e])
  }
  return (
    <div className="@container">
      <div className="grid gap-6">
        {[...days].map(([key, entries]) => {
          const { name, date } = dayName(entries[0].at)
          return (
            <div key={key} className={dayRow}>
              {/* Stays in view, under the title, while its posts pass. */}
              <h2 className="flex flex-wrap items-baseline gap-x-2 self-start @min-[58rem]:sticky @min-[58rem]:top-19 @min-[58rem]:grid @min-[58rem]:pt-4">
                {name} <small className="font-[420] text-muted">{date}</small>
              </h2>
              <div className="card list">
                {entries.map((e) => (
                  <Item
                    key={e.post}
                    entry={e}
                    post={posts.find((p) => p.id === e.post)}
                    busy={busy}
                    open={open}
                    removal={removal}
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
