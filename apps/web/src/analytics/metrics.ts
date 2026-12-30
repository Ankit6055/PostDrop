import type { Account } from '../accounts/accounts'
import { calendar } from '../shared/page'

export type Extra = {
  at: number
  // Made up for the demo.
  sample?: boolean
  // Why these are older numbers.
  problem?: string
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
}
export const labelOf = (key: string, a: Account) =>
  key === 'gained' && a.provider === 'youtube'
    ? 'New subscribers'
    : metrics[key].label
export const unitOf = (key: string, a: Account, n: number) => {
  const unit =
    key === 'gained' && a.provider === 'youtube'
      ? 'new subscribers'
      : metrics[key].unit
  return n === 1 ? unit.replace('people', 'person').replace(/s$/, '') : unit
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
export const date = (day: string) => new Date(day + 'T12:00')
export const dayName = (day: string) =>
  date(day).toLocaleDateString(undefined, {
    calendar,
    month: 'short',
    day: 'numeric',
  })
export const share = (part?: number | null, whole?: number | null) =>
  typeof part === 'number' && whole ? (100 * part) / whole : null
