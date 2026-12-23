import { useRef, useState } from 'react'
import { api } from './api'

export type User = {
  id: string
  name: string
  email: string
  createdAt: Date | string
}
// Resolves to an error message, or nothing once signed out.
export type SignOut = () => Promise<string | undefined>

// Reload so that no state from this session survives, here or in other tabs.
function leave(path: string) {
  localStorage.setItem('postdrop-session', crypto.randomUUID())
  location.replace(path)
}
export function AccountPage({
  user,
  signOut,
}: {
  user: User
  signOut: SignOut
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, lock] = useState(false),
    [error, say] = useState(''),
    [typed, type] = useState(''),
    [problem, setProblem] = useState('')
  async function out() {
    lock(true)
    say('')
    const failure = await signOut()
    if (!failure) return leave('/sign-in')
    say(failure)
    lock(false)
  }
  async function remove() {
    lock(true)
    setProblem('')
    try {
      await api('/users/' + user.id, undefined, 'DELETE')
      leave('/')
    } catch (e) {
      setProblem((e as Error).message)
      lock(false)
    }
  }
  return (
    <div className="card account">
      <dl>
        <div>
          <dt>Name</dt>
          <dd>{user.name}</dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>{user.email}</dd>
        </div>
        <div>
          <dt>Member since</dt>
          <dd>
            {new Date(user.createdAt).toLocaleDateString(undefined, {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </dd>
        </div>
      </dl>
      {error && <p role="alert">{error}</p>}
      <div className="bar foot">
        <button className="secondary" disabled={busy} onClick={out}>
          Sign out
        </button>
        <button
          className="quiet remove"
          disabled={busy}
          onClick={() => {
            type('')
            setProblem('')
            dialog.current?.showModal()
          }}
        >
          Delete account
        </button>
      </div>
      <dialog className="review" ref={dialog} aria-label="Delete account">
        <h2>Delete your account?</h2>
        <p>
          This permanently deletes your PostDrop account, drafts, videos,
          connected accounts and publishing history. Scheduled posts will not go
          out.
        </p>
        <p>Anything already published stays on Instagram and YouTube.</p>
        <label>
          <span>
            Type <strong>delete</strong> to confirm
          </span>
          <input
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={typed}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        {problem && <p role="alert">{problem}</p>}
        <div className="bar">
          <button
            className="secondary"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Keep account
          </button>
          <button
            className="primary danger"
            disabled={busy || typed.trim().toLowerCase() !== 'delete'}
            onClick={remove}
          >
            {busy ? 'Deleting…' : 'Delete account'}
          </button>
        </div>
      </dialog>
    </div>
  )
}
