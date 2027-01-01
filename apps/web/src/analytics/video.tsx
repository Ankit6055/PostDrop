import { ChevronLeft, ExternalLink } from '../shared/icons'
import { useState, type ReactNode } from 'react'
import {
  daysIn,
  type Detail,
  type Post,
} from '../../../api/src/insights/statistics'
import { reconnect, type Account } from '../accounts/accounts'
import { platformName } from '../compose/draft'
import { Segments, when } from '../shared/page'
import { Chart } from './chart'
import { Daily } from './daily'
import { Growth } from './growth'
import { amount, dates, dayName, share, type Extra } from './metrics'
import { bars, countryName, nameOf } from './names'
import {
  below,
  Breakdown,
  Figures,
  Fresh,
  lostIn,
  Notice,
  Panel,
  Problem,
  Trouble,
} from './parts'
import { kindOf, titleOf } from './post'
import { recounted } from './recounts'
import { VideoLoading } from './skeleton'
import { lasts, useStats } from './stats'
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
function Watching({
  moments,
  lost,
}: {
  moments: NonNullable<Detail['moments']>
  lost: string
}) {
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
          {lost ||
            'YouTube has nothing on this yet. It needs enough views in this period.'}
        </p>
      )}
    </Panel>
  )
}
function Reach({
  reach,
  counting,
}: {
  reach: NonNullable<Detail['reach']>
  counting?: boolean
}) {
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
          {counting
            ? 'YouTube only starts counting this once PostDrop asks for it, and the first numbers take about two days.'
            : 'YouTube hasn’t started counting this for PostDrop yet. Nothing is missing on your side, and PostDrop keeps asking.'}
        </p>
      )}
    </Panel>
  )
}

const plain = (stats: Detail['now'], keys: string[]) =>
  keys
    .filter((key) => stats[key] != null)
    .map((key) => ({ key, total: { now: stats[key], before: null } }))

// What a post has at this moment.
function Totals({
  account: a,
  data,
}: {
  account: Account
  data: Detail & Extra
}) {
  const { now } = data
  const ig = a.provider !== 'youtube'
  // Only worth a mention where it's more than without them.
  const beyond = Object.entries({
    everywhere: 'views',
    everyone: 'viewers',
    liked: 'likes',
    commented: 'comments',
  })
    .filter(([all, own]) => (now[all] ?? 0) > (now[own] ?? 0))
    .map(([all]) => all)
  return (
    <Panel
      title={ig ? 'Since it was posted' : 'Right now'}
      wide
      tools={<Fresh at={data.at} account={a.id} />}
    >
      <Figures
        account={a}
        rows={plain({ ...now, rate: share(now.interactions, now.reach) }, [
          'watching',
          'views',
          'viewers',
          'plays',
          'reach',
          'rate',
          'likes',
          'comments',
          'saves',
          'shares',
          'sends',
          'reposts',
          'watched',
          'minutes',
          'skipped',
          'gained',
          'visits',
          ...beyond,
          'facebook',
        ])}
      />
      <small>
        {data.post.by
          ? `This is @${data.post.by}’s post, which you’re a collaborator on. Instagram only gives its counts, and its views include ads.`
          : a.provider === 'linkedin'
          ? 'Straight from LinkedIn, which can take a while to count some of it.'
          : ig
          ? 'Straight from Instagram, which can take up to two days to count some of it. Skipped early means that people left in the first three seconds.'
          : 'Straight from YouTube’s counters, for all the time since it was posted.'}
        {!data.problem &&
          lostIn(data)('now') &&
          ` ${platformName[a.provider]} didn’t send all of it just now.`}
      </small>
    </Panel>
  )
}
// What YouTube's reports say, which are days behind its counters.
function Reports({
  account: a,
  data,
}: {
  account: Account
  data: Detail & Extra
}) {
  const lost = lostIn(data)
  if (!data.stats)
    return (
      <Panel title="From YouTube’s reports" wide>
        <p className="py-2.5">
          {lost('stats') ||
            (data.post.waiting
              ? 'YouTube takes two to three days to report watch time, where viewers came from and how long they stayed. All of that will show up here by itself.'
              : 'YouTube has nothing to report for this period. Choose a longer one, or come back once more people have watched it.')}
        </p>
      </Panel>
    )
  return (
    <>
      <Panel title="From YouTube’s reports" wide>
        <Figures
          account={a}
          rows={plain(data.stats, [
            'views',
            'engaged',
            'minutes',
            'watched',
            'percent',
            'likes',
            'comments',
            'shares',
            'gained',
            'lost',
            'average',
            'peak',
            'revenue',
          ])}
        />
        <small>
          {dates(data.from, data.to)}. YouTube’s reports take two to three days,
          so its counters above are ahead of them.
          {recounted('youtube', data, dayName).map((text) => ' ' + text)}
        </small>
      </Panel>
      {data.moments && (
        <Watching moments={data.moments} lost={lost('moments')} />
      )}
      <Daily
        account={a}
        data={{ from: data.from, to: data.to, daily: data.daily ?? {} }}
        posts={[]}
        lost={lost('daily')}
      />
      <div className="flex flex-wrap gap-4">
        <Panel title="How people found it">
          <Breakdown
            rows={bars(data.sources, (key) => nameOf('sources', key))}
            lost={lost('sources')}
          />
        </Panel>
        <Panel title="What people searched for">
          <Breakdown
            rows={bars(data.searches)}
            none="YouTube shows this once enough people find it by searching."
            lost={lost('searches')}
          />
        </Panel>
        <Panel title="Where viewers live">
          <Breakdown
            rows={bars(data.countries, countryName)}
            lost={lost('countries')}
          />
        </Panel>
        {!!data.cities?.length && (
          <Panel title="Their cities">
            <Breakdown rows={bars(data.cities)} />
          </Panel>
        )}
        <Panel title="What they watched on">
          <Breakdown
            whole
            rows={bars(data.devices, (key) => nameOf('devices', key))}
            lost={lost('devices')}
          />
        </Panel>
        <Panel title="Subscribed or not">
          <Breakdown
            whole
            rows={bars(data.subscribed, subscribed)}
            lost={lost('subscribed')}
          />
        </Panel>
      </div>
      {data.reach && <Reach reach={data.reach} counting={data.counting} />}
    </>
  )
}
export const subscribed = (key: string) =>
  key === 'SUBSCRIBED' ? 'Subscribers' : 'Not subscribed'

export function Video({
  account: a,
  post: chosen,
  days,
  back,
}: {
  account: Account
  post: Post
  days: string
  back: () => void
}) {
  const ig = a.provider !== 'youtube'
  // What an Instagram post has is never about a period.
  const asked = a.provider === 'instagram' ? '' : days
  const { data, error, waiting, retry, period } = useStats<Detail>(
    a.id,
    asked,
    '/posts/' + encodeURIComponent(chosen.id),
    lasts.one,
  )
  // What was chosen in a list may have changed since, such as a stream that is
  // over.
  const post = data
    ? { ...chosen, state: undefined, waiting: undefined, ...data.post }
    : chosen
  const path = `/videos/${a.id}/${encodeURIComponent(post.id)}`
  return (
    <div className={'video grid grid-cols-1 gap-4 ' + (waiting ? fading : '')}>
      <div className="channel-head flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          className="menu -ml-2 flex-none"
          aria-label={ig ? 'Back to the account' : 'Back to the channel'}
          autoFocus
          onClick={back}
        >
          <ChevronLeft />
        </button>
        <div className="grid min-w-0">
          <h2 className="line-clamp-2 min-w-0 wrap-anywhere" dir="auto">
            {titleOf(post)}
          </h2>
          <small>{[when(post.at), ...kindOf(post)].join(' · ')}</small>
        </div>
        {post.link && (
          <a
            className="menu ml-auto flex-none"
            href={post.link}
            target="_blank"
            rel="noreferrer"
            aria-label={'Open on ' + platformName[a.provider]}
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
          <Trouble
            account={a}
            data={data}
            error={error}
            days={asked}
            period={error ? period : asked}
            retry={retry}
          />
          {data.sample && !error && (
            <Notice>
              {ig
                ? 'Demo · These numbers are made up.'
                : 'Demo · These numbers and comments are made up, and nothing you change here is kept.'}
            </Notice>
          )}
          <Totals account={a} data={data} />
          {a.provider === 'linkedin' ? (
            <Daily account={a} data={{ ...data, daily: data.daily ?? {} }} posts={[]} lost={lostIn(data)('daily')} />
          ) : (
            <Growth account={a} data={data} />
          )}
          {!ig && <Reports account={a} data={data} />}
        </>
      )}
      {!ig &&
        (a.extras?.includes('manage') ? (
          <>
            <Comments path={path} />
            <div className="flex flex-wrap gap-4">
              <Words path={path} />
              <Playlists path={path} />
              <Captions path={path} />
            </div>
          </>
        ) : (
          <Allow
            account={a}
            extra="manage"
            title="Manage your videos from here"
          >
            Reply to comments, change the title, description and tags, add the
            video to a playlist, and add captions. Google has one permission for
            all of it, which also covers deleting videos. PostDrop never does
            that.
          </Allow>
        ))}
    </div>
  )
}
