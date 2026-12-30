import { useRef } from 'react'
import { FileVideo, Trash2 } from 'lucide-react'
import { PlatformIcon } from '../shared/brand'
import { platformName, platforms, type Post } from './draft'
import { brief } from '../shared/brief'
import { openDialog } from '../shared/dialog'
import { isActive, type Job } from '../publishing/delivery'
import { when } from '../shared/page'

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
  others,
  jobs,
  shows,
  busy,
  open,
  remove,
}: Deletion & { open: () => void }) {
  const title = post.draft.title.trim() || post.name
  const state = progress(jobs.filter(shows))
  const sent = reach(post)
  return (
    <div className="draft @container flex items-center pr-2.5 hover:bg-soft">
      <button className="row min-h-12 min-w-0 flex-1 justify-start gap-2.5 py-2 pr-1.5 pl-4 text-left font-[520] @max-[36em]:flex-wrap max-md:flex-wrap max-md:gap-x-2 max-md:gap-y-0.5 max-md:py-3" disabled={busy} onClick={open}>
        <FileVideo className="text-muted max-md:hidden" />
        <span className="grid">
          <span dir="auto" title={title}>{brief(title)}</span>
          {sent && <small className="font-[420]">{sent}</small>}
        </span>
        <span className="flex flex-none gap-2">
          {platforms
            .filter((p) => post.draft[p])
            .map((p) => {
              const n = (post.draft.channels ?? []).filter(
                (c) => c.provider === p,
              ).length
              return (
                <span key={p} className="flex items-center gap-0.75">
                  <PlatformIcon name={p} className="size-4" />
                  {n > 1 && <small>{n}</small>}
                </span>
              )
            })}
        </span>
        {state && <strong className={'status ' + state[0]}>{state[1]}</strong>}
        <small className="ml-auto flex-none font-[420] @max-[36em]:m-0 @max-[36em]:w-full @max-[36em]:flex-auto max-md:m-0 max-md:w-full max-md:flex-auto">Edited {when(post.updated)}</small>
      </button>
      <DeleteDraft {...{ post, others, jobs, shows, busy, remove }} />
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
