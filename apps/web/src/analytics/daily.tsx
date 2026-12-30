import { Table2 } from '../shared/icons'
import { useMemo, useState, type ReactNode } from 'react'
import {
  dayOf,
  daysIn,
  type Post,
  type Span,
} from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { Choice } from '../shared/choice'
import { Loading } from '../shared/skeleton'
import { Chart } from './chart'
import { ChartLoading } from './skeleton'
import { Segments } from '../shared/page'
import { metrics, labelOf, unitOf, compact, amount, dayName } from './metrics'
import { Panel } from './parts'
import { cell, first, grid, line } from './table'

// A number never breaks. The table scrolls instead, under its days.
const head = cell + 'sticky top-0 bg-surface wrap-normal text-muted '
export function Daily({
  account: a,
  data,
  posts,
  pending = false,
  lost = '',
  children,
}: {
  account: Account
  data: Span & { daily: Record<string, (number | null)[]> }
  posts: Post[]
  // Whether the views are still on their way, which come first.
  pending?: boolean
  // Why there are none, if they couldn't be read.
  lost?: string
  children?: ReactNode
}) {
  const names = Object.keys(data.daily)
  const [picked, pick] = useState('')
  const [table, setTable] = useState(false)
  const metric = names.includes(picked) ? picked : (names[0] ?? 'views')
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
  const marks = useMemo(
    () =>
      posts.map((p) => ({
        day: dayOf(p.at),
        title: p.title.trim() || 'Untitled post',
      })),
    [posts],
  )
  const daySet = useMemo(() => new Set(days), [days])
  const hasPostedDay = useMemo(
    () => marks.some((m) => daySet.has(m.day)),
    [marks, daySet],
  )
  return (
    <Panel
      title="Day by day"
      wide
      tools={
        <>
          {names.length > 1 && !table && !pending && (
            // More than a few don't fit next to each other.
            names.length > 4 ? (
              <Choice
                className="w-auto max-w-full"
                label="Show"
                align="end"
                groups={[
                  {
                    options: names.map((value) => ({
                      value,
                      label: labelOf(value, a),
                    })),
                  },
                ]}
                value={metric}
                choose={pick}
              />
            ) : (
              <Segments
                label="Show"
                choices={Object.fromEntries(
                  names.map((key) => [key, labelOf(key, a)]),
                )}
                value={metric}
                choose={pick}
              />
            )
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
      {pending && !table ? (
        <Loading what="views">
          <ChartLoading />
        </Loading>
      ) : empty && !table ? (
        <p className="py-2.5">
          {lost || 'No daily numbers for this period yet.'}
        </p>
      ) : table ? (
        // Scrolls on its own, so it takes the focus to scroll by keyboard.
        <div className="days max-h-85 overflow-auto" tabIndex={0} role="group" aria-label="Every day">
          <table className={grid}>
            <thead>
              <tr>
                <th className={head + first + 'z-2'} scope="col">
                  Day
                </th>
                {names.map((key) => (
                  <th key={key} className={head + 'z-1'} scope="col">
                    {labelOf(key, a)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days
                .map((day, i) => (
                  <tr key={day} className={line}>
                    <th className={cell + first + 'sticky bg-surface whitespace-nowrap'} scope="row">{dayName(day)}</th>
                    {names.map((key) => (
                      <td key={key} className={cell + 'whitespace-nowrap'}>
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
          marks={marks}
          unit={hours ? 60 : 1}
          show={show}
          short={(n) =>
            hours ? compact.format(n / 60) + ' h' : amount(n, kind)
          }
          name={dayName}
        />
      )}
      {!table && !empty && hasPostedDay && (
          <small className="flex items-center gap-1.75">
            <i className="size-2.25 flex-none rounded-full border-2 border-muted" /> A day you posted
          </small>
        )}
      {children}
    </Panel>
  )
}
