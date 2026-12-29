import type { Platform } from '../accounts/accounts'
import { platformName } from '../compose/draft'
import { PlatformIcon } from '../shared/brand'
import { Dialog } from '../shared/dialog'
import { count, status, type Job } from './delivery'

// One account a post was just sent to.
export type Target = {
  provider: Platform
  external: string
  label: string
  // The version of its earlier attempt, whose outcome is old news.
  before?: number
  // Why it wasn't even sent.
  problem?: string
}
export type Watched = {
  post: string
  targets: Target[]
  // Whether the server has it, and carries on without this page.
  sent: boolean
  open: boolean
}
type Item = { target: Target; job?: Job }

export const follow = (w: Watched, jobs: Job[]): Item[] =>
  w.targets.map((target) => ({
    target,
    job: jobs.find(
      (j) =>
        j.post === w.post &&
        j.provider === target.provider &&
        j.external === target.external &&
        j.version > (target.before ?? 0),
    ),
  }))
export const settled = ({ target, job }: Item) =>
  !!target.problem ||
  (!!job && ['published', 'failed', 'attention', 'canceled'].includes(job.status))
const published = ({ job }: Item) => job?.status === 'published'
// Whether the next seconds may bring news. Platforms take longer to process.
export const lively = (items: Item[]) =>
  items.some((x) => !settled(x) && x.job?.status !== 'processing')

// How it ended, for someone who didn't wait for it.
export function ending(items: Item[]) {
  const bad = items.filter((x) => !published(x))
  return {
    error: bad.length > 0,
    text: bad.length
      ? bad
          .map(
            ({ target, job }) =>
              `${target.label.trim()}: ${target.problem || job?.reason || (job ? status(job) + '.' : '')}`,
          )
          .join(' ')
      : [
          `Published to ${count(items.length)}.`,
          ...items.map((x) => x.job?.reason),
        ]
          .filter(Boolean)
          .join(' '),
  }
}

function about({ target, job }: Item) {
  const name = platformName[target.provider]
  if (target.problem) return target.problem
  if (job && settled({ target, job })) return job.reason
  if (job?.status === 'processing')
    return target.provider === 'youtube'
      ? 'YouTube has your video and is processing it. This often takes a few minutes.'
      : 'Instagram is preparing your Reel. This often takes a few minutes.'
  if (job?.status !== 'uploading') return 'Getting your post ready.'
  // It's also set for the moment that the first request takes.
  if (job.again && job.again > Date.now() && job.updated < Date.now() - 10000)
    return `${name} isn’t taking uploads right now. PostDrop tries again at ${new Date(job.again).toLocaleTimeString(undefined, { timeStyle: 'short' })}.`
  return `Sending your video to ${name}.`
}

// Shows how a post gets to its accounts. Only shows it: closing this, or the
// whole page, stops nothing once the post is sent.
export function Progress({
  items,
  sent,
  demo,
  close,
}: {
  items: Item[]
  sent: boolean
  demo: boolean
  close: () => void
}) {
  const over = items.every(settled)
  const title = !over
    ? 'Publishing your post'
    : items.every(published)
      ? 'Your post is published'
      : 'Your post needs attention'
  return (
    <Dialog name="Publishing progress" close={close}>
      {(close) => (
        <>
          <h2 aria-live="polite">{title}</h2>
          {demo && <small>Demo · No live publishing</small>}
          <div className="review-list">
            {items.map((item) => {
              const { target, job } = item
              const part = job?.status === 'uploading' ? job.uploaded : null
              const text = about(item)
              return (
                <div key={target.provider + target.external} className="grid gap-2">
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                    <b className="min-w-0 flex-[1_1_9em]">
                      <PlatformIcon name={target.provider} />
                      <bdi className="min-w-0">{target.label}</bdi>
                    </b>
                    <strong
                      className={
                        'status tabular-nums ' +
                        (target.problem ? 'failed' : (job?.status ?? 'uploading'))
                      }
                    >
                      {target.problem
                        ? 'Not sent'
                        : job && job.status !== 'scheduled'
                          ? status(job)
                          : 'Starting'}
                    </strong>
                  </div>
                  {!settled(item) && (
                    <div
                      className="h-1 overflow-hidden rounded-full bg-line"
                      role="progressbar"
                      aria-label={'Progress for ' + target.label}
                      aria-valuenow={part ?? undefined}
                    >
                      {part === null ? (
                        // How long this takes isn't known.
                        <i className="block h-full animate-shimmer bg-linear-to-r from-transparent via-action to-transparent" />
                      ) : (
                        <i
                          className="block h-full rounded-full bg-action transition-[width] duration-1000"
                          style={{ width: part + '%' }}
                        />
                      )}
                    </div>
                  )}
                  {text && <small>{text}</small>}
                  {job?.link && settled(item) && (
                    <a
                      className="link justify-self-start text-caption"
                      href={job.link}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View post
                    </a>
                  )}
                </div>
              )
            })}
          </div>
          {!over ? (
            <p>
              {sent
                ? 'You can close this, or even the whole page. PostDrop keeps going.'
                : 'Keep this page open for a moment while your post is sent.'}
            </p>
          ) : (
            !items.every(published) && (
              <p>See the post’s Publishing section for what you can do next.</p>
            )
          )}
          <div className="bar">
            <button
              type="button"
              data-last
              className={over ? 'primary' : 'secondary'}
              onClick={close}
            >
              {over ? 'Done' : 'Continue in background'}
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}
