import { PlatformIcon } from '../shared/brand'
import { useRef, useState } from 'react'
import { api } from '../shared/api'
import { platformName, platforms } from '../compose/draft'
import { isActive, type Job } from '../publishing/delivery'
import { release } from '../shared/keep'
import { PolicyLinks, when } from '../shared/page'
import { googleAccessUrl } from '../legal/policy'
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
  // Platforms that can't be connected yet.
  soon?: Platform[]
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

const row = 'bar min-h-15 gap-x-4 gap-y-2.5 px-4 py-2.5 '
const about = 'grid min-w-0 flex-[1_1_240px] wrap-anywhere'

const problems: Record<string, string> = {
  denied: 'The connection was canceled. No account was added.',
  expired: 'The connection took too long. Connect again.',
  permissions: 'Connect again and allow all requested permissions.',
  personal:
    'That’s a personal Instagram account. Switch it to a Creator or Business account in Instagram, then connect again.',
  channel:
    'That Google account doesn’t have exactly one YouTube channel. Choose another one.',
  setup:
    'Google isn’t accepting PostDrop’s requests right now. Your account is fine. Try again later.',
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
    [error, say] = useState(takeProblem),
    [access, tell] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const [leaving, leave] = useState<Account>()
  const affected = jobs.filter(
    (j) =>
      isActive(j) &&
      j.provider === leaving?.provider &&
      j.external === leaving.external,
  )
  const others = data.accounts.filter(
    (a) => a.provider === 'youtube' && a.id !== leaving?.id,
  ).length
  const waiting = affected.filter((j) => j.status === 'scheduled').length
  async function act(path: string, body?: unknown, method = 'POST') {
    set(true)
    say('')
    tell('')
    try {
      const { url, access } = await api(path, body, method)
      if (access && access !== 'ended') tell(access)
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
        <p className="mb-3.5">
          Demo — no live publishing. These connect sample accounts, and nothing
          is posted.
        </p>
      )}
      {platforms.map((p) => {
        const mine = data.accounts.filter((a) => a.provider === p)
        const soon = data.soon?.includes(p)
        return (
          <section key={p} className="card [.card+&]:mt-4" aria-label={platformName[p]}>
            <div className="strip flex-wrap">
              <PlatformIcon name={p} />
              <b className="flex-none">{platformName[p]}</b>
              <small>
                {mine.length
                  ? mine.length + ' connected'
                  : soon
                    ? 'Coming soon'
                    : 'Not connected'}
              </small>
              {!soon && (
                <button
                  className="secondary ml-auto"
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
              )}
            </div>
            <div className="list">
              {data.pending
                .filter((a) => a.provider === p)
                .map((a) => (
                  <div key={a.id} className={row + 'bg-tint'}>
                    <span className={about}>{question(a, data.accounts)}</span>
                    <div className="flex flex-wrap gap-1">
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
                <div key={a.id} className={row}>
                  <span className={about}>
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
                  <div className="flex flex-wrap gap-1">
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
      <p className="mt-4 mb-3.5">
        By connecting an account, you agree to PostDrop’s <PolicyLinks />.
        PostDrop asks to post for you. Reading statistics is optional.
      </p>
      <span className="mt-3 block empty:hidden" role="alert">
        {error}
      </span>
      {access && (
        <p className="mt-3 mb-3.5 block" role="alert">
          The channel is disconnected, but Google hasn’t confirmed yet that
          PostDrop’s access has ended.{' '}
          {access === 'retrying'
            ? 'PostDrop keeps trying. You can also end it yourself in your '
            : 'End it yourself in your '}
          <a
            className="link"
            href={googleAccessUrl}
            target="_blank"
            rel="noreferrer"
          >
            Google settings
          </a>
          .
        </p>
      )}
      <dialog className="review" ref={dialog} aria-label="Disconnect account">
        {leaving && (
          <>
            <b>
              <PlatformIcon name={leaving.provider} />
              <bdi>{leaving.label}</bdi>
            </b>
            <h2>Disconnect this account?</h2>
            <p>
              PostDrop deletes its access right away
              {leaving.provider === 'youtube' && ' and asks Google to end it'}.
              Anything already published stays on{' '}
              {platformName[leaving.provider]}.
            </p>
            {leaving.provider === 'youtube' ? (
              <p>
                Google ends access for the whole Google account.{' '}
                {others > 0
                  ? 'Any other channel here that you connected with the same Google account has to be reconnected, and its scheduled posts won’t publish until then. '
                  : ''}
                Signing in to PostDrop with it may ask for permission again.
              </p>
            ) : (
              <p>
                Instagram may still list PostDrop under Website permissions in
                its settings. You can remove it there.
              </p>
            )}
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
              if (leaving) void act('/accounts/' + leaving.id, undefined, 'DELETE')
            }}
          >
            Disconnect
          </button>
        </div>
      </dialog>
    </div>
  )
}
