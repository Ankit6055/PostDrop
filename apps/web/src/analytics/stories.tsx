import { useState } from 'react'
import type {
  Post,
  Stories as Answer,
} from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { when } from '../shared/page'
import { ago } from './metrics'
import { below, Figures, Panel, Problem, Trouble } from './parts'
import { Thumb } from './post'
import { lasts, useStats } from './stats'

const keys = [
  'views',
  'reach',
  'replies',
  'shares',
  'visits',
  'clicks',
  'gained',
  'forward',
  'back',
  'next',
  'exits',
]
function Story({
  account: a,
  story: p,
  over,
}: {
  account: Account
  story: Post
  over?: boolean
}) {
  const rows = keys
    .filter((key) => p.stats[key] != null)
    .map((key) => ({ key, total: { now: p.stats[key], before: null } }))
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3.5 gap-y-2.5 py-3.5 not-first:border-t not-first:border-line first:pt-0 last:pb-0">
      <Thumb src={p.image} />
      <div className="grid min-w-0 grid-cols-1 gap-2">
        <small title={when(p.at)}>
          {p.link ? (
            <a
              className="link font-[480]"
              href={p.link}
              target="_blank"
              rel="noreferrer"
            >
              Posted {ago(p.at)}
            </a>
          ) : (
            `Posted ${ago(p.at)}`
          )}
        </small>
        {rows.length ? (
          <Figures account={a} rows={rows} />
        ) : (
          <p>
            {p.stats.views !== undefined
              ? 'Instagram didn’t send its numbers.'
              : over
                ? 'Fewer than five people had seen it when PostDrop last looked.'
                : 'Instagram shows numbers once at least five people have seen it.'}
          </p>
        )}
      </div>
    </li>
  )
}
// Stories are only there for a day, and so are their numbers on Instagram.
// PostDrop keeps the last ones it read.
export function Stories({
  account: a,
  known,
}: {
  account: Account
  // Whether the page already says that something went wrong.
  known: boolean
}) {
  const { data, error, retry } = useStats<Answer>(
    a.id,
    '',
    '/stories',
    lasts.one,
  )
  const [all, show] = useState(false)
  if (!data)
    return error && !known ? (
      <Panel title="Stories" wide>
        <Problem error={error} account={a} retry={retry} />
      </Panel>
    ) : null
  const { posts, earlier } = data
  // Many never post one, which isn't worth a panel.
  if (!posts.length && !earlier.length) return null
  return (
    <Panel title={posts.length ? 'Stories that are up now' : 'Stories'} wide>
      {!known && (
        <Trouble account={a} data={data} error={error} retry={retry} />
      )}
      {posts.length > 0 ? (
        <ul className="stories grid grid-cols-1">
          {posts.map((p) => (
            <Story key={p.id} account={a} story={p} />
          ))}
        </ul>
      ) : (
        <p>None are up right now.</p>
      )}
      {data.all && (
        <small>
          These are the newest {posts.length} of {data.all}.
        </small>
      )}
      {earlier.length > 0 && (
        <button
          type="button"
          className={'quiet ' + below}
          aria-expanded={all}
          onClick={() => show(!all)}
        >
          {all
            ? 'Hide earlier stories'
            : earlier.length === 1
              ? 'Show an earlier story'
              : `Show ${earlier.length} earlier stories`}
        </button>
      )}
      {all && earlier.length > 0 && (
        <ul className="earlier grid grid-cols-1">
          {earlier.map((p) => (
            <Story key={p.id} account={a} story={p} over />
          ))}
        </ul>
      )}
      <small>
        Instagram forgets a story’s numbers after a day. PostDrop reads them
        every few hours and keeps the last ones for three weeks.
      </small>
    </Panel>
  )
}
