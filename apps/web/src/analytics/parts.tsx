import { ArrowDownRight, ArrowUpRight } from '../shared/icons'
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
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 in-[.channel-row]:pointer-events-none in-[.channel-row]:relative in-[.channel-row]:col-[2/4] in-[.channel-row]:p-0 max-lg:in-[.channel-row]:[grid-area:2/1/auto/-1] max-lg:in-[.channel-row]:pl-12 max-md:in-[.channel-row]:pl-0">
      <p className="flex-[1_1_260px]" role="alert">{stuck || error.message}</p>
      <button
        type="button"
        className={
          'pointer-events-auto ' + (renew ? 'primary' : 'secondary')
        }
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
    <div
      className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-control border border-line bg-soft px-3.5 py-2"
      role={retry && 'alert'}
    >
      <p className="flex-[1_1_200px]">{children}</p>
      {retry && (
        <button type="button" className="quiet" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  )
}

export const change =
  'inline-flex items-center gap-0.5 text-xs font-[480] '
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
      <small className={'change ' + change}>Before: {amount(total.before, kind)}</small>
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
      className={
        'change ' +
        change +
        (flat ? '' : by > 0 ? 'up text-success' : 'down text-danger')
      }
      title={'Before: ' + amount(total.before, kind)}
    >
      {!flat && <Icon className="size-3.25" aria-label={by > 0 ? 'Up' : 'Down'} />}
      {flat ? 'Same as before' : text}
    </small>
  )
}

// A last row of fewer still fills the width.
export const tile =
  'card tile grid min-h-25.5 flex-[1_1_164px] content-start gap-0.5 px-4 py-3.5 max-md:min-h-0 max-md:basis-[calc(50%-5px)] max-md:px-3.5 max-md:py-3 max-md:first:basis-full '
export const figure =
  'text-[1.625rem] leading-tight font-semibold tracking-[-0.022em] max-md:text-[1.375rem]'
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
    <div className={tile}>
      <small>{labelOf(metric, account)}</small>
      <b className={figure} title={amount(total?.now, kind, true)}>{amount(total?.now, kind)}</b>
      <Change account={account} total={total} metric={metric} />
      {children}
    </div>
  )
}

// A button under what a panel shows.
export const below =
  'h-auto max-w-full justify-self-start text-left whitespace-normal'
export const panel = (wide?: boolean) =>
  'card panel grid grow shrink grid-cols-1 content-start gap-3 px-4 pt-3.5 pb-4 ' +
  // Seven columns of numbers need more room than the rest.
  (wide
    ? 'basis-full'
    : 'basis-[min(300px,100%)] has-[.times]:basis-[min(380px,100%)]')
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
    <section
      className={panel(wide)}
    >
      <div className="flex min-h-8.5 flex-wrap items-center gap-2">
        <h2 className="mr-auto">{title}</h2>
        {tools}
      </div>
      {children}
    </section>
  )
}
