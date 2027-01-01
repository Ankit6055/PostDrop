import type { Latest, Post } from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { when } from '../shared/page'
import { Bone, Line, Loading } from '../shared/skeleton'
import { ago, amount, labelOf } from './metrics'
import { Figures, Fresh, isOld, lostIn, Panel, Problem } from './parts'
import { kindOf, later, Thumb, titleOf } from './post'
import type { useStats } from './stats'
import { term, value } from './table'

const counts = ['views', 'likes', 'comments']
// One of the newest posts, with what it has at this moment. All of it opens the
// details.
function Newest({
  account: a,
  post: p,
  focused,
  open,
}: {
  account: Account
  post: Post
  // Whether it was looked at last, which the focus returns to.
  focused?: boolean
  open: () => void
}) {
  return (
    <li className="newest relative grid grid-cols-[auto_minmax(0,1fr)] grid-rows-[1fr_auto] items-start gap-x-2.75 gap-y-2 rounded-control border border-line p-3 mouse:hover:bg-soft">
      <Thumb src={p.image} />
      <div className="grid min-w-0 justify-items-start">
        <button
          type="button"
          className="justify-start text-left font-[520] after:absolute after:inset-0 after:rounded-control"
          aria-label={'Details of ' + titleOf(p)}
          autoFocus={focused}
          onClick={open}
        >
          <span className="line-clamp-2 wrap-anywhere" dir="auto">
            {titleOf(p)}
          </span>
        </button>
        <small className="text-xs" title={when(p.at)}>
          {[ago(p.at), ...kindOf(p)].join(' · ')}
        </small>
      </div>
      <dl className="col-span-full grid grid-cols-3 gap-2">
        {counts.map((key) => (
          <div key={key}>
            <dt className={term}>{labelOf(key, a)}</dt>
            <dd className={value} title={amount(p.stats[key], undefined, true)}>
              {amount(p.stats[key])}
            </dd>
          </div>
        ))}
      </dl>
    </li>
  )
}
const row =
  'grid grid-cols-[repeat(auto-fill,minmax(min(15rem,100%),1fr))] gap-3'
const NewestLoading = () => (
  <Loading what="the newest posts" className={row}>
    {[0, 1, 2].map((i) => (
      <div
        key={i}
        className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.75 gap-y-2 rounded-control border border-line p-3"
      >
        <Bone className="h-12 w-9 rounded-md" after={i} />
        <div>
          <Line>
            <Bone className="h-2.5 w-36" after={i} />
          </Line>
          <Line className="text-xs">
            <Bone className="w-20" after={i} />
          </Line>
        </div>
        <Line className="col-span-full gap-6">
          <Bone className="h-2.5 w-10" after={i} />
          <Bone className="h-2.5 w-10" after={i} />
          <Bone className="h-2.5 w-10" after={i} />
        </Line>
      </div>
    ))}
  </Loading>
)

// What one account has at this moment, ahead of everything that is counted by
// the day.
export function Now({
  account: a,
  latest: { data, error, retry },
  brief,
  opened,
  open,
}: {
  account: Account
  latest: ReturnType<typeof useStats<Latest>>
  // Without the last 24 hours, where the page is about them already.
  brief: boolean
  opened: string
  open: (post: Post) => void
}) {
  const ig = a.provider === 'instagram'
  const plain = (n?: number | null) => ({ now: n ?? null, before: null })
  const lost = data && lostIn(data)('day')
  return (
    <Panel
      title="Right now"
      wide
      tools={<Fresh at={data?.at} account={a.id} />}
    >
      {!data ? (
        error ? (
          <Problem error={error} account={a} retry={retry} />
        ) : (
          <NewestLoading />
        )
      ) : (
        <>
          <section className="grid grid-cols-1 gap-2">
            <h3 className="text-sm font-[580]">Your newest posts</h3>
            {data.posts.length ? (
              <ul className={row}>
                {data.posts.slice(0, 3).map((p) => (
                  <Newest
                    key={p.id}
                    account={a}
                    post={p}
                    focused={opened === p.id}
                    open={() => open(p)}
                  />
                ))}
              </ul>
            ) : (
              <p>
                {a.provider === 'linkedin'
                  ? 'PostDrop hasn’t published anything here yet.'
                  : 'Nothing was posted on this account yet.'}
              </p>
            )}
          </section>
          {a.provider === 'linkedin' ? null : ig ? (
            !brief && (data.day || lost) && (
              <section className="grid grid-cols-1 gap-2">
                <h3 className="text-sm font-[580]">Last 24 hours</h3>
                {data.day ? (
                  <Figures
                    account={a}
                    rows={[
                      'views',
                      'reach',
                      'interactions',
                      ...(data.day.gained == null ? ['likes'] : ['gained']),
                    ].map((key) => ({ key, total: plain(data.day?.[key]) }))}
                  />
                ) : (
                  <p>{lost}</p>
                )}
              </section>
            )
          ) : (
            <Figures
              account={a}
              rows={[
                {
                  key: 'followers',
                  label: data.hidden
                    ? 'Subscribers, hidden from others'
                    : 'Subscribers',
                  total: plain(data.followers),
                  rounded: true,
                },
                {
                  key: 'views',
                  label: 'Views of all time',
                  total: plain(data.views),
                },
              ]}
            />
          )}
          <small>
            {(data.problem || error) &&
              `${isOld(data, error) ? 'This couldn’t be updated. ' : ''}${error?.message ?? data.problem} `}
            {a.provider === 'linkedin'
              ? 'Straight from LinkedIn, for the posts you published with PostDrop. The numbers are for all of their time.'
              : ig
              ? 'Straight from Instagram, which can be behind with some of it. The numbers of a post are for all of its time.'
              : `Straight from YouTube’s counters, which are ahead of its reports. ${later}.`}
          </small>
        </>
      )}
    </Panel>
  )
}
