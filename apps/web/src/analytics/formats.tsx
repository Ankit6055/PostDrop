import type { Format } from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'
import { amount, labelOf, metrics } from './metrics'
import { Panel } from './parts'
import { formats as names } from './post'
import { term, value } from './table'

const keys = ['views', 'engaged', 'minutes', 'watched', 'percent']
// Shorts are watched so differently that one number for both says little.
export function Formats({
  account: a,
  formats,
  lost,
}: {
  account: Account
  formats: Format[]
  // Why there are none, if they couldn't be read.
  lost: string
}) {
  return (
    <Panel title="Shorts and other videos">
      {!formats.length && (
        <p className="py-2.5">
          {lost || 'No numbers for this period yet.'}
        </p>
      )}
      {formats.map((f) => (
        <section
          key={f.key}
          className="grid grid-cols-1 gap-2 not-first-of-type:border-t not-first-of-type:border-line not-first-of-type:pt-3"
        >
          <h3 className="text-sm font-[580]">
            {f.key === 'other' ? 'Other' : names[f.key].all}
          </h3>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(7.25rem,100%),1fr))] gap-2">
            {keys.map((key) => (
              <div key={key}>
                <dt className={term}>{labelOf(key, a)}</dt>
                <dd className={value}>
                  {amount(f.stats[key], metrics[key].kind)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </Panel>
  )
}
