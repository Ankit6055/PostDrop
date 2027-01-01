import type { Post } from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { amount, metrics } from './metrics'
import { Panel } from './parts'
import { Thumb, titleOf } from './post'

type Prize = { key: string; title: string; least?: boolean }
const prizes: Record<Account['provider'], Prize[]> = {
  instagram: [
    { key: 'views', title: 'Most views' },
    { key: 'shares', title: 'Shared the most' },
    { key: 'saves', title: 'Saved the most' },
    { key: 'comments', title: 'Most comments' },
    { key: 'skipped', title: 'Skipped the least', least: true },
  ],
  youtube: [
    { key: 'views', title: 'Most views' },
    { key: 'minutes', title: 'Most watch time' },
    { key: 'gained', title: 'Most new subscribers' },
    { key: 'percent', title: 'Watched the furthest' },
    { key: 'shares', title: 'Shared the most' },
  ],
  linkedin: [
    { key: 'views', title: 'Most impressions' },
    { key: 'plays', title: 'Most video plays' },
    { key: 'likes', title: 'Most reactions' },
    { key: 'comments', title: 'Most comments' },
    { key: 'shares', title: 'Reposted the most' },
  ],
}
// The posts to learn from: the first in each of these. All of them are the
// platform's own numbers, only put in order.
export function Best({
  account: a,
  posts,
  among,
  opened,
  open,
}: {
  account: Account
  posts: Post[]
  // Which posts these are, if there are more.
  among: string
  // Which of these was opened last, which the focus returns to.
  opened: string
  open: (post: Post, key: string) => void
}) {
  const rows = prizes[a.provider].flatMap(({ key, title, least }) => {
    const able = posts.filter((p) => (p.stats[key] ?? 0) > 0)
    // The first of one or two says nothing.
    if (able.length < 3) return []
    const post = able.reduce((x, y) =>
      (y.stats[key]! - x.stats[key]!) * (least ? -1 : 1) > 0 ? y : x,
    )
    return [{ key, title, post }]
  })
  if (rows.length < 2) return null
  return (
    <Panel title="What did best">
      <ul className="best grid gap-3.5">
        {rows.map(({ key, title, post }) => (
          <li
            key={key}
            className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.75"
          >
            <Thumb src={post.image} />
            <div className="grid min-w-0 justify-items-start">
              <small className="text-xs">{title}</small>
              <button
                type="button"
                className="max-w-full justify-start text-left font-[520] after:absolute after:inset-0"
                aria-label={`${title}: ${titleOf(post)}`}
                autoFocus={opened === key}
                onClick={() => open(post, key)}
              >
                <span className="line-clamp-1 wrap-anywhere" dir="auto">
                  {titleOf(post)}
                </span>
              </button>
            </div>
            <b className="tabular-nums">
              {amount(post.stats[key], metrics[key].kind)}
            </b>
          </li>
        ))}
      </ul>
      {among && <small>{among}</small>}
    </Panel>
  )
}
