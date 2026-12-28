import { useRef } from 'react'
import { FileVideo, Trash2 } from 'lucide-react'
import { PlatformIcon } from '../shared/brand'
import { platforms, type Post } from './draft'
import { brief } from '../shared/brief'
import { when } from '../shared/page'

export function DraftRow({
  post,
  active,
  busy,
  open,
  remove,
}: {
  post: Post
  active: boolean
  busy: boolean
  open: () => void
  remove: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = post.draft.title.trim() || post.name
  return (
    <div className="draft flex items-center pr-2.5 hover:bg-soft">
      <button className="row min-h-12 min-w-0 flex-1 justify-start gap-2.5 py-2 pr-1.5 pl-4 text-left font-[520] max-md:flex-wrap max-md:gap-x-2 max-md:gap-y-0.5 max-md:py-3" disabled={busy} onClick={open}>
        <FileVideo className="text-muted max-md:hidden" />
        <span dir="auto" title={title}>{brief(title)}</span>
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
        <small className="ml-auto flex-none font-[420] max-md:m-0 max-md:w-full max-md:flex-auto">Edited {when(post.updated)}</small>
      </button>
      <button
        className="menu hover:enabled:text-danger max-md:size-10"
        aria-label={'Delete ' + title}
        disabled={busy}
        onClick={() => dialog.current?.showModal()}
      >
        <Trash2 />
      </button>
      <dialog className="review" ref={dialog} aria-label="Delete draft">
        <b dir="auto">{title}</b>
        <h2>{active ? 'This draft is in use' : 'Delete this draft?'}</h2>
        <p>
          {active
            ? 'Cancel its scheduled posts, or wait for publishing to finish. Then you can delete it.'
            : 'This permanently deletes the draft, its video and its covers from PostDrop. Anything already published stays on Instagram and YouTube.'}
        </p>
        <div className="bar">
          <button
            type="button"
            className="secondary"
            onClick={() => dialog.current?.close()}
          >
            {active ? 'Close' : 'Keep draft'}
          </button>
          {!active && (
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
    </div>
  )
}
