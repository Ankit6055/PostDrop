import { CalendarClock } from 'lucide-react'
import type { Post } from '../../../api/src/insights/statistics'
import { bestTimes, firstDay, nextTime } from '../shared/dates'
import { when } from '../shared/page'
import { amount } from './metrics'
import { Panel } from './parts'

const parts = ['Night', 'Morning', 'Afternoon', 'Evening']
export const enough = 5
// Short enough for a narrow cell, which it isn't in every language.
const english = /^en\b/.test(navigator.language)
const brief = new Intl.NumberFormat(english ? undefined : 'en', {
  notation: 'compact',
  maximumSignificantDigits: 2,
})
export function BestTimes({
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
