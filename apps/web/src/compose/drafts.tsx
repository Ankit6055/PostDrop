import { useRef } from 'react'
import { Trash2 } from '../shared/icons'
import { PlatformIcon } from '../shared/brand'
import { platformName, platforms, type Post } from './draft'
import { PostPicture } from '../shared/post-picture'
import { draftArt } from '../shared/skeleton'
import { coverOf } from './cover'
import { brief } from '../shared/brief'
import { openDialog } from '../shared/dialog'
import { isActive, type Job } from '../publishing/delivery'
import { calendar, when } from '../shared/page'
import { sameDay } from '../shared/dates'
import { covers, has, type Scope } from '../studio/scope'

// What is still going on, or went wrong.
function progress(jobs: Job[]) {
  const has = (...list: string[]) => jobs.some((j) => list.includes(j.status))
  if (has('attention', 'failed')) return ['attention', 'Needs attention']
  if (has('uploading', 'processing')) return ['uploading', 'Publishing']
  return has('scheduled') ? ['scheduled', 'Scheduled'] : undefined
}
// Tells where it has gone out already, so that nothing is posted twice.
const reach = ({ published, partly }: Post) =>
  published.length
    ? 'Published on ' +
      new Intl.ListFormat('en').format(published.map((p) => platformName[p]))
    : partly
      ? 'Partly published'
      : ''

const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })
const dateFormat = new Intl.DateTimeFormat(undefined, {
  calendar,
  dateStyle: 'medium',
})

type Deletion = {
  post: Post
  // How many accounts it goes to that the studio doesn't show now.
  others: number
  // Its posts, of any account.
  jobs: Job[]
  shows: (j: Job) => boolean
  busy: boolean
  remove: () => void
}

export function DraftRow({
  post,
  scope,
  others,
  jobs,
  shows,
  busy,
  open,
  remove,
}: Deletion & { scope: Scope; open: () => void }) {
  const title = post.draft.title.trim() || post.name
  const state = progress(jobs.filter(shows))
  const sent = reach(post)
  const d = post.draft
  const destinations = platforms.filter((p) => d[p])
  const versions = destinations.filter((p) => covers(scope, p)).flatMap((p) => {
    const channels = (d.channels ?? []).filter((c) => c.provider === p)
    const visible = channels.filter((c) => has(scope, c))
    const texts = channels.length ? visible.map((c) => c.custom ?? d) : [d]
    return texts.map((t) => ({
      cover: coverOf(p, t)?.id,
      excerpt: (p === 'instagram' ? t.caption : t.description)?.trim(),
      video: (p === 'instagram' && d.alternate) || d.original,
    }))
  })
  const picture = versions.find((v) => v.cover) ?? versions[0]
  const excerpt = picture?.excerpt || versions.find((v) => v.excerpt)?.excerpt
  const updated = new Date(post.updated)
  const edited = sameDay(post.updated, new Date())
    ? timeFormat.format(updated)
    : dateFormat.format(updated)
  return (
    <div className="draft card @container relative transition-shadow hover:shadow-lift">
      <button
        className="row flex size-full items-start justify-start gap-3.5 p-3 text-left font-[420] hover:bg-soft focus-visible:-outline-offset-3 @max-[20rem]:gap-2.5"
        disabled={busy}
        onClick={open}
      >
        <PostPicture className={draftArt} cover={picture?.cover} video={picture?.video ?? d.original} />
        <span className="flex min-w-0 flex-1 flex-col items-start gap-2 self-stretch py-1">
          <span className="line-clamp-2 text-md leading-snug font-[600] tracking-[-0.01em]" dir="auto" title={title}>
            {brief(title)}
          </span>
          {excerpt && excerpt !== title && (
            <span className="line-clamp-2 text-sm text-muted" dir="auto">{excerpt.slice(0, 240)}</span>
          )}
          <span className="flex flex-wrap items-center gap-2">
            {destinations.map((p) => {
              const n = (d.channels ?? []).filter((c) => c.provider === p).length
              return (
                <span key={p} className="flex items-center gap-0.75">
                  <PlatformIcon name={p} />
                  <span className="sr-only">{platformName[p]}</span>
                  {n > 1 && <small>{n}</small>}
                </span>
              )
            })}
            {state && <strong className={'status ' + state[0]}>{state[1]}</strong>}
          </span>
          {sent && <small>{sent}</small>}
          <small className="mt-auto pr-9 pt-1">
            Edited <time dateTime={updated.toISOString()} title={when(post.updated)}>{edited}</time>
          </small>
        </span>
      </button>
      <div className="absolute right-1.5 bottom-1.5">
        <DeleteDraft {...{ post, others, jobs, shows, busy, remove }} />
      </div>
    </div>
  )
}

// The button that deletes a draft, and the question it asks first.
export function DeleteDraft({
  post,
  others,
  jobs,
  shows,
  busy,
  remove,
}: Deletion) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = post.draft.title.trim() || post.name
  const active = jobs.filter(isActive)
  const inUse = active.length > 0
  return (
    <>
      <button
        className="menu hover:enabled:text-danger max-md:size-10"
        aria-label={'Delete ' + title}
        disabled={busy}
        onClick={() => openDialog(dialog.current)}
      >
        <Trash2 />
      </button>
      <dialog className="review" tabIndex={-1} ref={dialog} aria-label="Delete draft">
        <b dir="auto">{title}</b>
        <h2>{inUse ? 'This draft is in use' : 'Delete this draft?'}</h2>
        <p>
          {inUse
            ? 'Cancel its scheduled posts, or wait for publishing to finish. Then you can delete it.'
            : 'This permanently deletes the draft, its video and its covers from PostDrop. Anything already published stays on Instagram and YouTube.'}
        </p>
        {inUse
          ? !active.every(shows) && (
              <p>
                Some of those posts are for accounts you’re not viewing. Choose
                All accounts to see them.
              </p>
            )
          : others > 0 && (
              <p>
                It’s also meant for{' '}
                {others === 1 ? 'an account' : others + ' accounts'} you’re not
                viewing.
              </p>
            )}
        <div className="bar">
          <button
            type="button"
            className="secondary"
            onClick={() => dialog.current?.close()}
          >
            {inUse ? 'Close' : 'Keep draft'}
          </button>
          {!inUse && (
            <button
              type="button"
              className="primary danger"
              onClick={() => {
                dialog.current?.close()
                remove()
              }}
            >
              Delete draft
            </button>
          )}
        </div>
      </dialog>
    </>
  )
}
