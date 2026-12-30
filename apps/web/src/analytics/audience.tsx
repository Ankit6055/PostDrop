import { useState } from 'react'
import {
  dayOf,
  midnight,
  type Audience,
  type People,
} from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { Segments } from '../shared/page'
import { Loading } from '../shared/skeleton'
import { amount } from './metrics'
import { bars, countryName } from './names'
import { Breakdown, lostIn, Panel, Problem } from './parts'
import { BarsLoading } from './skeleton'
import { lasts, useStats } from './stats'
import { side } from './table'

const sexes: Record<string, string> = { female: 'Women', male: 'Men' }
// Ages, genders and places next to each other.
export function PeopleOf({
  people,
  counted,
}: {
  people: Partial<People>
  // Whether places are views, rather than shares of the people.
  counted?: boolean
}) {
  const lists = [
    { title: 'Age', rows: bars(people.ages, undefined, 'percent') },
    {
      title: 'Gender',
      whole: true,
      rows: bars(
        people.genders,
        (key) => sexes[key] ?? 'Not specified',
        'percent',
      ),
    },
    {
      title: 'Countries',
      rows: bars(people.countries, countryName, counted ? undefined : 'percent'),
    },
    {
      title: 'Cities',
      rows: bars(people.cities, undefined, counted ? undefined : 'percent'),
    },
  ].filter((x) => x.rows.length)
  return (
    <div className={side}>
      {lists.map(({ title, rows, whole }) => (
        <section key={title} className="grid grid-cols-1 content-start gap-3">
          <h3 className="text-sm font-[580]">{title}</h3>
          <Breakdown rows={rows} whole={whole} />
        </section>
      ))}
    </div>
  )
}
const has = (people?: Partial<People>) =>
  Object.values(people ?? {}).some((list) => list.length)

const names = { followers: 'Followers', reached: 'Reached', engaged: 'Interacted' }
// Why there's nothing about people. Some of it takes more than followers.
const few = (followers: number | null, also = '') =>
  (followers ?? 0) < 100
    ? `Instagram shows this once an account has 100 followers${also && ' and ' + also}.`
    : also
      ? `Instagram shows this once ${also}.`
      : 'Instagram didn’t send this just now. PostDrop asks again later.'
export function Crowd({
  account: a,
  followers,
}: {
  account: Account
  followers: number | null
}) {
  const { data, error, retry } = useStats<Audience>(
    a.id,
    '',
    '/audience',
    lasts.people,
  )
  const [shown, show] = useState('followers')
  const who = shown as keyof typeof names
  const any = Object.values(data?.crowds ?? {}).some(has)
  return (
    <>
      <Panel
        title="Your audience"
        wide
        tools={
          any && (
            <Segments label="Whom" choices={names} value={who} choose={show} />
          )
        }
      >
        {!data ? (
          error ? (
            <Problem error={error} account={a} retry={retry} />
          ) : (
            <Loading
              what="your audience"
              className={side}
            >
              <BarsLoading count={6} />
              <BarsLoading count={3} />
              <BarsLoading count={6} />
            </Loading>
          )
        ) : has(data.crowds[who]) ? (
          <>
            <PeopleOf people={data.crowds[who]} />
            <small>
              {who === 'followers'
                ? 'Everyone who follows you, whatever the period.'
                : who === 'reached'
                  ? 'People who saw something of yours in the last 30 days.'
                  : 'People who liked, commented, saved or shared in the last 30 days.'}{' '}
              Instagram doesn’t know this about everyone.
            </small>
          </>
        ) : (
          <p className="py-2.5">
            {lostIn(data)('crowds') ||
              few(
                followers,
                who === 'followers'
                  ? ''
                  : `at least 100 people ${who === 'reached' ? 'saw something' : 'interacted'} in the last 30 days`,
              )}
          </p>
        )}
      </Panel>
      {data && (
        <Online
          hours={data.online}
          lost={lostIn(data)('online') || few(followers)}
        />
      )}
    </>
  )
}

// When followers are around, by the reader's own clock. Instagram doesn't say
// where its hours are from, so it's taken to be the same as for its days.
const shortTimeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })
function Online({
  hours,
  lost,
}: {
  hours: (number | null)[]
  lost: string
}) {
  const start = midnight(dayOf(Date.now()))
  const list = hours
    .map((n, i) => ({ n, at: new Date(start + i * 3600000) }))
    .sort(
      (x, y) =>
        x.at.getHours() * 60 +
        x.at.getMinutes() -
        (y.at.getHours() * 60 + y.at.getMinutes()),
    )
  // An hour Instagram says nothing about isn't one without followers.
  const known = list.flatMap(({ n, at }) => (n === null ? [] : [{ n, at }]))
  const most = Math.max(0, ...known.map((x) => x.n))
  const time = (d: Date) => shortTimeFormat.format(d)
  const told = (x: (typeof list)[number]) =>
    `${time(x.at)}: ${x.n === null ? 'No data' : amount(x.n, undefined, true)}`
  if (!most)
    return (
      <Panel title="When followers are online">
        <p className="py-2.5">
          {lost}
        </p>
      </Panel>
    )
  const best = known.reduce((x, y) => (y.n > x.n ? y : x))
  const least = known.reduce((x, y) => (y.n < x.n ? y : x))
  return (
    <Panel title="When followers are online">
      <p>
        Most are around at <b>{time(best.at)}</b>, about{' '}
        {amount(best.n, undefined, true)} of them.
        {least.n < best.n && ` Fewest are at ${time(least.at)}.`}
      </p>
      <ul className="online flex h-28 items-end gap-0.5">
        {list.map((x) => (
          <li
            key={+x.at}
            className={
              'min-w-0 flex-1 rounded-t-[3px] ' +
              (x.n === null
                ? 'bg-line'
                : x.at === best.at
                  ? 'bg-action'
                  : 'bg-action/35')
            }
            style={{ height: `${Math.max(3, (100 * (x.n ?? 0)) / most)}%` }}
            title={told(x)}
          >
            <span className="sr-only">{told(x)}</span>
          </li>
        ))}
      </ul>
      <div className="flex justify-between text-2xs text-muted" aria-hidden>
        {[0, 6, 12, 18, 23].map((i) => (
          <span key={i}>{time(list[i].at)}</span>
        ))}
      </div>
      <small>
        An average of the last four weeks, in your own time. Instagram doesn’t
        say which time zone it counts in, so PostDrop goes by Pacific time, as
        for its days.
      </small>
    </Panel>
  )
}
