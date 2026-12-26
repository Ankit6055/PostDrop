import { PlatformIcon } from '../shared/brand'
import { FileVideo, Plus } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Account } from '../accounts/accounts'
import { api } from '../shared/api'
import { Stuck } from '../studio/dashboard'
import { count, local, status, zone } from '../publishing/delivery'
import type { Post } from '../compose/draft'
import { when } from '../shared/page'
import type { Slot } from '../shared/dates'
import { isAhead } from './time'

// Opens itself, and is gone once closed. Closing it, even as another one takes
// its place, gives the focus back to what opened it.
export function Dialog({
  name,
  close,
  children,
}: {
  name: string
  close: () => void
  children: (close: () => void) => ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.querySelector<HTMLElement>('[data-last]')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog ref={dialog} className="review" aria-label={name} onClose={close}>
      {children(() => dialog.current?.close())}
    </dialog>
  )
}

export function Details({
  slot,
  accounts,
  busy,
  close,
  open,
  move,
  cancel,
}: {
  slot: Slot
  accounts?: Account[]
  busy: boolean
  close: () => void
  open: () => void
  move: () => void
  cancel: () => void
}) {
  const { jobs } = slot
  const waiting = jobs.some((j) => j.status === 'scheduled')
  const failed = jobs.some((j) => ['failed', 'attention'].includes(j.status))
  return (
    <>
      <h2 dir="auto">{slot.name}</h2>
      <p>{when(slot.due)}</p>
      <div className="review-list">
        {jobs.map((j) => (
          <div
            key={j.id}
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 max-md:grid-cols-[auto_minmax(0,1fr)]"
          >
            <PlatformIcon name={j.provider} />
            <div className="grid justify-items-start gap-0.75">
              <bdi>{j.label.trim() || 'Disconnected account'}</bdi>
              {j.reason && <small>{j.reason}</small>}
              <Stuck job={j} accounts={accounts} />
              {j.outdated && j.status === 'scheduled' && (
                <small>
                  The draft changed since. This post keeps the text, cover and
                  video you confirmed.
                </small>
              )}
              {j.link && (
                <a
                  className="link"
                  href={j.link}
                  target="_blank"
                  rel="noreferrer"
                >
                  View post
                </a>
              )}
            </div>
            {/* Below on a phone, so that names keep the width. */}
            <strong
              className={
                'status max-md:col-start-2 max-md:justify-self-start ' + j.status
              }
            >
              {status(j)}
            </strong>
          </div>
        ))}
      </div>
      {jobs[0].gone ? <p>The draft was deleted.</p> : null}
      {waiting && (
        <div className="mt-3 flex flex-wrap gap-1">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={move}
          >
            Change time
          </button>
          <button
            type="button"
            className="quiet"
            disabled={busy}
            onClick={cancel}
          >
            Cancel schedule
          </button>
        </div>
      )}
      <div className="bar">
        <button type="button" className="secondary" onClick={close}>
          Close
        </button>
        {!jobs[0].gone && (
          <button
            type="button"
            className={failed ? 'primary' : 'secondary'}
            disabled={busy}
            // Closed first, so what the studio says next isn't behind it.
            onClick={() => {
              close()
              open()
            }}
          >
            {failed ? 'Review and retry' : waiting ? 'Edit post' : 'Open draft'}
          </button>
        )}
      </div>
    </>
  )
}

function TimeField({
  label,
  value,
  set,
}: {
  label: string
  value: string
  set: (value: string) => void
}) {
  return (
    <label>
      {label} · {zone}
      <input
        type="datetime-local"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {!isAhead(value) && <small>Choose a future time.</small>}
    </label>
  )
}

// Its padding is room for the focus ring.
export const dayList =
  'day-list mt-3 grid max-h-[45svh] grid-cols-1 gap-1.5 overflow-y-auto p-0.75'

// What to put in a free slot.
export function Fill({
  at,
  posts,
  working,
  busy,
  close,
  create,
  open,
}: {
  at: number
  posts: Post[]
  working?: string
  busy: boolean
  close: () => void
  create: (slot: number) => void
  open: (post: string, slot: number) => void
}) {
  const [value, set] = useState(() => local(at))
  const due = new Date(value).getTime()
  const blocked = busy || !isAhead(value)
  return (
    <>
      <h2>Plan a post</h2>
      <TimeField label="Goes out" value={value} set={set} />
      {posts.length > 0 && (
        <>
          <h3>Use a draft</h3>
          <div className={dayList}>
            {posts.map((p) => (
              <button
                key={p.id}
                type="button"
                className="secondary min-w-0 justify-start gap-2"
                title={p.draft.title.trim() || p.name}
                disabled={blocked}
                onClick={() => {
                  close()
                  open(p.id, due)
                }}
              >
                <FileVideo className="text-muted" />
                <span className="truncate" dir="auto">{p.draft.title.trim() || p.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="bar">
        <button type="button" className="secondary" onClick={close}>
          Go back
        </button>
        <button
          type="button"
          className="primary"
          disabled={blocked}
          onClick={() => {
            close()
            create(due)
          }}
        >
          {working ? (
            <span dir="auto">Continue {working}</span>
          ) : (
            <>
              <Plus />
              New post
            </>
          )}
        </button>
      </div>
    </>
  )
}

// Moves a post to another time, or cancels it when there's none.
export function Change({
  slot,
  to,
  busy,
  close,
  act,
}: {
  slot: Slot
  to?: number
  busy: boolean
  close: () => void
  act: (fn: () => Promise<string>) => void
}) {
  const [value, set] = useState(() => (to ? local(to) : ''))
  const due = new Date(value).getTime()
  const waiting = slot.jobs.filter((j) => j.status === 'scheduled')
  function confirm() {
    close()
    act(async () => {
      const problems: string[] = []
      // One account's failure must not hold back the others.
      for (const j of waiting)
        await api(
          '/jobs/' + j.id,
          to
            ? { action: 'move', version: j.version, due }
            : { action: 'cancel', version: j.version },
          'PATCH',
        ).catch((e) => problems.push(j.label.trim() + ': ' + e.message))
      const done = waiting.length - problems.length
      if (!done) throw Error(problems.join(' '))
      const what = to ? `Moved to ${when(due)}` : 'Schedule canceled'
      return problems.length
        ? `${what} for ${done} of ${count(waiting.length)}. ${problems.join(' ')}`
        : what + '.'
    })
  }
  return (
    <>
      <h2>{to ? 'Change time?' : 'Cancel this schedule?'}</h2>
      <p>
        <b dir="auto">{slot.name}</b>
      </p>
      <p>
        {to ? 'Was ' : 'Planned for '}
        {when(slot.due)}, on {count(waiting.length)}.{' '}
        {to
          ? 'The text, cover and video stay as you confirmed them.'
          : 'The draft stays, so you can schedule it again.'}
      </p>
      {to && (
        <TimeField label="Publishing starts" value={value} set={set} />
      )}
      <div className="bar">
        <button type="button" className="secondary" onClick={close}>
          Go back
        </button>
        <button
          type="button"
          className="primary"
          disabled={
            busy ||
            !waiting.length ||
            (!!to && (!isAhead(value) || due === slot.due))
          }
          onClick={confirm}
        >
          Confirm
        </button>
      </div>
    </>
  )
}
