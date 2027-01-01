import type { Account } from '../accounts/accounts'
import { calendar } from '../shared/page'

export type Extra = {
  at: number
  // Made up for the demo.
  sample?: boolean
  // Why some of it is missing, or why all of it is from an earlier time.
  problem?: string
  old?: boolean
  code?: string
  // The parts that couldn't be read.
  missing?: string[]
}
export type Failure = Error & { code?: string }
type Metric = {
  label: string
  // In a sentence, as in "1,204 views".
  unit: string
  kind?: 'minutes' | 'seconds' | 'percent' | 'rate' | 'money'
}
export const metrics: Record<string, Metric> = {
  views: { label: 'Views', unit: 'views' },
  // Past the first moment. Views count as soon as a video starts.
  engaged: { label: 'Engaged views', unit: 'engaged views' },
  revenue: { label: 'Est. revenue', unit: 'earned', kind: 'money' },
  ads: { label: 'From ads', unit: 'earned', kind: 'money' },
  monetized: { label: 'Plays with an ad', unit: 'plays' },
  cpm: { label: 'For 1,000 of those', unit: 'paid', kind: 'money' },
  reach: { label: 'Reach', unit: 'people' },
  interactions: { label: 'Interactions', unit: 'interactions' },
  rate: { label: 'Engagement', unit: 'engagement', kind: 'rate' },
  likes: { label: 'Likes', unit: 'likes' },
  comments: { label: 'Comments', unit: 'comments' },
  saves: { label: 'Saves', unit: 'saves' },
  shares: { label: 'Shares', unit: 'shares' },
  minutes: { label: 'Watch time', unit: 'watched', kind: 'minutes' },
  watched: { label: 'Average view', unit: 'average view', kind: 'seconds' },
  percent: { label: 'Average % viewed', unit: 'watched', kind: 'percent' },
  gained: { label: 'New followers', unit: 'new followers' },
  lost: { label: 'Unfollowed', unit: 'left' },
  followers: { label: 'Followers', unit: 'followers' },
  reposts: { label: 'Reposts', unit: 'reposts' },
  replies: { label: 'Replies', unit: 'replies' },
  engagers: { label: 'People who interacted', unit: 'people' },
  visits: { label: 'Profile visits', unit: 'profile visits' },
  clicks: { label: 'Link taps', unit: 'link taps' },
  taps: { label: 'Contact taps', unit: 'contact taps' },
  plays: { label: 'Video plays', unit: 'plays' },
  sends: { label: 'Sent in messages', unit: 'sends' },
  viewers: { label: 'Viewers', unit: 'people' },
  watching: { label: 'Watching now', unit: 'people' },
  // During a live stream.
  average: { label: 'Watched live on average', unit: 'people' },
  peak: { label: 'Most watching live', unit: 'people' },
  skipped: { label: 'Skipped early', unit: 'skipped', kind: 'percent' },
  everywhere: { label: 'With ads and Facebook', unit: 'views' },
  everyone: { label: 'Viewers with ads', unit: 'people' },
  liked: { label: 'Likes with ads and Facebook', unit: 'likes' },
  commented: { label: 'Comments with ads and Facebook', unit: 'comments' },
  facebook: { label: 'Views on Facebook', unit: 'views' },
  // What people did while they watched a story.
  forward: { label: 'Tapped forward', unit: 'taps' },
  back: { label: 'Tapped back', unit: 'taps' },
  next: { label: 'Went to the next account', unit: 'swipes' },
  exits: { label: 'Left', unit: 'exits' },
}
const onYouTube: Record<string, string> = {
  gained: 'New subscribers',
  lost: 'Unsubscribed',
}
const onLinkedIn: Record<string, string> = {
  views: 'Impressions',
  likes: 'Reactions',
  shares: 'Reposts',
}
export const labelOf = (key: string, a: Account) =>
  (a.provider === 'linkedin' && onLinkedIn[key]) ||
  (a.provider === 'youtube' && onYouTube[key]) || metrics[key].label
export const unitOf = (key: string, a: Account, n: number) => {
  const unit =
    key === 'gained' && a.provider === 'youtube'
      ? 'new subscribers'
      : a.provider === 'linkedin' && onLinkedIn[key]
        ? onLinkedIn[key].toLowerCase()
        : metrics[key].unit
  return n === 1
    ? unit
        .replace('people', 'person')
        .replace('replies', 'reply')
        .replace(/s$/, '')
    : unit
}

export const compact = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumSignificantDigits: 3,
})
export const full = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
export const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
// YouTube works revenue out in US dollars.
const money = { style: 'currency', currency: 'USD' } as const
const dollars = new Intl.NumberFormat(undefined, money)
const fewDollars = new Intl.NumberFormat(undefined, {
  ...money,
  notation: 'compact',
  maximumSignificantDigits: 3,
})
export function amount(
  n: number | null | undefined,
  kind?: Metric['kind'],
  long = false,
) {
  // The platform gave none, which isn't the same as zero.
  if (n === null || n === undefined) return '–'
  const count = long ? full : compact
  if (kind === 'minutes')
    return n < 120 ? full.format(n) + ' min' : count.format(n / 60) + ' h'
  if (kind === 'seconds') {
    const [h, m, s] = [n / 3600, (n / 60) % 60, n % 60].map(Math.floor)
    const two = (x: number) => String(x).padStart(2, '0')
    return h ? `${full.format(h)}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
  }
  if (kind === 'money')
    return (long || Math.abs(n) < 10000 ? dollars : fewDollars).format(n)
  if (kind === 'percent' || kind === 'rate') return decimal.format(n) + '%'
  return count.format(n)
}
// As in "the last 24 hours".
export const lasting = (days: string) =>
  days === '1' ? '24 hours' : days + ' days'
// A day from the platform, which has no time or time zone.
const date = (day: string) => new Date(day + 'T12:00')
const dayNameFormat = new Intl.DateTimeFormat(undefined, {
  calendar,
  month: 'short',
  day: 'numeric',
})
const mediumDateFormat = new Intl.DateTimeFormat(undefined, {
  calendar,
  dateStyle: 'medium',
})
export const dayName = (day: string) => dayNameFormat.format(date(day))
export const dates = (from: string, to: string) =>
  mediumDateFormat.formatRange(date(from), date(to))
// How long ago something was, for what is about now.
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'always' })
export function ago(time: number, now = Date.now()) {
  const minutes = Math.floor((now - time) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return relative.format(-minutes, 'minute')
  if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), 'hour')
  if (minutes < 7 * 1440)
    return relative.format(-Math.floor(minutes / 1440), 'day')
  return mediumDateFormat.format(time)
}
export const share = (part?: number | null, whole?: number | null) =>
  typeof part === 'number' && whole ? (100 * part) / whole : null
