import { ChevronLeft } from '../shared/icons'
import { useState } from 'react'
import type { Overview, Post, Posts } from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { Mark } from '../accounts/picture'
import { PlatformIcon } from '../shared/brand'
import { Bars, type Bar } from './chart'
import { calendar, when } from '../shared/page'
import { Bone } from '../shared/skeleton'
import { Daily } from './daily'
import { metrics, amount, date, lasting, share } from './metrics'
import { change, figure, Notice, Panel, Problem, Tile, tile } from './parts'
import { PostList } from './posts'
import { ChannelLoading } from './skeleton'
import { useStats } from './stats'
import { Formats } from './formats'
import { Allow, Video } from './video'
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
  const { data, error, waiting, retry } = useStats<Overview>(a.id, days)
  const posts = useStats<Posts>(a.id, days, '/posts')
  const [video, open] = useState<Post>()
  const [opened, remember] = useState('')
  if (video)
    return (
      <Video
        account={a}
        post={video}
        days={days}
        back={() => {
          remember(video.id)
          open(undefined)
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
              : new Intl.DateTimeFormat(undefined, {
                  calendar,
                  dateStyle: 'medium',
                }).formatRange(date(data.from), date(data.to))}
          </small>
        )}
      </div>
    </div>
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
          <ChannelLoading ig={ig} brief={days === '1'} />
        )}
      </div>
    )
  const stuck = error
    ? `The last ${lasting(days)} couldn’t be loaded. ${error.message}`
    : data.problem && `Showing numbers from ${when(data.at)}. ${data.problem}`
  const { totals } = data
  const rate = {
    now: share(totals.interactions?.now, totals.reach?.now),
    before: share(totals.interactions?.before, totals.reach?.before),
  }
  const parts = (['likes', 'comments', 'saves', 'shares'] as const).filter(
    (key) => totals[key],
  )
  // A new account has none of it, which one line says better than eight cards.
  const quiet =
    ![data.sources, data.ages, data.genders, data.countries].some(
      (list) => list.length,
    ) &&
    !Object.values(data.daily).some((list) => list.some((v) => v)) &&
    !parts.some((key) => totals[key].now) &&
    // Without daily numbers, only the total tells.
    !(data.rolling && totals.views?.now)
  return (
    <div className={'grid grid-cols-1 gap-4 ' + (waiting ? fading : '')}>
      {top}
      {stuck ? (
        <Notice
          retry={() => {
            retry()
            posts.retry()
          }}
        >
          {stuck}
        </Notice>
      ) : (
        data.sample && <Notice>Demo · These numbers are made up.</Notice>
      )}
      <div className={tiles}>
        <div className={tile}>
          <small>{ig ? 'Followers' : 'Subscribers'}</small>
          <b className={figure} title={amount(data.followers, undefined, true)}>
            {amount(data.followers)}
          </b>
          {totals.gained?.now != null && (
            <small className={'change ' + change}>
              {amount(totals.gained.now)} joined
              {totals.lost?.now != null && `, ${amount(totals.lost.now)} left`}
            </small>
          )}
        </div>
        <Tile account={a} metric="views" total={totals.views} />
        {ig ? (
          <>
            <Tile account={a} metric="reach" total={totals.reach}>
              {totals.reach?.now == null && (
                <small className={'change ' + change}>
                  Instagram counts people for up to 30 days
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
                {totals.revenue.now === null && (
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
          Nothing to show for this period yet. New numbers can take up to three
          days to arrive.
        </p>
      )}
      <div className="flex flex-wrap gap-4" hidden={quiet}>
        {!data.rolling && (
          <Daily account={a} data={data} posts={posts.data?.posts ?? []} />
        )}
        <Panel title={ig ? 'Who you reached' : 'How people found you'}>
          <Breakdown
            whole={ig}
            rows={data.sources.map((s) => ({
              ...s,
              label: sourceName(s.key),
              text: amount(s.value),
            }))}
            none={
              ig && days === '90'
                ? 'Instagram shows this for up to 30 days. Choose a shorter period.'
                : undefined
            }
          />
        </Panel>
        {!ig && (
          <>
            <Formats account={a} formats={data.formats ?? []} />
            <Panel title="What people searched for">
              <Breakdown
                rows={(data.searches ?? []).map((x) => ({
                  ...x,
                  label: x.key,
                  text: amount(x.value),
                }))}
                none="YouTube shows this once enough people find you by searching."
              />
            </Panel>
            <Panel title="Subscribed or not">
              <Breakdown
                whole
                rows={(data.subscribed ?? []).map((x) => ({
                  ...x,
                  label:
                    x.key === 'SUBSCRIBED' ? 'Subscribers' : 'Not subscribed',
                  text: amount(x.value),
                }))}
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
                label: metrics[key].label,
                value: totals[key].now!,
                text: amount(totals[key].now),
              }))}
          />
        </Panel>
        {ig && !data.rolling && (
          <BestTimes
            posts={posts.data?.posts}
            failed={!!posts.error}
            plan={plan}
          />
        )}
        {!data.rolling && (
          <>
            <Panel title="Age">
              <Breakdown
                rows={data.ages.map((x) => ({
                  ...x,
                  label: x.key,
                  text: amount(x.value, 'percent'),
                }))}
                none={ig ? small : undefined}
              />
            </Panel>
            <Panel title="Gender">
              <Breakdown
                whole
                rows={data.genders.map((x) => ({
                  ...x,
                  label:
                    { female: 'Women', male: 'Men' }[x.key] ?? 'Not specified',
                  text: amount(x.value, 'percent'),
                }))}
                none={ig ? small : undefined}
              />
            </Panel>
            <Panel title={ig ? 'Where followers live' : 'Where viewers live'}>
              <Breakdown
                rows={data.countries.map((x) => ({
                  ...x,
                  label: countryName(x.key),
                  text: amount(x.value),
                }))}
                none={ig ? small : undefined}
              />
            </Panel>
          </>
        )}
      </div>
      <PostList
        account={a}
        posts={posts}
        days={days}
        known={!!stuck}
        opened={opened}
        open={open}
      />
      {!ig && !a.extras?.includes('revenue') && (
        <Allow account={a} extra="revenue" title="See your estimated revenue">
          For channels that earn on YouTube. Google asks you to let PostDrop
          view your revenue reports, which nothing else here needs.
        </Allow>
      )}
      <small>
        {ig
          ? 'Numbers from Instagram. PostDrop works out ' +
            (data.rolling
              ? 'the engagement rate from them.'
              : 'the engagement rate, comparisons and best times from them.')
          : 'Numbers from YouTube Analytics, which takes up to three days to count a day. A view counts as soon as a video starts, an engaged view once somebody keeps watching.'}{' '}
        {ig &&
          days === '90' &&
          'Instagram keeps them for 90 days, so there’s no earlier period to compare with. '}
        {data.rolling
          ? 'Instagram can take up to two days to count everything, so these can still go up. '
          : 'Days follow Pacific time, and the latest can still change. '}
        Updated{' '}
        {when(data.at)}.
      </small>
    </div>
  )
}
const small =
  'Instagram shows this once an account has 100 followers with enough activity.'

function Breakdown({
  rows,
  whole,
  none,
}: {
  rows: Bar[]
  whole?: boolean
  none?: string
}) {
  return rows.some((r) => r.value > 0) ? (
    <Bars rows={rows} whole={whole} />
  ) : (
    <p className="py-2.5">{none ?? 'No numbers for this period yet.'}</p>
  )
}
const sources: Record<string, string> = {
  FOLLOWER: 'Followers',
  NON_FOLLOWER: 'Not following you yet',
  SHORTS: 'Shorts feed',
  YT_SEARCH: 'YouTube search',
  YT_CHANNEL: 'Channel pages',
  YT_OTHER_PAGE: 'Other YouTube pages',
  RELATED_VIDEO: 'Suggested videos',
  SUBSCRIBER: 'Home and subscriptions',
  EXT_URL: 'Other websites and apps',
  NO_LINK_OTHER: 'Direct or unknown',
  NO_LINK_EMBEDDED: 'Embedded players',
  NOTIFICATION: 'Notifications',
  PLAYLIST: 'Playlists',
  YT_PLAYLIST_PAGE: 'Playlist pages',
  END_SCREEN: 'End screens',
  ANNOTATION: 'Annotations',
  CAMPAIGN_CARD: 'Campaign cards',
  ADVERTISING: 'Ads',
  PROMOTED: 'YouTube promotions',
  HASHTAGS: 'Hashtag pages',
  SOUND_PAGE: 'Sound pages',
  LIVE_REDIRECT: 'Live redirects',
  PRODUCT_PAGE: 'Product pages',
  VIDEO_REMIXES: 'Remixes',
  SHORTS_CONTENT_LINKS: 'Links in Shorts',
  WATCH_WITH: 'Creators watching along',
}
// A new kind still gets a readable name.
const sourceName = (key: string) =>
  sources[key] ??
  key.charAt(0).toUpperCase() + key.slice(1).toLowerCase().replaceAll('_', ' ')
const regions = new Intl.DisplayNames(undefined, { type: 'region' })
function countryName(code: string) {
  try {
    return (code !== 'ZZ' && regions.of(code)) || 'Unknown'
  } catch {
    return code
  }
}
