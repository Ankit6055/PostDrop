import { ArrowDown, ArrowUpRight, Download } from '../shared/icons'
import { useState } from 'react'
import type { Post } from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { Choice } from '../shared/choice'
import { median } from '../shared/dates'
import { Segments, useNarrow, when } from '../shared/page'
import {
  metrics,
  labelOf,
  decimal,
  amount,
  dates,
  lasting,
  share,
} from './metrics'
import { below, Panel, Problem, Trouble } from './parts'
import { formats, kindOf, later, settled, Thumb, titleOf } from './post'
import { Loading } from '../shared/skeleton'
import type { usePosts } from './stats'
import { sheet } from './sheet'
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
  linkedin: ['views', 'plays', 'likes', 'comments', 'shares'],
}
const statOf = (p: Post, key: string) =>
  key === 'at'
    ? p.at
    : key === 'rate'
      ? share(p.stats.interactions, p.stats.reach)
      : (p.stats[key] ?? null)
export function PostList({
  account: a,
  posts: { data, error, waiting, retry, beyond, period },
  list,
  days,
  known,
  opened,
  open,
}: {
  account: Account
  posts: ReturnType<typeof usePosts>
  // The posts, with their newest numbers.
  list: Post[]
  days: string
  // Whether the page already says that something went wrong.
  known: boolean
  // The video that was looked at last, which the focus returns to.
  opened?: string
  open: (video: Post) => void
}) {
  // Eight columns don't fit.
  const cards = useNarrow()
  // YouTube lists the videos that were watched, the others what was posted.
  const ig = a.provider !== 'youtube'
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
  // Views of somebody else's post include ads, so they can't be compared.
  const seen = list
    .filter((p) => settled(p) && !p.by)
    .map((p) => p.stats.views)
    .filter((v): v is number => v !== null)
  // Comparing with a handful says little, and YouTube doesn't allow it.
  const usual = ig && seen.length >= enough ? median(seen) : 0
  const kinds = Object.keys(formats).filter((key) =>
    list.some((p) => p.format === key),
  )
  // Another period may not have the kind that was chosen.
  const only = kinds.length > 1 && kinds.includes(format) ? format : ''
  // YouTube takes days to say which kind a new one is.
  const unsorted = only ? list.filter((p) => p.waiting).length : 0
  // Posts without the number go last.
  const rows = list
    .filter((p) => !only || p.format === only)
    .sort((x, y) => (statOf(y, sort) ?? -1) - (statOf(x, sort) ?? -1))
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
            {titleOf(p)}
          </a>
        ) : (
          <b className="line-clamp-2" dir="auto">
            {titleOf(p)}</b>
        )}
        <small className="text-xs font-[420]">
          {[when(p.at), ...kindOf(p), p.waiting && later]
            .filter(Boolean)
            .join(' · ')}
        </small>
        <button
          type="button"
          className="link tap mt-0.5 text-caption"
          aria-label={'Details of ' + titleOf(p)}
          autoFocus={opened === p.id}
          onClick={() => open(p)}
        >
          Details
        </button>
        {usual > 0 && !p.by && (p.stats.views ?? 0) >= 1.5 * usual && (
          <small className="hit inline-flex items-center gap-0.5 text-xs font-[420] text-success">
            <ArrowUpRight className="size-3.25" />
            {decimal.format(p.stats.views! / usual)}× your usual {labelOf('views', a).toLowerCase()}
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
          {rows.length > 0 && (
            <button
              type="button"
              className="secondary"
              onClick={() => sheet(a, rows, keys, statOf)}
            >
              <Download />
              Download
            </button>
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
      {!known && (
        <Trouble
          account={a}
          data={data}
          error={error}
          days={days}
          period={error ? period : days}
          retry={retry}
        />
      )}
      <small className="-mt-2">
        {a.provider === 'linkedin'
          ? `What PostDrop published since ${dates(data.from, data.from)}, with what each post has had in all. LinkedIn doesn’t let apps see your other posts.`
          : ig
          ? `Everything ${data.rolling ? 'from the last 24 hours' : `since ${dates(data.from, data.from)}, up to now`}, with what each post has had in all.`
          : `${dates(data.from, data.to)} from YouTube’s reports. Videos from this period, and any since, have their views, likes and comments up to now.`}
      </small>
      {unsorted > 0 && (
        <p>
          {unsorted === 1 ? 'One new video isn’t' : `${unsorted} new videos aren’t`}{' '}
          here, since YouTube hasn’t said which kind {unsorted === 1 ? 'it is' : 'they are'}{' '}
          yet. Choose All to see {unsorted === 1 ? 'it' : 'them'}.
        </p>
      )}
      {!rows.length ? (
        <p className="py-2.5">
          {ig
            ? `Nothing was posted ${a.provider === 'linkedin' ? 'with PostDrop ' : ''}in the last ${lasting(period)}.`
            : `No video was watched in the last ${lasting(period)}.`}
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
      {(all || rows.length <= 10) &&
        (beyond ? (
          <button
            type="button"
            className={'secondary ' + below}
            aria-disabled={beyond.busy}
            onClick={() => beyond.busy || beyond.load()}
          >
            {beyond.busy ? 'Loading older posts…' : 'Load older posts'}
          </button>
        ) : (
          data.more &&
          !ig && (
            <small>
              These are the most watched and the newest videos. There are more in
              this period.
            </small>
          )
        ))}
      <span role="alert">{beyond?.error?.message}</span>
    </Panel>
  )
}
