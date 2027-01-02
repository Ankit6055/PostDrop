import { useState } from 'react'
import { api } from '../shared/api'
import { Dialog } from '../shared/dialog'
import { Compose, Trash2 } from '../shared/icons'

export type Memory = { id: string; text: string; updated: number }
const longest = 300

// Everything the assistant keeps in mind, to correct or take away.
export function MemoryDialog({
  memories,
  reload,
  close,
}: {
  memories: Memory[]
  reload: () => Promise<unknown>
  close: () => void
}) {
  const [text, type] = useState('')
  const [editing, edit] = useState<{ id: string; text: string }>()
  const [busy, lock] = useState(false)
  const [problem, say] = useState('')
  async function run(fn: () => Promise<unknown>) {
    lock(true)
    say('')
    try {
      await fn()
      await reload()
      return true
    } catch (e) {
      say((e as Error).message)
      return false
    } finally {
      lock(false)
    }
  }
  return (
    <Dialog name="Memory" close={close}>
      {(close) => (
        <>
          <h2>Memory</h2>
          <p>
            PostDrop uses these for every post you plan in Chat. What you say in a
            message comes first.
          </p>
          {memories.length > 0 ? (
            <ul className="review-list m-0 list-none p-0">
              {memories.map((m) => (
                <li key={m.id} className="flex items-start gap-1">
                  {editing?.id === m.id ? (
                    <form
                      className="grid min-w-0 flex-1 gap-2"
                      onSubmit={async (e) => {
                        e.preventDefault()
                        const next = editing.text.trim()
                        if (
                          next &&
                          (await run(() => api('/memories/' + m.id, { text: next }, 'PUT')))
                        )
                          edit(undefined)
                      }}
                    >
                      <textarea
                        aria-label="Memory"
                        className="field-sizing-content resize-none"
                        dir="auto"
                        autoFocus
                        maxLength={longest}
                        value={editing.text}
                        onChange={(e) => edit({ id: m.id, text: e.target.value })}
                      />
                      <div className="flex justify-end gap-1">
                        <button type="button" className="quiet" onClick={() => edit(undefined)}>
                          Cancel
                        </button>
                        <button
                          className="secondary"
                          disabled={busy || !editing.text.trim()}
                        >
                          Save
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <p className="my-1! min-w-0 flex-1 text-ink" dir="auto">
                        {m.text}
                      </p>
                      <button
                        type="button"
                        className="menu flex-none"
                        aria-label={'Edit “' + m.text + '”'}
                        disabled={busy}
                        onClick={() => edit({ id: m.id, text: m.text })}
                      >
                        <Compose />
                      </button>
                      <button
                        type="button"
                        className="menu flex-none"
                        aria-label={'Delete “' + m.text + '”'}
                        disabled={busy}
                        onClick={(e) => {
                          // This button is about to go.
                          e.currentTarget.closest('dialog')?.focus()
                          void run(() => api('/memories/' + m.id, undefined, 'DELETE'))
                        }}
                      >
                        <Trash2 />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-control bg-soft p-3">
              Nothing yet. Add a preference here, or tell the chat, as in “Always
              label my videos as made with AI”.
            </p>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const next = text.trim()
              if (next && (await run(() => api('/memories', { text: next })))) type('')
            }}
          >
            <label>
              Add a preference
              <input
                dir="auto"
                maxLength={longest}
                placeholder="YouTube: public, not made for kids"
                value={text}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <div className="mt-2 flex justify-end">
              <button className="secondary" disabled={busy || !text.trim()}>
                Add
              </button>
            </div>
          </form>
          <p role="alert">{problem}</p>
          <div className="bar">
            <button type="button" className="primary" onClick={close}>
              Done
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}
