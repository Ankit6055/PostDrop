import { Scheduled } from '../shared/icons'
import { useMemo } from 'react'
import type { Post } from '../../../api/src/insights/statistics'
import { bestTimes, firstDay, nextTime } from '../shared/dates'
import { when } from '../shared/page'
import { Loading } from '../shared/skeleton'
import { amount } from './metrics'
import { TimesLoading } from './skeleton'
import { below, Panel } from './parts'

const parts = ['Night', 'Morning', 'Afternoon', 'Evening']
export const enough = 5
// Short enough for a narrow cell, which it isn't in every language.
const english = /^en\b/.test(navigator.language)
const brief = new Intl.NumberFormat(english ? undefined : 'en', {
  notation: 'compact',
  maximumSignificantDigits: 2,
})
// 1 January 2023 was a Sunday.
const longDayNames = Array.from({ length: 7 }, (_, i) =>
  new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'long' }),
)
const narrowDayNames = Array.from({ length: 7 }, (_, i) =>
  new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' }),
)
const named = (weekday: number, length: 'long' | 'narrow') =>
  (length === 'long' ? longDayNames : narrowDayNames)[weekday]

export function BestTimes({
  posts,
  among,
  failed,
  plan,
}: {
  posts?: Post[]
  // Which posts these are, if there are more.
  among: string
  failed: boolean
  plan: (time: number) => void
}) {
  const cells = useMemo(() => bestTimes(posts ?? []), [posts])
  const list = [...cells.values()]
  const count = list.reduce((n, c) => n + c.posts.length, 0)
  // One lucky post shouldn't decide it when other times had several.
  const steady = list.filter((c) => c.posts.length > 1)
  const best = (steady.length ? steady : list).reduce<
    (typeof list)[number] | undefined
  >((a, b) => (a && a.average >= b.average ? a : b), undefined)
  const top = Math.max(...list.map((c) => c.average))
  const week = Array.from({ length: 7 }, (_, i) => (firstDay() + i) % 7)
  if (!best || !best.average || count < enough)
    return (
      <Panel title="Best times to post">
        {posts || failed ? (
          <p className="py-2.5">
            {posts
              ? `Publish at least ${enough} posts in this period to see which times work best. New ones count after two days.`
              : 'These come from your posts, which couldn’t be loaded.'}
          </p>
        ) : (
          <Loading what="best times" className="grid gap-3">
            <TimesLoading />
          </Loading>
        )}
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
        {best.posts.length === 1 ? 'one post' : best.posts.length + ' posts'}.{' '}
        {among}
      </p>
      {/* The narrowest phones scroll it, since its numbers can’t get any smaller. */}
      <div className="overflow-x-auto">
      <table className="times w-full min-w-63 table-fixed border-separate border-spacing-0.5 text-2xs tabular-nums max-[361px]:border-spacing-px max-[361px]:text-[0.625rem] max-[361px]:tracking-[-0.03em]">
        <thead>
          <tr>
            <td className="w-14.5 p-px max-[361px]:w-12.5" />
            {week.map((d) => (
              <th
                key={d}
                className="p-px font-[480] text-muted"
                scope="col"
                abbr={named(d, 'long')}>
                {named(d, 'narrow')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {parts.map((name, part) => (
            <tr key={name}>
              <th
                className="w-14.5 p-px text-left font-[480] text-muted max-[361px]:w-12.5"
                scope="row"
              >
                {name}
              </th>
              {week.map((d) => {
                const cell = cells.get(d + ' ' + part)
                return (
                  <td
                    key={d}
                    className="h-7.5 overflow-hidden rounded-[5px] bg-soft text-center whitespace-nowrap"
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
      </div>
      <button type="button" className={'secondary ' + below} onClick={() => plan(next)}>
        <Scheduled />
        Plan a post for {when(next)}
      </button>
    </Panel>
  )
}
