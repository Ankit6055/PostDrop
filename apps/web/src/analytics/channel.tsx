import { ChevronLeft } from '../shared/icons'
import { useState } from 'react'
import {
  began,
  daysIn,
  shift,
  type Days,
  type Latest,
  type Overview,
  type Post,
} from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { Mark } from '../accounts/picture'
import { PlatformIcon } from '../shared/brand'
import { when } from '../shared/page'
import { Bone } from '../shared/skeleton'
import { Crowd, PeopleOf } from './audience'
import { Best } from './best'
import { Daily } from './daily'
import { Now } from './latest'
import {
  labelOf,
  amount,
  dates,
  dayName,
  lasting,
  share,
  type Extra,
} from './metrics'
import { bars, nameOf } from './names'
import {
  Breakdown,
  change,
  figure,
  Figures,
  isOld,
  lostIn,
  Notice,
  Panel,
  Problem,
  Tile,
  tile,
  Trouble,
} from './parts'
import { settled } from './post'
import { PostList } from './posts'
import { recounted } from './recounts'
import { ChannelLoading } from './skeleton'
import { lasts, usePosts, useStats } from './stats'
import { Stories } from './stories'
import { together } from './together'
import { Formats } from './formats'
import { Allow, subscribed, Video } from './video'
import { fading, tiles } from './table'
import { BestTimes } from './times'

export function Channel({
  account: a,
  picture,
  days,
  plan,
  focused,
  back,
}: {
  account: Account
  picture?: string
  days: string
  plan: (time: number) => void
  focused: boolean
  back?: () => void
}) {
  const ig = a.provider === 'instagram'
  const yt = a.provider === 'youtube'
  const { data, error, waiting, retry, period } = useStats<Overview>(
    a.id,
    days,
  )
  const posts = usePosts(a.id, days)
  const latest = useStats<Latest>(a.id, '', '/latest', lasts.now)
  // A post can be in several places here. The focus returns to where it was
  // opened from.
  const [video, show] = useState<{ post: Post; from: string }>()
  const [seen, remember] = useState(video)
  const opened = (from: string) => (seen?.from === from ? seen.post.id : '')
  const open = (from: string) => (post: Post) => show({ post, from })
  if (video)
    return (
      <Video
        account={a}
        post={video.post}
        days={days}
        back={() => {
          remember(video)
          show(undefined)
        }}
      />
    )
  const top = (
    <div className="channel-head flex min-w-0 items-center gap-2.5">
      {back && (
        <button
          type="button"
          className="menu -ml-2 flex-none"
          aria-label="Back to accounts"
          autoFocus={focused}
          onClick={back}
        >
          <ChevronLeft />
        </button>
      )}
      <span className="relative flex-none">
        <Mark label={a.label} picture={picture} />
        <PlatformIcon
          name={a.provider}
          className="absolute -right-1 -bottom-1 size-4"
        />
      </span>
      <div className="grid min-w-0">
        <h2>
          <bdi>{a.label}</bdi>
        </h2>
        {!data && !error && (
          <span className="flex h-[1lh] items-center text-caption">
            <Bone className="w-32" />
          </span>
        )}
        {data && (
          <small>
            {data.rolling
              ? 'Last 24 hours, still updating'
              : dates(data.from, data.to)}
          </small>
        )}
      </div>
    </div>
  )
  // What is new doesn't wait for the rest, which takes longer.
  const now = (
    <Now
      account={a}
      latest={latest}
      brief={data ? !!data.rolling : days === '1'}
      opened={opened('now')}
      open={open('now')}
    />
  )
  if (!data)
    return (
      <div className="grid grid-cols-1 gap-4">
        {top}
        {error ? (
          <div className="card">
            <Problem error={error} account={a} retry={retry} />
          </div>
        ) : (
          <ChannelLoading ig={!yt} brief={days === '1'} />
        )}
        {/* Unless both failed, which is worth saying once. */}
        {(!error || latest.data) && now}
      </div>
    )
  // What is wrong with all of it is said once, at the top.
  const stuck = isOld(data, error)
  const lost = lostIn(data)
  const { totals } = data
  // Beyond that, Instagram has views instead of people.
  const long = ig && daysIn(data).length > 30
  const rate = {
    now: share(totals.interactions?.now, totals.reach?.now),
    before: share(totals.interactions?.before, totals.reach?.before),
  }
  const parts = [
    'likes',
    'comments',
    'saves',
    'shares',
    'reposts',
    'replies',
  ].filter((key) => totals[key])
  const activity = ['visits', 'clicks', 'taps', 'engagers'].filter(
    (key) => totals[key] && totals[key].now !== null,
  )
  const earned = ['ads', 'monetized', 'cpm']
    .filter((key) => totals[key]?.now != null)
    .map((key) => ({ key, total: totals[key] }))
  const list = posts.data
    ? together(
        posts.list,
        latest.data?.posts ?? [],
        began(posts.data, posts.data.at),
        (latest.data?.at ?? 0) >= posts.data.at,
      )
    : []
  // Views of somebody else's post include ads, so they can't be compared.
  const own = list.filter((p) => !p.by)
  // Two days in, a post has had most of the views it gets at first.
  const steady = own.filter(settled)
  // The two can be about other periods while one of them is missing.
  const among =
    posts.data && posts.period !== period
      ? `These are from the last ${lasting(posts.period)}.`
      : posts.beyond
        ? `These are from your ${amount(list.length, undefined, true)} newest posts of this period.`
        : // YouTube only tells about the most watched ones. Instagram's have all
          // come.
          yt && posts.data?.more
          ? 'These are from the videos listed below.'
          : ''
  // A new account has none of it, which one line says better than eight cards.
  const quiet =
    !data.problem &&
    ![data.sources, data.ages, data.genders, data.countries].some(
      (list) => list?.length,
    ) &&
    !Object.values(data.daily).some((list) => list.some((v) => v)) &&
    !parts.some((key) => totals[key].now) &&
    // Without daily numbers, only the total tells.
    !(data.rolling && totals.views?.now)
  return (
    <div className={'grid grid-cols-1 gap-4 ' + (waiting ? fading : '')}>
      {top}
      <Trouble
        account={a}
        data={data}
        error={error}
        days={days}
        // Until it fails, the chosen one is on its way.
        period={error ? period : days}
        retry={() => {
          retry()
          posts.retry()
        }}
      />
      {data.sample && !error && (
        <Notice>Demo · These numbers are made up.</Notice>
      )}
      <h2 className="mt-2 -mb-1">
        {`Last ${lasting(period)}`}{' '}
        <small className="font-[420]">
          {data.rolling ? 'Still updating' : dates(data.from, data.to)}
        </small>
      </h2>
      {data.without && (
        <Notice>
          Instagram sent no totals for{' '}
          {new Intl.ListFormat('en').format(
            data.without.map(({ from, to }) => dates(from, to)),
          )}
          , so the ones here leave those days out. It has none from before an
          account became a professional one.
        </Notice>
      )}
      <div className={tiles}>
        <div className={tile}>
          <small>{yt ? 'Subscribers' : 'Followers'}</small>
          <b className={figure} title={amount(data.followers, undefined, !yt)}>
            {amount(data.followers)}
          </b>
          {data.hidden && (
            <small className={'change ' + change}>Hidden from others</small>
          )}
          {totals.gained?.now != null && (
            <small className={'change ' + change}>
              {amount(totals.gained.now)} joined
              {totals.lost?.now != null && `, ${amount(totals.lost.now)} left`}
            </small>
          )}
        </div>
        <Tile account={a} metric="views" total={totals.views}>
          {(totals.everywhere?.now ?? 0) > (totals.views?.now ?? 0) && (
            <small className={'change ' + change}>
              {amount(totals.everywhere.now)} with ads and Facebook
            </small>
          )}
        </Tile>
        {!yt ? (
          <>
            <Tile account={a} metric="reach" total={totals.reach}>
              {long && totals.reach?.now == null && (
                <small className={'change ' + change}>
                  Instagram counts people for up to 30 days
                </small>
              )}
              {totals.viewers?.now != null && (
                <small className={'change ' + change}>
                  {amount(totals.viewers.now)}{' '}
                  {totals.viewers.now === 1 ? 'viewer' : 'viewers'}
                </small>
              )}
            </Tile>
            <Tile
              account={a}
              metric="interactions"
              total={totals.interactions}
            />
            <Tile account={a} metric="rate" total={rate}>
              {rate.now === null && (
                <small className={'change ' + change}>Needs reach to work it out</small>
              )}
            </Tile>
          </>
        ) : (
          <>
            <Tile account={a} metric="engaged" total={totals.engaged} />
            <Tile account={a} metric="minutes" total={totals.minutes} />
            <Tile account={a} metric="watched" total={totals.watched} />
            <Tile account={a} metric="percent" total={totals.percent} />
            {totals.revenue && (
              <Tile account={a} metric="revenue" total={totals.revenue}>
                {totals.revenue.now === null && !lost('totals') && (
                  <small className={'change ' + change}>
                    Only for channels that earn on YouTube
                  </small>
                )}
              </Tile>
            )}
          </>
        )}
      </div>
      {quiet && (
        <p className="card px-5 py-7 text-center">
          Nothing to show for the last {lasting(period)} yet. New numbers can
          take up to {yt ? 'three' : 'two'} days to arrive.
        </p>
      )}
      <div className="flex flex-wrap gap-4" hidden={quiet}>
        {data.rolling ? null : ig ? (
          <Lately
            account={a}
            data={data}
            days={error ? period : days}
            posts={list}
          />
        ) : (
          <Daily account={a} data={data} posts={list} lost={lost('daily')} />
        )}
        <Best
          account={a}
          posts={own}
          among={among}
          opened={seen?.from ?? ''}
          open={(post, key) => show({ post, from: key })}
        />
        {a.provider === 'linkedin' ? null : long ? (
          <Panel title="Views by followers and others">
            <Breakdown
              whole
              rows={bars(data.subscribed, (key) => nameOf('sources', key))}
              none="Instagram shows this for up to 30 days. Choose a shorter period."
              // Without a problem, the days are the likely reason.
              lost={data.problem && lost('subscribed')}
            />
          </Panel>
        ) : (
          <Panel title={ig ? 'Who you reached' : 'How people found you'}>
            <Breakdown
              whole={ig}
              rows={bars(data.sources, (key) => nameOf('sources', key))}
              lost={lost('sources')}
            />
          </Panel>
        )}
        {ig && (
          <Panel title="Where your views come from">
            <Breakdown
              whole
              rows={bars(data.places, (key) => nameOf('places', key))}
              lost={lost('places')}
            />
          </Panel>
        )}
        {!!data.interactors?.length && (
          <Panel title="Who interacted">
            <Breakdown
              whole
              rows={bars(data.interactors, (key) => nameOf('sources', key))}
            />
          </Panel>
        )}
        {!!data.interacted?.length && (
          <Panel title="What people interacted with">
            <Breakdown
              whole
              rows={bars(data.interacted, (key) => nameOf('places', key))}
            />
          </Panel>
        )}
        {yt && (
          <>
            <Formats
              account={a}
              formats={data.formats ?? []}
              lost={lost('formats')}
            />
            <Panel title="What people searched for">
              <Breakdown
                rows={bars(data.searches)}
                none="YouTube shows this once enough people find you by searching."
                lost={lost('searches')}
              />
            </Panel>
            <Panel title="Subscribed or not">
              <Breakdown
                whole
                rows={bars(data.subscribed, subscribed)}
                lost={lost('subscribed')}
              />
            </Panel>
            <Panel title="What they watched on">
              <Breakdown
                whole
                rows={bars(data.devices, (key) => nameOf('devices', key))}
                lost={lost('devices')}
              />
            </Panel>
          </>
        )}
        <Panel title="Interactions">
          <Breakdown
            rows={parts
              .filter((key) => totals[key].now !== null)
              .map((key) => ({
                key,
                label: labelOf(key, a),
                value: totals[key].now!,
                text: amount(totals[key].now),
              }))}
          />
        </Panel>
        {activity.length > 0 && (
          <Panel title="On your profile">
            <Figures
              account={a}
              rows={activity.map((key) => ({ key, total: totals[key] }))}
            />
          </Panel>
        )}
        {earned.length > 0 && (
          <Panel title="Where the money comes from">
            <Figures account={a} rows={earned} />
            <small>
              YouTube’s estimates, in US dollars. The last one is what
              advertisers paid for 1,000 plays with an ad, before YouTube’s
              share.
            </small>
          </Panel>
        )}
        {/* Most channels have none of these, which isn't worth two panels. */}
        {!!data.sites?.length && (
          <Panel title="Which sites sent people">
            <Breakdown rows={bars(data.sites)} />
          </Panel>
        )}
        {!!data.services?.length && (
          <Panel title="Where people shared it">
            <Breakdown
              rows={bars(data.services, (key) => nameOf('services', key))}
            />
          </Panel>
        )}
        {data.rolling ? null : ig ? (
          <>
            <BestTimes
              posts={posts.data && steady}
              among={among}
              failed={!!posts.error}
              plan={plan}
            />
            <Crowd account={a} followers={data.followers} />
          </>
        ) : !yt ? null : (
          <Panel title="Who watches" wide>
            {data.ages?.length || data.genders?.length || data.countries?.length ? (
              <PeopleOf people={data} counted />
            ) : (
              <p className="py-2.5">
                {['ages', 'genders', 'countries'].map(lost).find(Boolean) ||
                  'YouTube shows this once enough people have watched.'}
              </p>
            )}
          </Panel>
        )}
      </div>
      <PostList
        account={a}
        posts={posts}
        list={list}
        days={days}
        known={stuck}
        opened={opened('list')}
        open={open('list')}
      />
      {/* The period comes first, then this moment. */}
      {now}
      {ig && <Stories account={a} known={stuck} />}
      {yt && !a.extras?.includes('revenue') && (
        <Allow account={a} extra="revenue" title="See your estimated revenue">
          For channels that earn on YouTube. Google asks you to let PostDrop
          view your revenue reports, which nothing else here needs.
        </Allow>
      )}
      <small>
        {ig
          ? 'Numbers from Instagram. PostDrop works out the engagement rate, which is interactions by reach' +
            (data.rolling ? '.' : ', and the comparisons and best times.')
          : !yt
          ? 'Numbers from LinkedIn, for everything on your profile. PostDrop works out the engagement rate, which is interactions by people reached, and the comparisons.'
          : 'Numbers from YouTube Analytics, which takes up to three days to count a day, and from YouTube’s own counters for what is newer. A view counts as soon as a video starts, an engaged view once somebody keeps watching.'}{' '}
        {ig &&
          period === '90' &&
          'Instagram keeps them for 90 days, so there’s no earlier period to compare with. '}
        {/* From the first day of the period before this one, if it has one. */}
        {recounted(
          a.provider,
          {
            from:
              data.rolling || (ig && period === '90')
                ? data.from
                : shift(data.from, -daysIn(data).length),
            to: data.to,
          },
          dayName,
        ).map((text) => text + ' ')}
        {data.rolling
          ? 'Instagram can take up to two days to count everything, so these can still go up.'
          : a.provider === 'linkedin'
          ? 'The latest days can still change.'
          : 'Days follow Pacific time, and the latest can still change.'}{' '}
        Updated {when(data.at)}.
      </small>
    </div>
  )
}

// Day by day on Instagram, which has the views of each day only if they're asked
// for one by one. They come first once they're there.
function Lately({
  account: a,
  data,
  days,
  posts,
}: {
  account: Account
  data: Overview & Extra
  days: string
  posts: Post[]
}) {
  const apart = useStats<Days>(a.id, days, '/days')
  // Another period's days would be drawn on the wrong dates.
  const mine =
    apart.data?.from === data.from && apart.data.to === data.to
      ? apart.data
      : undefined
  const some = Object.fromEntries(
    Object.entries(mine?.daily ?? {}).filter(([, list]) =>
      list.some((n) => n !== null),
    ),
  )
  const { views, interactions, ...rest } = some
  return (
    <Daily
      account={a}
      data={{
        ...data,
        daily: {
          ...(views && { views }),
          ...data.daily,
          ...(interactions && { interactions }),
          ...rest,
        },
      }}
      posts={posts}
      pending={!apart.data && !apart.error}
      lost={lostIn(data)('daily')}
    >
      {mine?.left ? (
        <small>Still gathering the views of {mine.left} earlier days…</small>
      ) : (
        (apart.error || apart.data?.problem) && (
          <small>
            Views and interactions of some days couldn’t be read just now.
            PostDrop tries again in a few minutes.
          </small>
        )
      )}
    </Daily>
  )
}
