import type { Post } from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { csv } from '../shared/csv'
import { labelOf, metrics } from './metrics'
import { kindOf } from './post'

const units: Record<string, string> = {
  minutes: ' (minutes)',
  seconds: ' (seconds)',
  percent: ' (%)',
  rate: ' (%)',
  money: ' (USD)',
}
// The posts as they're listed, to use somewhere else.
export function sheet(
  a: Account,
  posts: Post[],
  keys: string[],
  statOf: (p: Post, key: string) => number | null,
) {
  const text = csv([
    [
      'Title',
      'Posted',
      'Kind',
      'Link',
      ...keys.map((key) => labelOf(key, a) + (units[metrics[key].kind ?? ''] ?? '')),
    ],
    ...posts.map((p) => [
      p.title.trim(),
      new Date(p.at).toISOString(),
      kindOf(p).join(' '),
      p.link,
      ...keys.map((key) => {
        const n = statOf(p, key)
        return n === null ? null : Math.round(n * 100) / 100
      }),
    ]),
  ])
  // The mark at the start lets Excel read every language.
  const url = URL.createObjectURL(
    new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = `${a.provider}-posts.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
