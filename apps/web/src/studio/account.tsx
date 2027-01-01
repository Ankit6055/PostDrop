import { LogOut, Trash2 } from '../shared/icons'
import { useRef, useState } from 'react'
import { api, endSession } from '../shared/api'
import { openDialog } from '../shared/dialog'
import { Email } from '../shared/email'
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

const row =
  'grid grid-cols-[160px_minmax(0,1fr)] gap-x-4 gap-y-0.5 border-b border-line px-4 py-3.25 max-md:grid-cols-1'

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
    <div className="card">
      <dl>
        <div className={row}>
          <dt className="text-muted">Name</dt>
          <dd className="font-[520]">{user.name}</dd>
        </div>
        <div className={row}>
          <dt className="text-muted">Email</dt>
          <dd className="font-[520]">
            <Email address={user.email} />
          </dd>
        </div>
        <div className={row}>
          <dt className="text-muted">Member since</dt>
          <dd className="font-[520]">
            {new Date(user.createdAt).toLocaleDateString(undefined, {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </dd>
        </div>
      </dl>
      <div className="bar px-4 py-3">
        <button className="secondary" disabled={leaving} onClick={signOut}>
          <LogOut />
          {leaving ? 'Signing out…' : 'Sign out'}
        </button>
        <button
          className="quiet text-danger hover:enabled:text-danger"
          disabled={leaving}
          onClick={() => {
            type('')
            setProblem('')
            openDialog(dialog.current)
          }}
        >
          <Trash2 />
          Delete account
        </button>
      </div>
      <small className="block px-4 pb-3.5 [&_a]:inline">
        Read PostDrop’s <PolicyLinks />.
      </small>
      <dialog className="review" tabIndex={-1} ref={dialog} aria-label="Delete account">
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
        <p>Anything already published stays on Instagram, YouTube and LinkedIn.</p>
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
