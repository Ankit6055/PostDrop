import { useState } from 'react'
import type { Detail, Reading } from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { calendar, Segments, when } from '../shared/page'
import { Chart } from './chart'
import { amount, labelOf, unitOf } from './metrics'
import { Panel } from './parts'

const keys = ['views', 'likes', 'comments'] as const
// How a post grew since it went out. Nobody had seen it before that, so its
// first moment is known too.
export function Growth({ account: a, data }: { account: Account; data: Detail }) {
  const [shown, show] = useState<string>('views')
  const key = keys.find((k) => k === shown) ?? 'views'
  const { at } = data.post
  const start: Reading = { at, views: 0, likes: 0, comments: 0 }
  // PostDrop may have met it long after it was posted.
  const early = (data.readings[0]?.at ?? 0) - at < 2 * 86400000
  const list = [...(early ? [start] : []), ...data.readings]
  const [first, last] = [list[0]?.at ?? 0, list.at(-1)?.at ?? 0]
  return (
    <Panel
      title="How it grew"
      wide
      tools={
        list.length > 1 && (
          <Segments
            label="Show"
            choices={Object.fromEntries(keys.map((k) => [k, labelOf(k, a)]))}
            value={key}
            choose={show}
          />
        )
      }
    >
      {list.length > 1 && last > first ? (
        <>
          <Chart
            label={labelOf(key, a)}
            by="reading"
            days={list.map((r) => String(r.at))}
            values={list.map((r) => r[key])}
            places={list.map((r) => (r.at - first) / (last - first))}
            marks={[]}
            show={(n) => amount(n, undefined, true) + ' ' + unitOf(key, a, n)}
            short={(n) => amount(n)}
            name={(t) =>
              new Date(Number(t)).toLocaleString(undefined, {
                calendar,
                // Within a day or two, the time says more than the date.
                ...(last - first < 2 * 86400000
                  ? { weekday: 'short', hour: 'numeric', minute: '2-digit' }
                  : { month: 'short', day: 'numeric' }),
              })
            }
            told={(t) => when(Number(t))}
          />
          <small>
            {data.post.by
              ? 'Counted whenever you look here.'
              : 'Counted often in the first two days, and a few times a day after that, for a week. PostDrop does that by itself for what you publish with it, and for other posts whenever you look here.'}
          </small>
        </>
      ) : (
        <p className="py-2.5">
          PostDrop only started watching this post now. Come back later to see
          how it grows.
        </p>
      )}
    </Panel>
  )
}
