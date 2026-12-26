import {
  ArrowDown,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  Film,
  Table2,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import {
  dayOf,
  daysIn,
  type Overview,
  type Post,
  type Posts,
  type Total,
} from '../../../api/src/insights/statistics'
import { reconnect, type Account, type Accounts } from '../accounts/accounts'
import { api } from '../shared/api'
import { PlatformIcon } from '../shared/brand'
import { Bars, Chart, Spark, type Bar } from './chart'
import { bestTimes, firstDay, median, nextTime } from '../shared/dates'
import { platformName, platforms } from '../compose/draft'
import {
  calendar,
  Empty,
  Head,
  Segments,
  useNarrow,
  useSaved,
  when,
} from '../shared/page'
import './analytics.css'

type Extra = {
  at: number
  // Made up for the demo.
  sample?: boolean
  // Why these are older numbers.
  problem?: string
}
type Failure = Error & { code?: string }
type Metric = {
  label: string
  // In a sentence, as in "1,204 views".
  unit: string
  kind?: 'minutes' | 'seconds' | 'percent' | 'rate'
}
const metrics: Record<string, Metric> = {
  views: { label: 'Views', unit: 'views' },
  reach: { label: 'Reach', unit: 'people' },
  interactions: { label: 'Interactions', unit: 'interactions' },
  rate: { label: 'Engagement', unit: 'engagement', kind: 'rate' },
  likes: { label: 'Likes', unit: 'likes' },
  comments: { label: 'Comments', unit: 'comments' },
  saves: { label: 'Saves', unit: 'saves' },
  shares: { label: 'Shares', unit: 'shares' },
  minutes: { label: 'Watch time', unit: 'watched', kind: 'minutes' },
  watched: { label: 'Average view', unit: 'average view', kind: 'seconds' },
  percent: { label: 'Average % viewed', unit: 'watched', kind: 'percent' },
  gained: { label: 'New followers', unit: 'new followers' },
}
const labelOf = (key: string, a: Account) =>
  key === 'gained' && a.provider === 'youtube'
    ? 'New subscribers'
    : metrics[key].label
const unitOf = (key: string, a: Account, n: number) => {
  const unit =
    key === 'gained' && a.provider === 'youtube'
      ? 'new subscribers'
      : metrics[key].unit
  return n === 1 ? unit.replace('people', 'person').replace(/s$/, '') : unit
}

const compact = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumSignificantDigits: 3,
})
const full = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
export function amount(
  n: number | null | undefined,
  kind?: Metric['kind'],
  long = false,
) {
  // The platform gave none, which isn't the same as zero.
  if (n === null || n === undefined) return '–'
  const count = long ? full : compact
  if (kind === 'minutes')
    return n < 120 ? full.format(n) + ' min' : count.format(n / 60) + ' h'
  if (kind === 'seconds') {
    const [h, m, s] = [n / 3600, (n / 60) % 60, n % 60].map(Math.floor)
    const two = (x: number) => String(x).padStart(2, '0')
    return h ? `${full.format(h)}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
  }
  if (kind === 'percent' || kind === 'rate') return decimal.format(n) + '%'
  return count.format(n)
}
// A day from the platform, which has no time or time zone.
const date = (day: string) => new Date(day + 'T12:00')
const dayName = (day: string) =>
  date(day).toLocaleDateString(undefined, {
    calendar,
    month: 'short',
    day: 'numeric',
  })
const share = (part?: number | null, whole?: number | null) =>
  typeof part === 'number' && whole ? (100 * part) / whole : null

// Answers stay for as long as the page is open, so going back is instant.
const kept = new Map<string, { at: number; data: unknown }>()
const isFresh = (path: string) =>
  Date.now() - (kept.get(path)?.at ?? 0) < 15 * 60000
function useStats<T>(account: string, days: string, rest = '') {
  const path = `/analytics/${account}${rest}?days=${days}`
  const [, redraw] = useState(0)
  const [failed, fail] = useState<{ path: string; error: Failure }>()
  const [tries, again] = useState(0)
  const [last, setLast] = useState<{ account: string; path: string }>()
  useEffect(() => {
    let left = false
    const settle = () => {
      if (left) return
      setLast({ account, path })
      redraw((n) => n + 1)
    }
    if (isFresh(path)) {
      settle()
      return
    }
    fail(undefined)
    api(path).then(
      (data) => {
        kept.set(path, { at: Date.now(), data })
        settle()
      },
      (error) => left || fail({ path, error }),
    )
    return () => {
      left = true
    }
  }, [path, tries])
  // Another period of the same account stays up until its answer is in.
  const shown = kept.has(path)
    ? path
    : last?.account === account
      ? last.path
      : path
  return {
    data: kept.get(shown)?.data as (T & Extra) | undefined,
    // Only while there's something newer on its way.
    waiting: shown !== path && failed?.path !== path,
    error: failed?.path === path ? failed.error : undefined,
    retry: () => {
      // Older numbers may have come with a problem, so ask for them again.
      const old = kept.get(path)
      if (old) old.at = 0
      again((n) => n + 1)
    },
  }
}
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

function Problem({
  error,
  account,
  retry,
}: {
  error: Failure
  account: Account
  retry: () => void
}) {
  const [stuck, say] = useState('')
  const renew = ['statistics', 'reconnect'].includes(error.code ?? '')
  return (
    <div className="problem">
      <p role="alert">{stuck || error.message}</p>
      <button
        type="button"
        className={renew ? 'primary' : 'secondary'}
        onClick={() =>
          renew
            ? reconnect(account).catch((e) => say(e.message))
            : retry()
        }
      >
        {renew ? 'Reconnect' : 'Try again'}
      </button>
    </div>
  )
}

function Notice({
  retry,
  children,
}: {
  retry?: () => void
  children: ReactNode
}) {
  return (
    <div className="notice" role={retry && 'alert'}>
      <p>{children}</p>
      {retry && (
        <button type="button" className="quiet" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  )
}

// How a number compares with the period before. YouTube's rules don't allow
// working out new numbers from theirs, so its own earlier number is shown.
function Change({
  account,
  total,
  metric,
}: {
  account: Account
  total?: Total
  metric: string
}) {
  if (!total || total.now === null || total.before === null) return null
  const { kind } = metrics[metric]
  if (account.provider === 'youtube')
    return (
      <small className="change">Before: {amount(total.before, kind)}</small>
    )
  if (!total.before) return null
  const by =
    kind === 'rate'
      ? total.now - total.before
      : (100 * (total.now - total.before)) / total.before
  const size = Math.abs(by)
  const text =
    kind === 'rate'
      ? decimal.format(size) + ' pts'
      : // Beyond that, a percentage no longer means much.
        size >= 1000
        ? compact.format(total.now / total.before) + '×'
        : (size < 10 ? decimal : full).format(size) + '%'
  // Too small to show, as rounded above.
  const flat = size < 0.05
  const Icon = by > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <small
      className={'change ' + (flat ? '' : by > 0 ? 'up' : 'down')}
      title={'Before: ' + amount(total.before, kind)}
    >
      {!flat && <Icon aria-label={by > 0 ? 'Up' : 'Down'} />}
      {flat ? 'Same as before' : text}
    </small>
  )
}

function Tile({
  account,
  metric,
  total,
  children,
}: {
  account: Account
  metric: string
  total?: Total
  children?: ReactNode
}) {
  const { kind } = metrics[metric]
  return (
    <div className="card tile">
      <small>{labelOf(metric, account)}</small>
      <b title={amount(total?.now, kind, true)}>{amount(total?.now, kind)}</b>
      <Change account={account} total={total} metric={metric} />
      {children}
    </div>
  )
}

function Panel({
  title,
  tools,
  wide,
  children,
}: {
  title: string
  tools?: ReactNode
  wide?: boolean
  children: ReactNode
}) {
  return (
    <section className={wide ? 'card panel wide' : 'card panel'}>
      <div>
        <h2>{title}</h2>
        {tools}
      </div>
      {children}
    </section>
  )
}

function Channel({
  account: a,
  days,
  plan,
  focused,
  back,
}: {
  account: Account
  days: string
  plan: (time: number) => void
  focused: boolean
  back?: () => void
}) {
  const ig = a.provider === 'instagram'
  const { data, error, waiting, retry } = useStats<Overview>(a.id, days)
  const posts = useStats<Posts>(a.id, days, '/posts')
  const top = (
    <div className="channel-head">
      {back && (
        <button
          type="button"
          className="menu"
          aria-label="Back to all accounts"
          autoFocus={focused}
          onClick={back}
        >
          <ChevronLeft />
        </button>
      )}
      <PlatformIcon name={a.provider} />
      <div>
        <h2>
          <bdi>{a.label}</bdi>
        </h2>
        {data && (
          <small>
            {new Intl.DateTimeFormat(undefined, {
              calendar,
              dateStyle: 'medium',
            }).formatRange(date(data.from), date(data.to))}
          </small>
        )}
      </div>
    </div>
  )
  if (!data)
    return (
      <div className="analytics">
        {top}
        {error ? (
          <div className="card">
            <Problem error={error} account={a} retry={retry} />
          </div>
        ) : (
          <div className="tiles" role="img" aria-label="Loading statistics">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="card tile bone" />
            ))}
            <div className="card bone tall" />
          </div>
        )}
      </div>
    )
  const stuck = error
    ? `The last ${days} days couldn’t be loaded. ${error.message}`
    : data.problem && `Showing numbers from ${when(data.at)}. ${data.problem}`
  const { totals } = data
  const rate = {
    now: share(totals.interactions?.now, totals.reach?.now),
    before: share(totals.interactions?.before, totals.reach?.before),
  }
  const parts = (['likes', 'comments', 'saves', 'shares'] as const).filter(
    (key) => totals[key],
  )
  // A new account has none of it, which one line says better than eight cards.
  const quiet =
    ![data.sources, data.ages, data.genders, data.countries].some(
      (list) => list.length,
    ) &&
    !Object.values(data.daily).some((list) => list.some((v) => v)) &&
    !parts.some((key) => totals[key].now)
  return (
    <div className={waiting ? 'analytics waiting' : 'analytics'}>
      {top}
      {stuck ? (
        <Notice
          retry={() => {
            retry()
            posts.retry()
          }}
        >
          {stuck}
        </Notice>
      ) : (
        data.sample && <Notice>Demo · These numbers are made up.</Notice>
      )}
      <div className="tiles">
        <div className="card tile">
          <small>{ig ? 'Followers' : 'Subscribers'}</small>
          <b title={amount(data.followers, undefined, true)}>
            {amount(data.followers)}
          </b>
          {totals.gained?.now != null && (
            <small className="change">
              {amount(totals.gained.now)} joined
              {totals.lost?.now != null && `, ${amount(totals.lost.now)} left`}
            </small>
          )}
        </div>
        <Tile account={a} metric="views" total={totals.views} />
        {ig ? (
          <>
            <Tile account={a} metric="reach" total={totals.reach}>
              {totals.reach?.now == null && (
                <small className="change">
                  Instagram counts people for up to 30 days
                </small>
              )}
            </Tile>
            <Tile
              account={a}
              metric="interactions"
              total={totals.interactions}
            />
            <Tile account={a} metric="rate" total={rate}>
              {rate.now === null && (
                <small className="change">Needs reach to work it out</small>
              )}
            </Tile>
          </>
        ) : (
          <>
            <Tile account={a} metric="minutes" total={totals.minutes} />
            <Tile account={a} metric="watched" total={totals.watched} />
            <Tile account={a} metric="percent" total={totals.percent} />
          </>
        )}
      </div>
      {quiet && (
        <p className="card none">
          Nothing to show for this period yet. New numbers can take up to three
          days to arrive.
        </p>
      )}
      <div className="panels" hidden={quiet}>
        <Daily account={a} data={data} posts={posts.data?.posts ?? []} />
        <Panel title={ig ? 'Who you reached' : 'How people found you'}>
          <Breakdown
            whole={ig}
            rows={data.sources.map((s) => ({
              ...s,
              label: sourceName(s.key),
              text: amount(s.value),
            }))}
            none={
              ig && days === '90'
                ? 'Instagram shows this for up to 30 days. Choose a shorter period.'
                : undefined
            }
          />
        </Panel>
        <Panel title="Interactions">
          <Breakdown
            rows={parts
              .filter((key) => totals[key].now !== null)
              .map((key) => ({
                key,
                label: metrics[key].label,
                value: totals[key].now!,
                text: amount(totals[key].now),
              }))}
          />
        </Panel>
        {ig && (
          <BestTimes
            posts={posts.data?.posts}
            failed={!!posts.error}
            plan={plan}
          />
        )}
        <Panel title="Age">
          <Breakdown
            rows={data.ages.map((x) => ({
              ...x,
              label: x.key,
              text: amount(x.value, 'percent'),
            }))}
            none={ig ? small : undefined}
          />
        </Panel>
        <Panel title="Gender">
          <Breakdown
            whole
            rows={data.genders.map((x) => ({
              ...x,
              label:
                { female: 'Women', male: 'Men' }[x.key] ?? 'Not specified',
              text: amount(x.value, 'percent'),
            }))}
            none={ig ? small : undefined}
          />
        </Panel>
        <Panel title={ig ? 'Where followers live' : 'Where viewers live'}>
          <Breakdown
            rows={data.countries.map((x) => ({
              ...x,
              label: countryName(x.key),
              text: amount(x.value),
            }))}
            none={ig ? small : undefined}
          />
        </Panel>
      </div>
      <PostList account={a} posts={posts} days={days} known={!!stuck} />
      <small className="source">
        {ig
          ? 'Numbers from Instagram. PostDrop works out the engagement rate, comparisons and best times from them.'
          : 'Numbers from YouTube Analytics, which takes up to three days to count a day.'}{' '}
        {ig &&
          days === '90' &&
          'Instagram keeps them for 90 days, so there’s no earlier period to compare with. '}
        Days follow Pacific time, and the latest can still change. Updated{' '}
        {when(data.at)}.
      </small>
    </div>
  )
}
const small =
  'Instagram shows this once an account has 100 followers with enough activity.'

function Breakdown({
  rows,
  whole,
  none,
}: {
  rows: Bar[]
  whole?: boolean
  none?: string
}) {
  return rows.some((r) => r.value > 0) ? (
    <Bars rows={rows} whole={whole} />
  ) : (
    <p className="none">{none ?? 'No numbers for this period yet.'}</p>
  )
}
const sources: Record<string, string> = {
  FOLLOWER: 'Followers',
  NON_FOLLOWER: 'Not following you yet',
  SHORTS: 'Shorts feed',
  YT_SEARCH: 'YouTube search',
  YT_CHANNEL: 'Channel pages',
  YT_OTHER_PAGE: 'Other YouTube pages',
  RELATED_VIDEO: 'Suggested videos',
  SUBSCRIBER: 'Home and subscriptions',
  EXT_URL: 'Other websites and apps',
  NO_LINK_OTHER: 'Direct or unknown',
  NO_LINK_EMBEDDED: 'Embedded players',
  NOTIFICATION: 'Notifications',
  PLAYLIST: 'Playlists',
  YT_PLAYLIST_PAGE: 'Playlist pages',
  END_SCREEN: 'End screens',
  ANNOTATION: 'Annotations',
  CAMPAIGN_CARD: 'Campaign cards',
  ADVERTISING: 'Ads',
  PROMOTED: 'YouTube promotions',
  HASHTAGS: 'Hashtag pages',
  SOUND_PAGE: 'Sound pages',
  LIVE_REDIRECT: 'Live redirects',
  PRODUCT_PAGE: 'Product pages',
  VIDEO_REMIXES: 'Remixes',
}
// A new kind still gets a readable name.
export const sourceName = (key: string) =>
  sources[key] ??
  key.charAt(0).toUpperCase() + key.slice(1).toLowerCase().replaceAll('_', ' ')
const regions = new Intl.DisplayNames(undefined, { type: 'region' })
function countryName(code: string) {
  try {
    return (code !== 'ZZ' && regions.of(code)) || 'Unknown'
  } catch {
    return code
  }
}

function Daily({
  account: a,
  data,
  posts,
}: {
  account: Account
  data: Overview
  posts: Post[]
}) {
  const names = Object.keys(data.daily)
  const [picked, pick] = useState('')
  const [table, setTable] = useState(false)
  const metric = names.includes(picked) ? picked : names[0]
  const values = data.daily[metric] ?? []
  const days = daysIn(data)
  const { kind } = metrics[metric] ?? {}
  // From where minutes are shown as hours, the axis counts in hours too.
  const hours = kind === 'minutes' && values.some((v) => v !== null && v >= 120)
  const show = (n: number | null, key = metric) => {
    const { kind } = metrics[key]
    return (
      amount(n, kind, true) + (kind || n === null ? '' : ' ' + unitOf(key, a, n))
    )
  }
  const empty = !values.some((v) => v !== null)
  return (
    <Panel
      title="Day by day"
      wide
      tools={
        <>
          {names.length > 1 && !table && (
            <Segments
              label="Show"
              choices={Object.fromEntries(
                names.map((key) => [key, labelOf(key, a)]),
              )}
              value={metric}
              choose={pick}
            />
          )}
          <button
            type="button"
            className="secondary"
            aria-pressed={table}
            onClick={() => setTable(!table)}
          >
            <Table2 />
            Table
          </button>
        </>
      }
    >
      {empty && !table ? (
        <p className="none">No daily numbers for this period yet.</p>
      ) : table ? (
        // Scrolls on its own, so it takes the focus to scroll by keyboard.
        <div className="days" tabIndex={0} role="group" aria-label="Every day">
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                {names.map((key) => (
                  <th key={key} scope="col">
                    {labelOf(key, a)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days
                .map((day, i) => (
                  <tr key={day}>
                    <th scope="row">{dayName(day)}</th>
                    {names.map((key) => (
                      <td key={key}>
                        {amount(data.daily[key][i], metrics[key].kind, true)}
                      </td>
                    ))}
                  </tr>
                ))
                .reverse()}
            </tbody>
          </table>
        </div>
      ) : (
        <Chart
          label={labelOf(metric, a)}
          days={days}
          values={values}
          marks={posts.map((p) => ({
            day: dayOf(p.at),
            title: p.title.trim() || 'Untitled post',
          }))}
          unit={hours ? 60 : 1}
          show={show}
          short={(n) =>
            hours ? compact.format(n / 60) + ' h' : amount(n, kind)
          }
          name={dayName}
        />
      )}
      {!table &&
        !empty &&
        posts.some((p) => days.includes(dayOf(p.at))) && (
          <small className="key">
            <i /> A day you posted
          </small>
        )}
    </Panel>
  )
}

const parts = ['Night', 'Morning', 'Afternoon', 'Evening']
const enough = 5
// Short enough for a narrow cell, which it isn't in every language.
const english = /^en\b/.test(navigator.language)
const brief = new Intl.NumberFormat(english ? undefined : 'en', {
  notation: 'compact',
  maximumSignificantDigits: 2,
})
function BestTimes({
  posts,
  failed,
  plan,
}: {
  posts?: Post[]
  failed: boolean
  plan: (time: number) => void
}) {
  const cells = bestTimes(posts ?? [])
  const list = [...cells.values()]
  const count = list.reduce((n, c) => n + c.posts.length, 0)
  // One lucky post shouldn't decide it when other times had several.
  const steady = list.filter((c) => c.posts.length > 1)
  const best = (steady.length ? steady : list).reduce<
    (typeof list)[number] | undefined
  >((a, b) => (a && a.average >= b.average ? a : b), undefined)
  const top = Math.max(...list.map((c) => c.average))
  const week = Array.from({ length: 7 }, (_, i) => (firstDay() + i) % 7)
  // 1 January 2023 was a Sunday.
  const named = (weekday: number, length: 'long' | 'narrow') =>
    new Date(2023, 0, 1 + weekday).toLocaleDateString(undefined, {
      weekday: length,
    })
  if (!best || !best.average || count < enough)
    return (
      <Panel title="Best times to post">
        <p className="none">
          {posts
            ? `Publish at least ${enough} posts in this period to see which times work best.`
            : failed
              ? 'These come from your posts, which couldn’t be loaded.'
              : 'Loading…'}
        </p>
      </Panel>
    )
  const winner = best.posts.reduce((a, b) =>
    a.stats.views! >= b.stats.views! ? a : b,
  )
  const next = nextTime(best.weekday, new Date(winner.at).getHours())
  return (
    <Panel title="Best times to post">
      <p>
        {/* The table may show a single post that did better. */}
        {best.average < top && 'Among times with several posts, '}
        {named(best.weekday, 'long')} {parts[best.part].toLowerCase()} did best:{' '}
        <b>{amount(best.average)} views</b> a post, from{' '}
        {best.posts.length === 1 ? 'one post' : best.posts.length + ' posts'}.
      </p>
      <table className="times">
        <thead>
          <tr>
            <td />
            {week.map((d) => (
              <th key={d} scope="col" abbr={named(d, 'long')}>
                {named(d, 'narrow')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {parts.map((name, part) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {week.map((d) => {
                const cell = cells.get(d + ' ' + part)
                return (
                  <td
                    key={d}
                    style={
                      cell && {
                        background: `color-mix(in srgb, var(--action) ${Math.round(8 + (47 * cell.average) / top)}%, var(--surface))`,
                      }
                    }
                    title={
                      cell &&
                      `${named(d, 'long')} ${name.toLowerCase()}: ${amount(cell.average, undefined, true)} views a post, from ${cell.posts.length}`
                    }
                  >
                    {cell && brief.format(cell.average)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="secondary" onClick={() => plan(next)}>
        <CalendarClock />
        Plan a post for {when(next)}
      </button>
    </Panel>
  )
}

const columns = {
  instagram: [
    'views',
    'reach',
    'rate',
    'likes',
    'comments',
    'saves',
    'shares',
    'watched',
  ],
  youtube: [
    'views',
    'minutes',
    'watched',
    'percent',
    'likes',
    'comments',
    'shares',
    'gained',
  ],
}
const statOf = (p: Post, key: string) =>
  key === 'at'
    ? p.at
    : key === 'rate'
      ? share(p.stats.interactions, p.stats.reach)
      : (p.stats[key] ?? null)
function PostList({
  account: a,
  posts: { data, error, waiting, retry },
  days,
  known,
}: {
  account: Account
  posts: ReturnType<typeof useStats<Posts>>
  days: string
  // Whether the page already says that something went wrong.
  known: boolean
}) {
  // Eight columns don't fit.
  const cards = useNarrow()
  const ig = a.provider === 'instagram'
  const [sort, setSort] = useState(ig ? 'at' : 'views')
  const [all, setAll] = useState(false)
  const keys = columns[a.provider]
  const title = ig ? 'Posts from this period' : 'Top videos in this period'
  if (!data)
    return (
      <Panel title={title} wide>
        {error ? (
          <Problem error={error} account={a} retry={retry} />
        ) : (
          <p className="none">Loading…</p>
        )}
      </Panel>
    )
  const seen = data.posts
    .map((p) => p.stats.views)
    .filter((v): v is number => v !== null)
  // Comparing with a handful says little, and YouTube doesn't allow it.
  const usual = ig && seen.length >= enough ? median(seen) : 0
  // Posts without the number go last.
  const rows = [...data.posts].sort(
    (x, y) => (statOf(y, sort) ?? -1) - (statOf(x, sort) ?? -1),
  )
  const shown = all ? rows : rows.slice(0, 10)
  const names = { at: 'Newest', ...Object.fromEntries(keys.map((k) => [k, labelOf(k, a)])) }
  const about = (p: Post) => (
    <div className="about">
      <Thumb src={p.image} />
      <div>
        {p.link ? (
          <a href={p.link} target="_blank" rel="noreferrer" dir="auto">
            {p.title.trim() || 'Untitled post'}
          </a>
        ) : (
          <b dir="auto">{p.title.trim() || 'Untitled post'}</b>
        )}
        <small>
          {when(p.at)}
          {p.kind === 'post' && ' · Post'}
        </small>
        {usual > 0 && (p.stats.views ?? 0) >= 1.5 * usual && (
          <small className="hit">
            <ArrowUpRight />
            {decimal.format(p.stats.views! / usual)}× your usual views
          </small>
        )}
      </div>
    </div>
  )
  return (
    <Panel
      title={title}
      wide
      tools={
        rows.length > 1 &&
        cards && (
          <select
            aria-label="Sort by"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            {Object.entries(names).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        )
      }
    >
      {(error || data.problem) && !known && (
        <Notice retry={retry}>{error?.message ?? data.problem}</Notice>
      )}
      {!rows.length ? (
        <p className="none">
          {ig
            ? `Nothing was posted in the last ${days} days.`
            : `No video was watched in the last ${days} days.`}
        </p>
      ) : cards ? (
        <ul className={waiting ? 'post-cards waiting' : 'post-cards'}>
          {shown.map((p) => (
            <li key={p.id}>
              {about(p)}
              <dl>
                {keys
                  // What it's sorted by comes first.
                  .toSorted((x, y) => +(y === sort) - +(x === sort))
                  .slice(0, 4)
                  .map((key) => (
                    <div key={key}>
                      <dt>{labelOf(key, a)}</dt>
                      <dd>{amount(statOf(p, key), metrics[key].kind)}</dd>
                    </div>
                  ))}
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <div className={waiting ? 'posts waiting' : 'posts'}>
          <table>
            <thead>
              <tr>
                {['at', ...keys].map((key) => (
                  <th
                    key={key}
                    scope="col"
                    aria-sort={sort === key ? 'descending' : undefined}
                  >
                    <button type="button" onClick={() => setSort(key)}>
                      {key === 'at' ? (ig ? 'Post' : 'Video') : labelOf(key, a)}
                      {sort === key && <ArrowDown />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <th scope="row">{about(p)}</th>
                  {keys.map((key) => (
                    <td
                      key={key}
                      title={amount(statOf(p, key), metrics[key].kind, true)}
                    >
                      {amount(statOf(p, key), metrics[key].kind)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 10 && (
        <button type="button" className="quiet" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
      {data.more && (all || rows.length <= 10) && (
        <small className="key">
          {ig
            ? `These are the latest ${rows.length}. Older ones from this period aren’t listed.`
            : `These are the ${rows.length} most watched.`}
        </small>
      )}
    </Panel>
  )
}
function Thumb({ src }: { src: string }) {
  // Addresses from the platforms stop working after a while.
  const [broken, breaks] = useState('')
  return (
    <span className="thumb">
      {src && broken !== src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => breaks(src)}
        />
      ) : (
        <Film />
      )}
    </span>
  )
}
