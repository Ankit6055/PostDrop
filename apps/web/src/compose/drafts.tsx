import { useRef } from 'react'
import { FileVideo, Trash2 } from 'lucide-react'
import { PlatformIcon } from '../shared/brand'
import { platforms, type Post } from './draft'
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
    <div className="draft">
      <button className="row" disabled={busy} onClick={open}>
        <FileVideo />
        <span dir="auto">{title}</span>
        <span className="targets">
          {platforms
            .filter((p) => post.draft[p])
            .map((p) => {
              const n = (post.draft.channels ?? []).filter(
                (c) => c.provider === p,
              ).length
              return (
                <span key={p}>
                  <PlatformIcon name={p} />
                  {n > 1 && <small>{n}</small>}
                </span>
              )
            })}
        </span>
        <small>Edited {when(post.updated)}</small>
      </button>
      <button
        className="menu"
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
