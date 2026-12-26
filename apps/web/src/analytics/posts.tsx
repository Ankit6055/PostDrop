import { ArrowDown, ArrowUpRight, Film } from 'lucide-react'
import { useState } from 'react'
import type { Post, Posts } from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { median } from '../shared/dates'
import { useNarrow, when } from '../shared/page'
import { metrics, labelOf, decimal, amount, share } from './metrics'
import { Problem, Notice, Panel } from './parts'
import { useStats } from './stats'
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
export function PostList({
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
