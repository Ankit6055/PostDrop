import { ChartColumn, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import type { Overview } from '../../../api/src/insights/statistics'
import type { Account, Accounts } from '../accounts/accounts'
import { PlatformIcon } from '../shared/brand'
import { Spark } from './chart'
import { platformName, platforms } from '../compose/draft'
import { Empty, Head, Segments, useSaved } from '../shared/page'
import { Channel } from './channel'
import { metrics, labelOf, amount } from './metrics'
import { Problem, Change } from './parts'
import { useStats } from './stats'
import './analytics.css'

const periods = { '7': '7 days', '30': '30 days', '90': '90 days' }

export function Analytics({
  data,
  plan,
}: {
  data?: Accounts
  // Starts a post for a time.
  plan: (time: number) => void
}) {
  const [days, setDays] = useSaved(
    'postdrop-period',
    Object.keys(periods),
    '30',
  )
  const [chosen, choose] = useState('')
  // The account that was opened from its row. The focus follows it in and out.
  const [visited, visit] = useState('')
  const accounts = data?.accounts ?? []
  const account =
    accounts.length === 1
      ? accounts[0]
      : accounts.find((a) => a.id === chosen)
  return (
    <section>
      <Head title="Analytics">
        {accounts.length > 1 && (
          <select
            aria-label="Account"
            value={account?.id ?? ''}
            onChange={(e) => {
              choose(e.target.value)
              visit('')
            }}
          >
            <option value="">All accounts</option>
            {platforms.map((p) => {
              const mine = accounts.filter((a) => a.provider === p)
              return (
                mine.length > 0 && (
                  <optgroup key={p} label={platformName[p]}>
                    {mine.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </optgroup>
                )
              )
            })}
          </select>
        )}
        {accounts.length > 0 && (
          <Segments
            label="Period"
            choices={periods}
            value={days}
            choose={setDays}
          />
        )}
      </Head>
      {data && !accounts.length && (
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
          <div className="analytics">
            {platforms.map((p) => {
              const mine = accounts.filter((a) => a.provider === p)
              return (
                mine.length > 0 && (
                  <div key={p} className="card">
                    <div className="strip">
                      <PlatformIcon name={p} />
                      <h2>{platformName[p]}</h2>
                    </div>
                    <div className="list">
                      {mine.map((a) => (
                        <Row
                          key={a.id}
                          account={a}
                          days={days}
                          focused={visited === a.id}
                          open={() => {
                            choose(a.id)
                            visit(a.id)
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )
              )
            })}
            <small className="source">
              Each account has its own numbers. They aren’t added together, since
              the same person can follow several.
            </small>
          </div>
        )
      )}
    </section>
  )
}

const firstMetrics = {
  instagram: ['views', 'reach', 'interactions'],
  youtube: ['views', 'minutes', 'gained'],
}
function Row({
  account: a,
  days,
  focused,
  open,
}: {
  account: Account
  days: string
  focused: boolean
  open: () => void
}) {
  const { data, error, waiting, retry } = useStats<Overview>(a.id, days)
  return (
    <div className={waiting ? 'channel-row waiting' : 'channel-row'}>
      <button
        type="button"
        className="channel-name"
        autoFocus={focused}
        onClick={open}
      >
        <b>
          <bdi>{a.label}</bdi>
        </b>
        <small>
          {data
            ? followersOf(data, a)
            : error
              ? 'No statistics'
              : 'Loading…'}
        </small>
      </button>
      {data ? (
        <>
          <dl>
            {firstMetrics[a.provider].map((key) => (
              <div key={key}>
                <dt>{labelOf(key, a)}</dt>
                <dd>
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
        <div className="bone" />
      )}
      <ChevronRight className="go" aria-hidden />
    </div>
  )
}
function followersOf(data: Overview, a: Account) {
  const people =
    (a.provider === 'youtube' ? 'subscriber' : 'follower') +
    (data.followers === 1 ? '' : 's')
  return data.followers === null
    ? `Hidden ${people}`
    : `${amount(data.followers, undefined, data.followers < 100000)} ${people}`
}
