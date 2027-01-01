import { ArrowDownRight, ArrowUpRight, RefreshCw } from '../shared/icons'
import { useEffect, useState, type ReactNode } from 'react'
import type { Total } from '../../../api/src/insights/statistics'
import { reconnect, type Account } from '../accounts/accounts'
import { when } from '../shared/page'
import { Bars, type Bar } from './chart'
import { renew } from './stats'
import {
  type Extra,
  type Failure,
  metrics,
  labelOf,
  compact,
  full,
  decimal,
  amount,
  ago,
  lasting,
} from './metrics'
import { term, value } from './table'

// Reconnects where that's what helps, and tries again everywhere else.
export const renews = (code?: string) =>
  code === 'statistics' || code === 'reconnect'
function Again({
  code,
  account,
  retry,
  className,
  say,
}: {
  code?: string
  account: Account
  retry: () => void
  className: string
  say: (problem: string) => void
}) {
  const renew = renews(code)
  return (
    <button
      type="button"
      // Asking again won't bring it back.
      hidden={code === 'gone'}
      className={className}
      onClick={() =>
        renew ? reconnect(account).catch((e) => say(e.message)) : retry()
      }
    >
      <RefreshCw />
      {renew ? 'Reconnect' : 'Try again'}
    </button>
  )
}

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
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 in-[.channel-row]:pointer-events-none in-[.channel-row]:relative in-[.channel-row]:col-[2/4] in-[.channel-row]:p-0 max-lg:in-[.channel-row]:[grid-area:2/1/auto/-1] max-lg:in-[.channel-row]:pl-12 max-md:in-[.channel-row]:pl-0">
      <p className="flex-[1_1_260px]" role="alert">{stuck || error.message}</p>
      <Again
        code={error.code}
        account={account}
        retry={retry}
        className={
          'pointer-events-auto ' + (renews(error.code) ? 'primary' : 'secondary')
        }
        say={say}
      />
    </div>
  )
}

export function Notice({
  retry,
  action = retry && (
    <button type="button" className="quiet" onClick={retry}>
      <RefreshCw />
      Try again
    </button>
  ),
  children,
}: {
  retry?: () => void
  // What helps, if it isn't trying again.
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-control border border-line bg-soft px-3.5 py-2"
      role={action ? 'alert' : undefined}
    >
      <p className="flex-[1_1_200px]">{children}</p>
      {action}
    </div>
  )
}
// What is wrong with numbers that are there: they're from an earlier time, or
// some of them are missing.
export const isOld = (data: Extra, error?: Failure) => !!error || !!data.old
export function Trouble({
  account,
  data,
  error,
  retry,
  days = '',
  period = days,
}: {
  account: Account
  data: Extra
  error?: Failure
  retry: () => void
  // The period that was chosen, and the one these numbers are about.
  days?: string
  period?: string
}) {
  const [stuck, say] = useState('')
  const problem = error?.message ?? data.problem
  if (!problem) return null
  return (
    <Notice
      action={
        <Again
          code={error?.code ?? data.code}
          account={account}
          retry={retry}
          className="quiet"
          say={say}
        />
      }
    >
      {stuck ||
        [
          period !== days
            ? `The last ${lasting(days)} couldn’t be loaded, so these are still the last ${lasting(period)}.`
            : isOld(data, error) && `These numbers are from ${when(data.at)}.`,
          problem,
        ]
          .filter(Boolean)
          .join(' ')}
    </Notice>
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

// When numbers were last read, which counts on while nothing else changes, and
// a button for those who can't wait.
export function Fresh({ at, account }: { at?: number; account: string }) {
  const [busy, set] = useState(false)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!at || Date.now() - at >= 7 * 86400000) return
    const step = () => {
      if (!document.hidden) tick((n) => n + 1)
    }
    const timer = setInterval(step, 20000)
    document.addEventListener('visibilitychange', step)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', step)
    }
  }, [at])
  return (
    <span className="flex items-center gap-1 text-caption text-muted">
      {at && <span>Updated {ago(at)}</span>}
      <button
        type="button"
        className="menu"
        aria-label="Refresh"
        aria-disabled={busy}
        onClick={() => {
          if (busy) return
          set(true)
          void renew(account).finally(() => set(false))
        }}
      >
        <RefreshCw className={busy ? 'animate-turn' : ''} />
      </button>
    </span>
  )
}

// Why some part of an answer is empty, if it isn't because there's nothing. It
// takes the place of what an empty part says, which would be wrong.
export const lostIn = (data: Extra) => (name: string) =>
  !data.missing?.includes(name)
    ? ''
    : data.problem
      ? 'This couldn’t be read just now. PostDrop tries again in a few minutes.'
      : // Instagram has one error for an outage and for what it doesn't have.
        'The platform didn’t send this, and may not have it for this account. PostDrop asks again later.'
export function Breakdown({
  rows,
  whole,
  none,
  lost,
}: {
  rows: Bar[]
  whole?: boolean
  none?: string
  // Why it's empty, if it couldn't be read.
  lost?: string
}) {
  return rows.some((r) => r.value > 0) ? (
    <Bars rows={rows} whole={whole} />
  ) : (
    <p className="py-2.5">
      {lost || (none ?? 'No numbers for this period yet.')}
    </p>
  )
}
// Several numbers next to each other, each with its name above it.
export function Figures({
  account,
  rows,
}: {
  account: Account
  rows: { key: string; total: Total; label?: string; rounded?: boolean }[]
}) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(7.25rem,100%),1fr))] gap-x-3 gap-y-3.5">
      {rows.map(({ key, total, label, rounded }) => (
        <div key={key}>
          <dt className={term}>{label ?? labelOf(key, account)}</dt>
          <dd
            className={value}
            title={amount(total.now, metrics[key].kind, !rounded)}
          >
            {amount(total.now, metrics[key].kind)}{' '}
            <Change account={account} total={total} metric={key} />
          </dd>
        </div>
      ))}
    </dl>
  )
}
