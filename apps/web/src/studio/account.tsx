import { useRef, useState } from 'react'
import { api, endSession } from '../shared/api'
import { PolicyLinks } from '../shared/page'

export type User = {
  id: string
  name: string
  email: string
  image?: string | null
  createdAt: Date | string
}
// Resolves to an error message, or nothing once signed out.
export type SignOut = () => Promise<string | undefined>

export function AccountPage({
  user,
  leaving,
  signOut,
}: {
  user: User
  leaving: boolean
  signOut: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, lock] = useState(false),
    [typed, type] = useState(''),
    [problem, setProblem] = useState('')
  async function remove() {
    lock(true)
    setProblem('')
    const failure = await endSession(() =>
      api('/users/' + user.id, undefined, 'DELETE').then(
        () => undefined,
        (e) => e.message,
      ),
    )
    if (!failure) return
    setProblem(failure)
    lock(false)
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
      <div className="bar foot">
        <button className="secondary" disabled={leaving} onClick={signOut}>
          {leaving ? 'Signing out…' : 'Sign out'}
        </button>
        <button
          className="quiet remove"
          disabled={leaving}
          onClick={() => {
            type('')
            setProblem('')
            dialog.current?.showModal()
          }}
        >
          Delete account
        </button>
      </div>
      <small>
        Read PostDrop’s <PolicyLinks />.
      </small>
      <dialog className="review" ref={dialog} aria-label="Delete account">
        <h2>Delete your account?</h2>
        <p>
          This permanently deletes your PostDrop account, drafts, videos,
          connected accounts and publishing history. Scheduled posts will not go
          out.
        </p>
        <p>
          PostDrop also asks Google to end its access to your YouTube channels.
          If Google can’t be reached, an encrypted token is kept for up to 6
          days, only to try again.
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
