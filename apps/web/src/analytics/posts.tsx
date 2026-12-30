import { ArrowDown, ArrowUpRight, Film } from '../shared/icons'
import { useState } from 'react'
import type { Post, Posts } from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { Choice } from '../shared/choice'
import { median } from '../shared/dates'
import { Segments, useNarrow, when } from '../shared/page'
import { metrics, labelOf, decimal, amount, lasting, share } from './metrics'
import { below, Notice, Panel, Problem } from './parts'
import { Loading } from '../shared/skeleton'
import { useStats } from './stats'
import { VideosLoading } from './skeleton'
import { cell, fading, first, grid, line, term, value } from './table'
import { enough } from './times'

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
    'engaged',
    'minutes',
    'watched',
    'percent',
    'likes',
    'comments',
    'shares',
    'gained',
  ],
}
export const formats = {
  short: { one: 'Short', all: 'Shorts' },
  video: { one: 'Video', all: 'Videos' },
  live: { one: 'Live', all: 'Live' },
}
const statOf = (p: Post, key: string) =>
  key === 'at'
    ? p.at
    : key === 'rate'
      ? share(p.stats.interactions, p.stats.reach)
      : (p.stats[key] ?? null)
export function PostList({
  account: a,
  posts: { data, error, waiting, retry },
  days,
  known,
  opened,
  open,
}: {
  account: Account
  posts: ReturnType<typeof useStats<Posts>>
  days: string
  // Whether the page already says that something went wrong.
  known: boolean
  // The video that was looked at last, which the focus returns to.
  opened?: string
  open: (video: Post) => void
}) {
  // Eight columns don't fit.
  const cards = useNarrow()
  const ig = a.provider === 'instagram'
  const [sort, setSort] = useState(ig ? 'at' : 'views')
  const [all, setAll] = useState(false)
  const [format, setFormat] = useState('')
  const keys = [
    ...columns[a.provider],
    ...(a.extras?.includes('revenue') ? ['revenue'] : []),
  ]
  const title = ig ? 'Posts from this period' : 'Top videos in this period'
  if (!data)
    return (
      <Panel title={title} wide>
        {error ? (
          <Problem error={error} account={a} retry={retry} />
        ) : (
          <Loading what="posts">
            <VideosLoading />
          </Loading>
        )}
      </Panel>
    )
  const seen = data.posts
    .map((p) => p.stats.views)
    .filter((v): v is number => v !== null)
  // Comparing with a handful says little, and YouTube doesn't allow it.
  const usual = ig && seen.length >= enough ? median(seen) : 0
  // Posts without the number go last.
  const kinds = Object.keys(formats).filter((key) =>
    data.posts.some((p) => p.format === key),
  )
  // Another period may not have the kind that was chosen.
  const only = kinds.length > 1 && kinds.includes(format) ? format : ''
  const rows = data.posts.filter((p) => !only || p.format === only).sort(
    (x, y) => (statOf(y, sort) ?? -1) - (statOf(x, sort) ?? -1),
  )
  const shown = all ? rows : rows.slice(0, 10)
  const names = { at: 'Newest', ...Object.fromEntries(keys.map((k) => [k, labelOf(k, a)])) }
  const about = (p: Post) => (
    <div className="about flex min-w-0 items-center gap-2.75">
      <Thumb src={p.image} />
      <div className="grid min-w-0 justify-items-start">
        {p.link ? (
          <a
            className="line-clamp-2 font-[520] hover:underline hover:underline-offset-3"
            href={p.link}
            target="_blank" rel="noreferrer" dir="auto">
            {p.title.trim() || 'Untitled post'}
          </a>
        ) : (
          <b className="line-clamp-2" dir="auto">
            {p.title.trim() || 'Untitled post'}</b>
        )}
        <small className="text-xs font-[420]">
          {when(p.at)}
          {p.kind === 'post' && ' · Post'}
          {p.format && p.format !== 'other' && ' · ' + formats[p.format].one}
        </small>
        {!ig && (
          <button
            type="button"
            className="link tap mt-0.5 text-caption"
            aria-label={'Details of ' + (p.title.trim() || 'Untitled post')}
            autoFocus={opened === p.id}
            onClick={() => open(p)}
          >
            Details
          </button>
        )}
        {usual > 0 && (p.stats.views ?? 0) >= 1.5 * usual && (
          <small className="hit inline-flex items-center gap-0.5 text-xs font-[420] text-success">
            <ArrowUpRight className="size-3.25" />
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
        <>
          {kinds.length > 1 && (
            <Segments
              label="Kind of video"
              choices={{
                '': 'All',
                ...Object.fromEntries(kinds.map((k) => [k, formats[k as keyof typeof formats].all])),
              }}
              value={only}
              choose={setFormat}
            />
          )}
          {rows.length > 1 && cards && (
          <Choice
            className="w-auto max-w-full"
            label="Sort by"
            align="end"
            groups={[
              {
                options: Object.entries(names).map(([value, label]) => ({
                  value,
                  label,
                })),
              },
            ]}
            value={sort}
            choose={setSort}
          />
          )}
        </>
      }
    >
      {(error || data.problem) && !known && (
        <Notice retry={retry}>{error?.message ?? data.problem}</Notice>
      )}
      {!rows.length ? (
        <p className="py-2.5">
          {ig
            ? `Nothing was posted in the last ${lasting(days)}.`
            : `No video was watched in the last ${lasting(days)}.`}
        </p>
      ) : cards ? (
        <ul className={'post-cards grid ' + (waiting ? fading : '')}>
          {shown.map((p) => (
            <li
              key={p.id}
              className="grid grid-cols-1 gap-2.5 py-3 not-first:border-t not-first:border-line"
            >
              {about(p)}
              <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(7.25rem,100%),1fr))] gap-2">
                {keys
                  // What it's sorted by comes first.
                  .toSorted((x, y) => +(y === sort) - +(x === sort))
                  .slice(0, 4)
                  .map((key) => (
                    <div key={key}>
                      <dt className={term + 'truncate'}>{labelOf(key, a)}</dt>
                      <dd className={value}>{amount(statOf(p, key), metrics[key].kind)}</dd>
                    </div>
                  ))}
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <div className={'posts overflow-x-auto ' + (waiting ? fading : '')}>
          <table className={grid}>
            <thead>
              <tr>
                {['at', ...keys].map((key) => (
                  <th
                    key={key}
                    className={cell + first + 'align-bottom'}
                    scope="col"
                    aria-sort={sort === key ? 'descending' : undefined}
                  >
                    <button
                      type="button"
                      className={
                        'min-h-6 gap-0.75 rounded-sm text-xs font-medium hover:text-ink ' +
                        // Long names take two lines, so every column fits.
                        (key === 'at' ? '' : 'text-right wrap-normal ') +
                        (sort === key ? 'text-ink' : 'text-muted')
                      }
                      onClick={() => setSort(key)}
                    >
                      {key === 'at' ? (ig ? 'Post' : 'Video') : labelOf(key, a)}
                      {sort === key && <ArrowDown className="size-3" />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className={line}>
                  <th className={cell + first + 'min-w-57.5'} scope="row">{about(p)}</th>
                  {keys.map((key) => (
                    <td
                      key={key}
                      className={cell + 'whitespace-nowrap'}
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
        <button type="button" className={'quiet ' + below} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
      {data.more && (all || rows.length <= 10) && (
        <small className="flex items-center gap-1.75">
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
    <span className="grid h-12 w-9 flex-none place-items-center overflow-hidden rounded-md bg-soft text-muted">
      {src && broken !== src ? (
        <img
          className="size-full object-cover"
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
