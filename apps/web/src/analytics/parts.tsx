import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Total } from '../../../api/src/insights/statistics'
import { reconnect, type Account } from '../accounts/accounts'
import {
  type Failure,
  metrics,
  labelOf,
  compact,
  full,
  decimal,
  amount,
} from './metrics'

export function Problem({
  error,
  account,
  retry,
}: {
  error: Failure
  account: Account
  retry: () => void
}) {
  const [stuck, say] = useState('')
  const renew = ['statistics', 'reconnect'].includes(error.code ?? '')
  return (
    <div className="problem">
      <p role="alert">{stuck || error.message}</p>
      <button
        type="button"
        className={renew ? 'primary' : 'secondary'}
        onClick={() =>
          renew
            ? reconnect(account).catch((e) => say(e.message))
            : retry()
        }
      >
        {renew ? 'Reconnect' : 'Try again'}
      </button>
    </div>
  )
}

export function Notice({
  retry,
  children,
}: {
  retry?: () => void
  children: ReactNode
}) {
  return (
    <div className="notice" role={retry && 'alert'}>
      <p>{children}</p>
      {retry && (
        <button type="button" className="quiet" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  )
}

// How a number compares with the period before. YouTube's rules don't allow
// working out new numbers from theirs, so its own earlier number is shown.
export function Change({
  account,
  total,
  metric,
}: {
  account: Account
  total?: Total
  metric: string
}) {
  if (!total || total.now === null || total.before === null) return null
  const { kind } = metrics[metric]
  if (account.provider === 'youtube')
    return (
      <small className="change">Before: {amount(total.before, kind)}</small>
    )
  if (!total.before) return null
  const by =
    kind === 'rate'
      ? total.now - total.before
      : (100 * (total.now - total.before)) / total.before
  const size = Math.abs(by)
  const text =
    kind === 'rate'
      ? decimal.format(size) + ' pts'
      : // Beyond that, a percentage no longer means much.
        size >= 1000
        ? compact.format(total.now / total.before) + '×'
        : (size < 10 ? decimal : full).format(size) + '%'
  // Too small to show, as rounded above.
  const flat = size < 0.05
  const Icon = by > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <small
      className={'change ' + (flat ? '' : by > 0 ? 'up' : 'down')}
      title={'Before: ' + amount(total.before, kind)}
    >
      {!flat && <Icon aria-label={by > 0 ? 'Up' : 'Down'} />}
      {flat ? 'Same as before' : text}
    </small>
  )
}

export function Tile({
  account,
  metric,
  total,
  children,
}: {
  account: Account
  metric: string
  total?: Total
  children?: ReactNode
}) {
  const { kind } = metrics[metric]
  return (
    <div className="card tile">
      <small>{labelOf(metric, account)}</small>
      <b title={amount(total?.now, kind, true)}>{amount(total?.now, kind)}</b>
      <Change account={account} total={total} metric={metric} />
      {children}
    </div>
  )
}

export function Panel({
  title,
  tools,
  wide,
  children,
}: {
  title: string
  tools?: ReactNode
  wide?: boolean
  children: ReactNode
}) {
  return (
    <section className={wide ? 'card panel wide' : 'card panel'}>
      <div>
        <h2>{title}</h2>
        {tools}
      </div>
      {children}
    </section>
  )
}
