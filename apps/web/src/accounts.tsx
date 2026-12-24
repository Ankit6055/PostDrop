import { PlatformIcon } from './brand'
import { useRef, useState } from 'react'
import { api } from './api'
import { platformName, platforms } from './draft'
import { isActive, type Job } from './delivery'
import { release } from './keep'
import { when } from './page'
export type Platform = 'instagram' | 'youtube'
export type Account = {
  id: string
  provider: Platform
  label: string
  external: string
  expires: number
  problem?: string
  // Whether its statistics may be read.
  insights?: boolean
}
type Pending = Omit<Account, 'expires'> & {
  // The connected account this consent was meant to renew.
  account: string | null
}
export type Accounts = {
  mode: string
  accounts: Account[]
  pending: Pending[]
}
// YouTube access renews itself.
export const expired = (a: Account) =>
  !!a.problem || (a.provider === 'instagram' && a.expires < Date.now())

// Instagram access is extended weeks ahead, so this means it isn't working.
export const ending = (a: Account) =>
  a.provider === 'instagram' &&
  !expired(a) &&
  a.expires < Date.now() + 7 * 86400000

export async function reconnect(a: Account) {
  const { url } = await api('/connect/' + a.provider, { account: a.id })
  // Unsaved work is kept for when the browser returns.
  release()
  if (url) return location.assign(url)
  // The demo has nowhere to go. Its new permission waits with the accounts.
  location.hash = 'connections'
  location.reload()
}

const problems: Record<string, string> = {
  denied: 'The connection was canceled. No account was added.',
  expired: 'The connection took too long. Connect again.',
  permissions: 'Connect again and allow all requested permissions.',
  personal:
    'That’s a personal Instagram account. Switch it to a Creator or Business account in Instagram, then connect again.',
  channel:
    'That Google account doesn’t have exactly one YouTube channel. Choose another one.',
  unavailable: 'The provider isn’t responding. Try again in a few minutes.',
}
// Why the last connection failed. Shown once, so it leaves the address.
function takeProblem() {
  const code = new URLSearchParams(location.search).get('connection')
  if (!code) return ''
  history.replaceState(null, '', location.pathname + location.hash)
  return Object.hasOwn(problems, code)
    ? problems[code]
    : 'The account couldn’t be connected. Try again.'
}
function question(a: Pending, accounts: Account[]) {
  const known = accounts.some(
    (x) => x.provider === a.provider && x.external === a.external,
  )
  const meant = accounts.find((x) => x.id === a.account)
  // A channel without a handle is saved with a space at the end.
  const label = a.label.trim()
  return (
    (meant && meant.external !== a.external
      ? `You signed in as ${label}, not ${meant.label.trim()}. `
      : '') +
    (known
      ? `${label} is already connected. Renew its access?`
      : `Add ${label} (${a.external})?`)
  )
}
export function Connections({
  data,
  jobs,
  refresh,
}: {
  data: Accounts
  jobs: Job[]
  refresh: () => Promise<unknown>
}) {
  const [busy, set] = useState(false),
    [error, say] = useState(takeProblem)
  const dialog = useRef<HTMLDialogElement>(null)
  const [leaving, leave] = useState<Account>()
  const affected = jobs.filter(
    (j) =>
      isActive(j) &&
      j.provider === leaving?.provider &&
      j.external === leaving.external,
  )
  const waiting = affected.filter((j) => j.status === 'scheduled').length
  async function act(path: string, body?: unknown, method = 'POST') {
    set(true)
    say('')
    try {
      const { url } = await api(path, body, method)
      if (url) {
        // Unsaved work is kept for when the browser returns.
        release()
        return location.assign(url)
      }
    } catch (e) {
      say((e as Error).message)
    }
    // Another tab may have changed these accounts, so refresh after errors too.
    await refresh().catch((e) => say(e.message))
    set(false)
  }
  return (
    <div id="connections">
      {data.mode === 'demo' && (
        <p className="note">
          Demo — no live publishing. These connect sample accounts, and nothing
          is posted.
        </p>
      )}
      {platforms.map((p) => {
        const mine = data.accounts.filter((a) => a.provider === p)
        return (
          <section key={p} className="card" aria-label={platformName[p]}>
            <div className="strip">
              <PlatformIcon name={p} />
              <b>{platformName[p]}</b>
              <small>
                {mine.length ? mine.length + ' connected' : 'Not connected'}
              </small>
              <button
                className="secondary"
                disabled={busy}
                aria-label={
                  mine.length
                    ? `Add ${platformName[p]} account`
                    : 'Connect ' + p
                }
                onClick={() => act('/connect/' + p, {})}
              >
                {mine.length ? 'Add account' : 'Connect'}
              </button>
            </div>
            <div className="list">
              {data.pending
                .filter((a) => a.provider === p)
                .map((a) => (
                  <div key={a.id} className="bar pending">
                    <span>{question(a, data.accounts)}</span>
                    <div>
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => act('/confirm', { id: a.id })}
                      >
                        Confirm connection
                      </button>
                      <button
                        className="quiet"
                        disabled={busy}
                        aria-label={'Don’t connect ' + a.label}
                        onClick={() =>
                          act('/confirm/' + a.id, undefined, 'DELETE')
                        }
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ))}
              {mine.map((a) => (
                <div key={a.id} className="bar">
                  <span>
                    <b>
                      <bdi>{a.label}</bdi>
                    </b>
                    <small>{a.external}</small>
                    {ending(a) && (
                      <small className="error">
                        Access ends {when(a.expires)}. Reconnect to keep
                        posting.
                      </small>
                    )}
                    {expired(a) && (
                      <small className="error">
                        Permission expired. Reconnect to keep posting.
                      </small>
                    )}
                    {!expired(a) && a.insights === false && (
                      <small>
                        Reconnect and allow statistics to see its analytics.
                      </small>
                    )}
                  </span>
                  <div>
                    <button
                      className={expired(a) || ending(a) ? 'primary' : 'quiet'}
                      disabled={busy}
                      aria-label={'Reconnect ' + a.label}
                      onClick={() => act('/connect/' + p, { account: a.id })}
                    >
                      Reconnect
                    </button>
                    <button
                      className="quiet"
                      disabled={busy}
                      aria-label={'Disconnect ' + a.label}
                      onClick={() => {
                        leave(a)
                        dialog.current?.showModal()
                      }}
                    >
                      Disconnect
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )
      })}
      <span role="alert">{error}</span>
      <dialog className="review" ref={dialog} aria-label="Disconnect account">
        {leaving && (
          <>
            <b>
              <PlatformIcon name={leaving.provider} />
              <bdi>{leaving.label}</bdi>
            </b>
            <h2>Disconnect this account?</h2>
            <p>
              PostDrop deletes its access right away. Anything already published
              stays on {platformName[leaving.provider]}.
            </p>
            {waiting > 0 && (
              <p className="error">
                {waiting === 1
                  ? '1 scheduled post won’t publish unless you reconnect this account before it starts.'
                  : waiting +
                    ' scheduled posts won’t publish unless you reconnect this account before they start.'}
              </p>
            )}
            {affected.length > waiting && (
              <p className="error">
                A post is being published to this account right now and may not
                finish.
              </p>
            )}
          </>
        )}
        <div className="bar">
          <button
            type="button"
            className="secondary"
            onClick={() => dialog.current?.close()}
          >
            Stay connected
          </button>
          <button
            type="button"
            className="primary danger"
            onClick={() => {
              dialog.current?.close()
              if (leaving) act('/accounts/' + leaving.id, undefined, 'DELETE')
            }}
          >
            Disconnect
          </button>
        </div>
      </dialog>
    </div>
  )
}
