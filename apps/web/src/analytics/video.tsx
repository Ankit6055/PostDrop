import { ChevronLeft, ExternalLink } from '../shared/icons'
import { useState, type ReactNode } from 'react'
import {
  daysIn,
  type Post,
  type VideoStats,
} from '../../../api/src/insights/statistics'
import { reconnect, type Account } from '../accounts/accounts'
import { Segments } from '../shared/page'
import { Chart } from './chart'
import { amount, dayName } from './metrics'
import { below, Notice, Panel, Problem } from './parts'
import { VideoLoading } from './skeleton'
import { useStats } from './stats'
import { fading } from './table'
import { Captions, Comments, Playlists, Words } from './tools'

// Asks Google for one more permission, where the feature that needs it would be.
export function Allow({
  account,
  extra,
  title,
  children,
}: {
  account: Account
  extra: 'manage' | 'revenue'
  title: string
  children: ReactNode
}) {
  const [problem, say] = useState('')
  const [busy, set] = useState(false)
  return (
    <Panel title={title} wide>
      <p>{children}</p>
      <button
        type="button"
        className={'secondary ' + below}
        disabled={busy}
        onClick={() => {
          set(true)
          say('')
          reconnect(account, [extra]).catch((e) => {
            say(e.message)
            set(false)
          })
        }}
      >
        Continue to Google
      </button>
      <span role="alert">{problem}</span>
    </Panel>
  )
}

const clock = (seconds: number) => {
  const s = Math.round(seconds)
  const two = (n: number) => String(n).padStart(2, '0')
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60]
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}
const percent = (n: number) => amount(n, 'percent')

// The moments are named by their place, since a Short has several a second.
function Watching({ moments }: { moments: VideoStats['moments'] }) {
  const [shown, show] = useState('watching')
  const key = shown === 'against' ? 'against' : 'watching'
  const values = moments.map((m) => m[key])
  return (
    <Panel
      title="Who keeps watching"
      wide
      tools={
        moments.length > 0 && (
          <Segments
            label="Show"
            choices={{ watching: 'This video', against: 'Against others' }}
            value={shown}
            choose={show}
          />
        )
      }
    >
      {values.some((v) => v !== null) ? (
        <>
          <Chart
            label={key === 'against' ? 'Compared with others' : 'Still watching'}
            by="moment"
            days={moments.map((_, i) => String(i))}
            values={values}
            marks={[]}
            show={(n) =>
              key === 'against'
                ? percent(n) + ' on YouTube’s scale'
                : percent(n) + ' of views'
            }
            short={percent}
            name={(i) => clock(moments[Number(i)].at)}
          />
          <small>
            {key === 'against'
              ? 'YouTube compares every moment with videos of the same length. 50% is the middle, and higher is better.'
              : 'How many of the views saw each moment. A sharp drop is where people leave. Above 100% means that people watched it again.'}
          </small>
        </>
      ) : (
        <p className="py-2.5">
          YouTube has nothing on this yet. It needs enough views in this period.
        </p>
      )}
    </Panel>
  )
}
function Reach({ reach }: { reach: VideoStats['reach'] }) {
  const [shown, show] = useState('impressions')
  const key = shown === 'rate' ? 'rate' : 'impressions'
  const days = reach.length
    ? daysIn({ from: reach[0].day, to: reach.at(-1)!.day })
    : []
  const found = new Map(reach.map((r) => [r.day, r[key]]))
  return (
    <Panel
      title="How its thumbnail does"
      wide
      tools={
        reach.length > 0 && (
          <Segments
            label="Show"
            choices={{ impressions: 'Times seen', rate: 'Click rate' }}
            value={shown}
            choose={show}
          />
        )
      }
    >
      {reach.length ? (
        <>
          <Chart
            label={key === 'rate' ? 'Click rate' : 'Times seen'}
            days={days}
            values={days.map((day) => found.get(day) ?? null)}
            marks={[]}
            show={(n) =>
              key === 'rate'
                ? percent(n) + ' led to a view'
                : amount(n, undefined, true) + (n === 1 ? ' time' : ' times')
            }
            short={(n) => (key === 'rate' ? percent(n) : amount(n))}
            name={dayName}
          />
          <small>
            Day by day for up to 28 days, as YouTube reports it. Views from the
            Shorts feed don’t need a thumbnail, so they aren’t part of this.
          </small>
        </>
      ) : (
        <p className="py-2.5">
          YouTube only starts counting this once PostDrop asks for it, and the
          first numbers take about two days.
        </p>
      )}
    </Panel>
  )
}

export function Video({
  account: a,
  post,
  days,
  back,
}: {
  account: Account
  post: Post
  days: string
  back: () => void
}) {
  const { data, error, waiting, retry } = useStats<VideoStats>(
    a.id,
    days,
    '/videos/' + encodeURIComponent(post.id),
  )
  const path = `/videos/${a.id}/${encodeURIComponent(post.id)}`
  return (
    <div className={'video grid grid-cols-1 gap-4 ' + (waiting ? fading : '')}>
      <div className="channel-head flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          className="menu -ml-2 flex-none"
          aria-label="Back to the channel"
          autoFocus
          onClick={back}
        >
          <ChevronLeft />
        </button>
        <h2 className="line-clamp-2 min-w-0 wrap-anywhere" dir="auto">
          {post.title.trim() || 'Untitled post'}
        </h2>
        {post.link && (
          <a
            className="menu ml-auto flex-none"
            href={post.link}
            target="_blank"
            rel="noreferrer"
            aria-label="Open on YouTube"
          >
            <ExternalLink />
          </a>
        )}
      </div>
      {!data && error && (
        <div className="card">
          <Problem error={error} account={a} retry={retry} />
        </div>
      )}
      {!data && !error && <VideoLoading />}
      {data && (
        <>
          {error || data.problem ? (
            <Notice retry={retry}>{error?.message ?? data.problem}</Notice>
          ) : (
            data.sample && (
              <Notice>
                Demo · These numbers and comments are made up, and nothing you
                change here is kept.
              </Notice>
            )
          )}
          <Watching moments={data.moments} />
          <Reach reach={data.reach} />
        </>
      )}
      {a.extras?.includes('manage') ? (
        <>
          <Comments path={path} />
          <div className="flex flex-wrap gap-4">
            <Words path={path} />
            <Playlists path={path} />
            <Captions path={path} />
          </div>
        </>
      ) : (
        <Allow account={a} extra="manage" title="Manage your videos from here">
          Reply to comments, change the title, description and tags, add the
          video to a playlist, and add captions. Google has one permission for
          all of it, which also covers deleting videos. PostDrop never does
          that.
        </Allow>
      )}
    </div>
  )
}
