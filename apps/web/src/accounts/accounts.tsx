import { PlatformIcon } from '../shared/brand'
import { Plus, CircleAlert } from '../shared/icons'
import { useEffect, useRef, useState } from 'react'
import { api } from '../shared/api'
import { platformName, platforms } from '../compose/draft'
import { isActive, type Job } from '../publishing/delivery'
import { release } from '../shared/keep'
import { Dialog } from '../shared/dialog'
import { Email } from '../shared/email'
import { PolicyLinks, toHeading } from '../shared/page'
import { googleAccessUrl } from '../legal/policy'
import { troubled } from '../studio/attention'
import { covers, has, type Scope } from '../studio/scope'
import { Elsewhere } from '../studio/switcher'
import { usePictures } from './picture'
import { AccountRow, Identity } from './row'
export type Platform = 'instagram' | 'youtube' | 'linkedin'
export type Account = {
  id: string
  provider: Platform
  label: string
  external: string
  // The Google account of a channel. Empty when it has none to show, and missing
  // when it was connected before PostDrop asked.
  email?: string | null
  expires: number
  problem?: string
  // Whether its statistics may be read.
  insights?: boolean
  // PostDrop can't read the statistics of this platform yet, whatever is allowed.
  posting?: boolean
  // What else it lets PostDrop do. Only YouTube has these.
  extras?: Extra[]
}
type Extra = 'manage' | 'revenue'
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
  // Whether PostDrop doesn't send anything right now.
  paused?: boolean
}
// YouTube access renews itself.
export const expired = (a: Account) =>
  !!a.problem || (a.provider !== 'youtube' && a.expires < Date.now())

// Instagram access normally has no end. Meta's settings can give it one. That of
// LinkedIn ends after two months, unless PostDrop may renew it.
export const ending = (a: Account) =>
  a.provider !== 'youtube' &&
  !expired(a) &&
  a.expires < Date.now() + 7 * 86400000

// Asks for the same access again, and for anything named here on top.
export async function reconnect(a: Account, extras: Extra[] = []) {
  const { url } = await api('/connect/' + a.provider, { account: a.id, extras })
  // Unsaved work is kept for when the browser returns.
  release()
  if (url) return location.assign(url)
  // The demo has nowhere to go. Its new permission waits with the accounts.
  location.hash = 'connections'
  location.reload()
}

// Said before the first account is connected, since the wrong kind can't be.
const intro: Record<Platform, { offer: string; needs: string }> = {
  instagram: {
    offer: 'Publish Reels now or on a schedule, and see their views and reach.',
    needs:
      'You need a Creator or Business account. Switching from a personal one is free, in Instagram’s settings.',
  },
  youtube: {
    offer:
      'Publish Shorts now or on a schedule, and see their views and watch time.',
    needs: 'Choose the Google account that has your channel.',
  },
  linkedin: {
    offer: 'Post videos to your profile now or on a schedule.',
    needs:
      'This is for your personal profile. Company Pages can’t be connected yet.',
  },
}

const problems: Record<string, string> = {
  denied: 'The connection was canceled. No account was added.',
  expired: 'The connection took too long. Connect again.',
  permissions: 'Connect again and allow all requested permissions.',
  personal:
    'That’s a personal Instagram account. Switch it to a Creator or Business account in Instagram, then connect again.',
  account:
    'No Instagram account was shared. Connect again and choose your Creator or Business account.',
  channel:
    'That Google account doesn’t have exactly one YouTube channel. Choose another one.',
  setup:
    'This platform isn’t accepting PostDrop’s requests right now. Your account is fine. Try again later.',
  unavailable: 'Instagram, Google or LinkedIn isn’t responding. Try again in a few minutes.',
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
const provider = { instagram: 'Instagram', youtube: 'Google', linkedin: 'LinkedIn' }

// What tells accounts with the same name apart.
const Which = ({ account: a }: { account: Account | Pending }) => (
  <small className="block wrap-anywhere">
    {a.email && (
      <>
        <Email address={a.email} /> ·{' '}
      </>
    )}
    {a.external}
  </small>
)
const Who = ({ account: a }: { account: Account | Pending }) => (
  <>
    <b>
      <PlatformIcon name={a.provider} className="on-first-line" />
      <bdi>{a.label}</bdi>
    </b>
    <Which account={a} />
  </>
)

// What a consent that came back would do.
function Consent({ pending: a, accounts }: { pending: Pending; accounts: Account[] }) {
  const known = isKnown(a, accounts)
  const meant = accounts.find((x) => x.id === a.account)
  return (
    <>
      <Who account={a} />
      <h2>{known ? 'Renew access?' : 'Connect this account?'}</h2>
      {meant && meant.external !== a.external && (
        <p className="error">
          You signed in as <bdi>{a.label.trim()}</bdi>, not{' '}
          <bdi>{meant.label.trim()}</bdi>.
        </p>
      )}
      <p>
        {known
          ? 'This account is already connected. Its drafts and scheduled posts stay as they are.'
          : `PostDrop will be able to publish the posts you confirm to this ${platformName[a.provider]} account.`}
      </p>
    </>
  )
}
const isKnown = (a: Pending, accounts: Account[]) =>
  accounts.some((x) => x.provider === a.provider && x.external === a.external)

function Renewal({ account: a, demo }: { account: Account; demo: boolean }) {
  return (
    <>
      <Who account={a} />
      <h2>Reconnect this account?</h2>
      <p>
        {demo
          ? 'This is a sample account, so no other site opens.'
          : `You’ll go to ${provider[a.provider]} to allow access again. Choose the same account there.`}{' '}
        Back here, you confirm before anything changes.
      </p>
      {!demo && a.insights === false && !a.posting && (
        <p>Allow statistics too if you want to see its analytics.</p>
      )}
      <p>Its drafts and scheduled posts stay as they are.</p>
    </>
  )
}
export function Connections({
  data,
  jobs,
  loaded,
  scope,
  showAll,
  refresh,
}: {
  // Every account, since what happens to one can affect those not shown.
  data: Accounts
  jobs: Job[]
  // Until then, no posts isn't the same as none.
  loaded: boolean
  scope: Scope
  showAll: () => void
  refresh: () => Promise<unknown>
}) {
  const [busy, set] = useState(false),
    [error, say] = useState(takeProblem),
    [access, tell] = useState('')
  const root = useRef<HTMLDivElement>(null)
  // Where the browser is about to go, which can take a few seconds.
  const [going, head] = useState('')
  const [leaving, leave] = useState<Account>()
  const [renewing, renew] = useState<Account>()
  // Consents whose dialog was closed without an answer. They wait in the list.
  // Why a connection just failed has to be read before an older one is asked.
  const [later, postpone] = useState(() =>
    error ? data.pending.map((a) => a.id) : [],
  )
  const asked =
    leaving || renewing
      ? undefined
      : data.pending.find((a) => !later.includes(a.id))
  const asking = !!(leaving || renewing || asked)
  const wasAsking = useRef(false)
  useEffect(() => {
    // The button that opened the dialog may be gone.
    if (
      wasAsking.current &&
      !asking &&
      document.activeElement === document.body
    )
      toHeading(root.current!)
    wasAsking.current = asking
  }, [asking])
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
  // Whether it's done. It isn't when the browser is on its way to a provider.
  async function act(path: string, body?: unknown, method = 'POST') {
    let done = false
    set(true)
    head(path)
    say('')
    tell('')
    try {
      const { url, access } = await api(path, body, method)
      if (access && access !== 'ended') tell(access)
      if (url) {
        // Unsaved work is kept for when the browser returns.
        release()
        location.assign(url)
        return false
      }
      done = true
    } catch (e) {
      say((e as Error).message)
    }
    // Another tab may have changed these accounts, so refresh after errors too.
    await refresh().catch((e) => say(e.message))
    set(false)
    head('')
    return done
  }
  const problem = (
    <span className="error mt-3 block empty:hidden" role="alert">
      {error}
    </span>
  )
  const pictureKey = data.accounts.map((a) => a.id).join()
  const pictures = usePictures(pictureKey)
  const notice = useRef<HTMLDivElement>(null)
  const told = asking ? '' : error || access
  useEffect(() => {
    // The button that failed can be far below it.
    if (told) notice.current?.scrollIntoView({ block: 'nearest' })
  }, [told])
  // Those with the same name need more to tell them apart.
  const named = [...data.accounts, ...data.pending]
  const twin = (a: Account | Pending) =>
    named.some(
      (x) =>
        x.provider === a.provider &&
        x.external !== a.external &&
        x.label.trim() === a.label.trim(),
    )
  // What can't be connected yet comes after what can.
  const order = platforms.toSorted(
    (a, b) => Number(!!data.soon?.includes(a)) - Number(!!data.soon?.includes(b)),
  )
  return (
    <div id="connections" ref={root}>
      {data.mode === 'demo' && (
        <p className="mb-3.5">
          Demo — no live publishing. These connect sample accounts, and nothing
          is posted.
        </p>
      )}
      {scope.length > 0 && (
        <Elsewhere className="mb-4" show={showAll}>
          Your other accounts are hidden.
        </Elsewhere>
      )}
      {told && (
        <div
          ref={notice}
          role="alert"
          className="mb-4 flex scroll-mt-20 items-start gap-2.5 rounded-control border border-line bg-surface px-3.5 py-2.5"
        >
          <CircleAlert className="mt-0.5" />
          <div className="grid min-w-0 gap-1.5">
            {error && <span>{error}</span>}
            {access && (
              <span>
                The channel is disconnected, but Google hasn’t confirmed yet
                that PostDrop’s access has ended.{' '}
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
              </span>
            )}
          </div>
        </div>
      )}
      {order.map((p) => {
        const waiting = data.pending.filter((a) => a.provider === p)
        // A consent that waits for an answer is always there to give it.
        if (!covers(scope, p) && !waiting.length) return null
        const every = data.accounts.filter((a) => a.provider === p)
        const mine = every.filter((a) => has(scope, a))
        const soon = data.soon?.includes(p)
        const postponed = waiting.filter((a) => later.includes(a.id))
        const broken = mine.filter(troubled).length
        const connect = !soon && (
          <button
            type="button"
            // The next step, while there's nothing else to do here.
            className={data.accounts.length ? 'secondary' : 'primary'}
            disabled={busy}
            aria-label={
              every.length ? `Add ${platformName[p]} account` : 'Connect ' + p
            }
            onClick={() => act('/connect/' + p, {})}
          >
            <Plus />
            {going === '/connect/' + p && !renewing
              ? 'Opening…'
              : every.length
                ? (
                    <span>
                      Add
                      {/* Leaves room for the note beside it on a phone. */}
                      <span className={broken ? 'max-md:hidden' : ''}>
                        {' '}
                        account
                      </span>
                    </span>
                  )
                : 'Connect'}
          </button>
        )
        return (
          <section
            key={p}
            className="card [.card+&]:mt-4"
            aria-label={platformName[p]}
          >
            {every.length > 0 ? (
              <div className="strip flex-wrap">
                <PlatformIcon name={p} />
                <h2 className="flex-none">{platformName[p]}</h2>
                {/* Phones only have room for the one that matters more. */}
                <small className={broken ? 'max-md:hidden' : ''}>
                  {every.length > mine.length
                    ? `${mine.length} of ${every.length} shown`
                    : mine.length + ' connected'}
                </small>
                {broken > 0 && (
                  <span className="status attention">
                    {broken} to reconnect
                  </span>
                )}
                <span className="ml-auto flex">{connect}</span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3.5 p-4 not-last:border-b not-last:border-line">
                <PlatformIcon name={p} className="size-9 self-start" />
                <div className="grid min-w-0 flex-[1_1_220px] gap-0.5">
                  <h2>{platformName[p]}</h2>
                  <p>{intro[p].offer}</p>
                  {!soon && <small>{intro[p].needs}</small>}
                </div>
                {connect || <span className="status">Coming soon</span>}
              </div>
            )}
            {postponed.length + mine.length > 0 && (
              <div className="list">
                {postponed.map((a) => (
                  <div
                    key={a.id}
                    className="bar gap-x-4 gap-y-2.5 bg-tint px-4 py-3"
                  >
                    <div className="min-w-0 flex-[1_1_240px]">
                      <Identity account={a} twin={twin(a)}>
                        <small>
                          {isKnown(a, data.accounts)
                            ? 'Access not renewed yet'
                            : 'Not connected yet'}
                        </small>
                      </Identity>
                    </div>
                    <button
                      type="button"
                      className="primary"
                      disabled={busy}
                      aria-label={'Finish connecting ' + a.label}
                      onClick={() => {
                        say('')
                        postpone(later.filter((id) => id !== a.id))
                      }}
                    >
                      Finish
                    </button>
                  </div>
                ))}
                {mine.map((a) => (
                  <AccountRow
                    key={a.id}
                    account={a}
                    twin={twin(a)}
                    picture={pictures[a.id]}
                    jobs={loaded ? jobs : undefined}
                    // The API gives the latest 500.
                    complete={jobs.length < 500}
                    demo={data.mode === 'demo'}
                    busy={busy}
                    renew={() => {
                      say('')
                      renew(a)
                    }}
                    leave={() => {
                      say('')
                      leave(a)
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        )
      })}
      <p className="mt-4 mb-3.5 max-w-[80ch]! text-caption mx-0!">
        PostDrop only publishes what you confirm, and never sees your password.
        It also asks to read your statistics, which is optional on YouTube. By
        connecting an account, you agree to PostDrop’s <PolicyLinks />.
      </p>
      {asked && (
        <Dialog
          key={asked.id}
          name="Confirm connection"
          close={() => postpone((ids) => [...ids, asked.id])}
        >
          {() => (
            <>
              <Consent pending={asked} accounts={data.accounts} />
              {problem}
              <div className="bar">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    act('/confirm/' + asked.id, undefined, 'DELETE')
                  }
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary"
                  data-last
                  disabled={busy}
                  onClick={() => act('/confirm', { id: asked.id })}
                >
                  {isKnown(asked, data.accounts)
                    ? 'Renew access'
                    : 'Connect account'}
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
      {renewing && (
        <Dialog name="Reconnect account" close={() => renew(undefined)}>
          {(close) => (
            <>
              <Renewal account={renewing} demo={data.mode === 'demo'} />
              {problem}
              <div className="bar">
                <button type="button" className="secondary" onClick={close}>
                  Go back
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={async () => {
                    const done = await act('/connect/' + renewing.provider, {
                      account: renewing.id,
                    })
                    if (done) renew(undefined)
                  }}
                >
                  {data.mode === 'demo'
                    ? 'Continue'
                    : (busy ? 'Opening ' : 'Continue to ') + provider[renewing.provider]}
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
      {leaving && (
        <Dialog name="Disconnect account" close={() => leave(undefined)}>
          {(close) => (
            <>
              <Who account={leaving} />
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
              ) : leaving.provider === 'linkedin' ? (
                <p>
                  LinkedIn may still list PostDrop under Permitted services in
                  your settings. You can remove it there.
                </p>
              ) : (
                <p>
                  Meta may still list PostDrop under Connected apps in your
                  business settings. You can remove it there.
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
              {problem}
              <div className="bar">
                <button type="button" className="secondary" onClick={close}>
                  Stay connected
                </button>
                <button
                  type="button"
                  className="primary danger"
                  disabled={busy}
                  onClick={async () => {
                    const done = await act(
                      '/accounts/' + leaving.id,
                      undefined,
                      'DELETE',
                    )
                    if (done) leave(undefined)
                  }}
                >
                  Disconnect
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </div>
  )
}
