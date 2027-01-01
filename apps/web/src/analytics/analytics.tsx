import { ChartColumn, ChevronDown, ChevronRight } from '../shared/icons'
import { useState, type ReactNode } from 'react'
import type { Overview } from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { Mark, usePictures } from '../accounts/picture'
import { PlatformIcon } from '../shared/brand'
import { Spark } from './chart'
import { Bone } from '../shared/skeleton'
import { platformName, platforms } from '../compose/draft'
import { AccountChoice } from '../shared/choice'
import { Empty, Head, page, Segments, useSaved } from '../shared/page'
import { Channel } from './channel'
import { ago, metrics, labelOf, amount, type Extra } from './metrics'
import { Problem, Change, isOld, renews } from './parts'
import { NumbersLoading } from './skeleton'
import { useStats } from './stats'
import { accountRow, below, fading, term, value } from './table'

const periods = {
  '1': '24 hours',
  '7': '7 days',
  '30': '30 days',
  '90': '90 days',
}

export function Analytics({
  accounts: known,
  scoped,
  pending,
  plan,
}: {
  accounts?: Account[]
  // Whether these are only the ones that were chosen in the sidebar.
  scoped: boolean
  // Takes the place of the accounts until they're known.
  pending: ReactNode
  // Starts a post for a time.
  plan: (time: number) => void
}) {
  const [period, setPeriod] = useSaved(
    'postdrop-period',
    Object.keys(periods),
    '30',
  )
  const [chosen, choose] = useState('')
  // The account that was opened from its row. The focus follows it in and out.
  const [visited, visit] = useState('')
  const accounts = known ?? []
  const pictures = usePictures(accounts.map((a) => a.id).join())
  const account =
    accounts.length === 1
      ? accounts[0]
      : accounts.find((a) => a.id === chosen)
  // YouTube takes days to count one, so only Instagram has the last 24 hours.
  const { '1': _, ...longer } = periods
  const offered = (account ? [account] : accounts).some(
    (a) => a.provider === 'instagram',
  )
    ? periods
    : longer
  const days = period in offered ? period : '7'
  return (
    <section className={page}>
      <Head title="Analytics">
        {accounts.length > 1 && (
          <AccountChoice
            className="w-auto max-w-[min(50%,260px)]"
            label="Account"
            some={scoped}
            accounts={accounts.map((a) => ({ ...a, value: a.id }))}
            value={account?.id ?? ''}
            choose={(id) => {
              choose(id)
              visit('')
            }}
          />
        )}
        {accounts.length > 0 && (
          <Segments
            label="Period"
            choices={offered}
            value={days}
            choose={setPeriod}
          />
        )}
      </Head>
      {!known && pending}
      {known && !accounts.length && (
        <Empty
          icon={ChartColumn}
          title="No accounts yet"
          action={{ href: '#connections', label: 'Connect an account' }}
        >
          Connect Instagram or YouTube to see how your videos are doing.
        </Empty>
      )}
      {account ? (
        <Channel
          key={account.id}
          account={account}
          picture={pictures[account.id]}
          days={days}
          plan={plan}
          focused={visited === account.id}
          back={
            accounts.length > 1
              ? () => {
                  choose('')
                  visit(account.id)
                }
              : undefined
          }
        />
      ) : (
        accounts.length > 0 && (
          <div className="grid grid-cols-1 gap-4">
            {platforms.map((p) => {
              const mine = accounts.filter((a) => a.provider === p)
              return (
                mine.length > 0 && (
                  <Group
                    key={p}
                    name={p}
                    count={mine.length}
                    focused={mine.some((a) => a.id === visited)}
                    toggled={() => visit('')}
                  >
                    {p === 'youtube' && days === '1' ? (
                      <p className="p-4">
                        YouTube takes up to three days to count views, so it
                        has no last 24 hours. Choose 7 days to see your
                        channels, and open one for what its newest videos have
                        right now.
                      </p>
                    ) : (
                      <div className="list">
                        {mine.map((a) => (
                          <Row
                            key={a.id}
                            account={a}
                            picture={pictures[a.id]}
                            days={days}
                            focused={visited === a.id}
                            open={() => {
                              choose(a.id)
                              visit(a.id)
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </Group>
                )
              )
            })}
            <small>
              Each account has its own numbers. They aren’t added together, since
              the same person can follow several.
              {days === '1' &&
                ' Instagram can take up to two days to count everything, so the last 24 hours can still go up.'}
            </small>
          </div>
        )
      )}
    </section>
  )
}

// The accounts of one platform. Its heading folds them away, and they stay that
// way on the next visit. Folded ones aren't asked for either.
function Group({
  name,
  count,
  focused,
  toggled,
  children,
}: {
  name: Account['provider']
  count: number
  // Whether one of these was open just now.
  focused: boolean
  toggled: () => void
  children: ReactNode
}) {
  const [state, setState] = useSaved(
    `postdrop-${name}-accounts`,
    ['shown', 'hidden'],
    'shown',
  )
  const shown = state === 'shown'
  return (
    <div className="card">
      <div className="strip relative">
        <PlatformIcon name={name} />
        <h2>{platformName[name]}</h2>
        {!shown && (
          <small>
            {count} {count === 1 ? 'account' : 'accounts'}
          </small>
        )}
        <button
          type="button"
          // The whole heading works, and the arrow is above those of the rows.
          className="menu -my-0.5 -mr-2 ml-auto flex-none after:absolute after:inset-0"
          aria-label={platformName[name] + ' accounts'}
          aria-expanded={shown}
          title={shown ? 'Hide accounts' : 'Show accounts'}
          // Its row has the focus otherwise.
          autoFocus={focused && !shown}
          onClick={() => {
            setState(shown ? 'hidden' : 'shown')
            toggled()
          }}
        >
          <ChevronDown
            className={'transition-transform ' + (shown ? 'rotate-180' : '')}
          />
        </button>
      </div>
      {shown && children}
    </div>
  )
}

const firstMetrics = {
  instagram: ['views', 'reach', 'interactions'],
  youtube: ['views', 'minutes', 'gained'],
}
function Row({
  account: a,
  picture,
  days,
  focused,
  open,
}: {
  account: Account
  picture?: string
  days: string
  focused: boolean
  open: () => void
}) {
  const { error, waiting, retry, period, ...answer } = useStats<Overview>(
    a.id,
    days,
  )
  // The list can't say that these are about another period, so they only stay
  // while the right ones are on their way.
  const data = error && period !== days ? undefined : answer.data
  return (
    <div
      className={
        // A touch would leave it lit, as if it were chosen.
        'channel-row relative mouse:hover:bg-soft ' +
        accountRow +
        (waiting ? fading : '')
      }
    >
      <button
        type="button"
        // The whole row opens the account.
        className="flex min-w-0 items-center justify-start gap-3 rounded-md text-left after:absolute after:inset-0"
        autoFocus={focused}
        onClick={open}
      >
        <Mark label={a.label} picture={picture} />
        <span className="grid min-w-0 flex-1 grid-cols-1">
          <b>
            <bdi>{a.label}</bdi>
          </b>
          {data || error ? (
            <small>
              {data
                ? [
                    followersOf(data, a),
                    // The list has no room to say more. Opening it does.
                    isOld(data, error) &&
                      (renews(error?.code ?? data.code)
                        ? 'needs reconnecting'
                        : 'from ' + ago(data.at)),
                    data.without && 'some days missing',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : 'No statistics'}
            </small>
          ) : (
            <span
              className="flex h-[1lh] items-center text-caption"
              role="img"
              aria-label="Loading"
            >
              <Bone className="w-24" />
            </span>
          )}
        </span>
      </button>
      {data ? (
        <>
          <dl className={'grid grid-cols-3 gap-x-3.5 max-[361px]:gap-x-2 ' + below}>
            {firstMetrics[a.provider].map((key) => (
              // A name on two lines doesn't push its number below the others.
              <div key={key} className="row-span-2 grid grid-rows-subgrid">
                <dt className={term + 'self-end'}>{labelOf(key, a)}</dt>
                <dd className={value + ' max-md:[&>.change]:flex'}>
                  {amount(data.totals[key]?.now, metrics[key].kind)}{' '}
                  <Change account={a} total={data.totals[key]} metric={key} />
                </dd>
              </div>
            ))}
          </dl>
          <Spark values={data.daily.views ?? data.daily.reach ?? []} />
        </>
      ) : error ? (
        <Problem error={error} account={a} retry={retry} />
      ) : (
        <NumbersLoading />
      )}
      <ChevronRight className="text-muted" aria-hidden />
    </div>
  )
}
function followersOf(data: Overview & Extra, a: Account) {
  const people =
    (a.provider === 'youtube' ? 'subscriber' : 'follower') +
    (data.followers === 1 ? '' : 's')
  return data.followers === null
    ? // Only YouTube lets a channel hide them.
      a.provider === 'youtube' && !data.missing?.includes('followers')
      ? `Hidden ${people}`
      : 'Followers unknown for now'
    : // YouTube only gives its first three figures.
      `${amount(data.followers, undefined, a.provider === 'instagram' && data.followers < 100000)} ${people}` +
        (data.hidden ? ', hidden from others' : '')
}
