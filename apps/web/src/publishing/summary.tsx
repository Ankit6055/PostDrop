import type { ReactNode } from 'react'
import type { Platform } from '../accounts/accounts'
import { coverName, coverOf, origin } from '../compose/cover'
import type { Text } from '../compose/draft'
import { chosenOptions } from '../compose/options'
import { capitalize, when } from '../shared/page'

// A long one scrolls, which has to work by keyboard too.
function Long({
  label,
  className = '',
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <p
      className={'my-0 max-h-[6lh] overflow-auto text-sm leading-normal ' + className}
      dir="auto"
      tabIndex={0}
      role="group"
      aria-label={label}
    >
      {children}
    </p>
  )
}

// What goes out to one account, in the last check before it's sent.
export function Summary({
  p,
  text,
  starts,
}: {
  p: Platform
  text: Text
  starts?: number
}) {
  const cover = coverOf(p, text)
  const details = [
    ...(starts ? [{ label: 'Starts', value: when(starts) }] : []),
    ...(p === 'youtube'
      ? [
          { label: 'Visibility', value: capitalize(text.privacy) },
          {
            label: 'Made for kids',
            value: text.audience === 'kids' ? 'Yes' : 'No',
          },
        ]
      : []),
    ...(p === 'linkedin'
      ? [
          {
            label: 'Who can see it',
            value: text.viewers === 'connections' ? 'Connections only' : 'Anyone',
          },
        ]
      : []),
    ...(cover ? [{ label: coverName[p], value: origin(cover) }] : []),
    ...chosenOptions(p, text),
  ]
  return (
    <>
      <div className="mt-3 flex items-start gap-3">
        {cover && (
          <img
            className="h-24 w-13.5 flex-none rounded-md object-cover"
            key={cover.id}
            src={'/api/media/' + cover.id}
            alt=""
            // Its name below says enough without the browser's sign for a
            // missing image.
            onError={(e) => (e.currentTarget.hidden = true)}
          />
        )}
        <div className="grid min-w-0 flex-1 gap-1.5">
          {p === 'youtube' ? (
            <>
              <p className="my-0 text-sm leading-normal font-[550] text-ink" dir="auto">
                {text.title}
              </p>
              {text.description && (
                <Long label="Description">{text.description}</Long>
              )}
            </>
          ) : p === 'linkedin' ? (
            <Long label="Text" className="text-ink">
              {text.commentary?.trim() ?? ''}
            </Long>
          ) : (
            <Long label="Caption" className={text.caption.trim() && 'text-ink'}>
              {text.caption.trim() || 'No caption'}
            </Long>
          )}
        </div>
      </div>
      {details.length > 0 && (
        <dl className="mt-3 mb-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-1.5 border-t border-line pt-3 text-caption leading-normal">
          {details.map(({ label, value }) => (
            <div
              key={label}
              className="option col-span-2 grid grid-cols-subgrid"
            >
              <dt className="text-muted">{label}</dt>
              <dd className="m-0 min-w-0" dir="auto">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  )
}
