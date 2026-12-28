import type { ReactNode } from 'react'

// A line where text or a number will be, with a light that passes over it. The
// ones further down a page start a little later.
export function Bone({
  className = '',
  after = 0,
}: {
  className?: string
  after?: number
}) {
  return (
    <span
      className={
        'bone relative block max-w-full flex-none overflow-hidden bg-soft ' +
        className
      }
    >
      <span
        className="absolute inset-0 animate-shimmer bg-linear-to-r from-transparent via-soft to-transparent motion-reduce:hidden"
        style={{ animationDelay: (after % 5) * 0.1 + 's' }}
      />
    </span>
  )
}

// What a page looks like until its data is there. It waits a moment to appear,
// so that a quick answer doesn't make it flash.
export const Loading = ({
  what,
  className = '',
  children,
}: {
  what: string
  className?: string
  children: ReactNode
}) => (
  <div
    className={'loading animate-appear ' + className}
    role="img"
    aria-label={'Loading ' + what}
  >
    {children}
  </div>
)

const names = ['w-44', 'w-60', 'w-36', 'w-52']
const notes = ['w-56', 'w-40', 'w-64', 'w-48']

export const DraftsLoading = () => (
  <Loading what="drafts" className="card list">
    {names.map((name, i) => (
      <div
        key={i}
        className="flex min-h-12 items-center gap-2.5 px-4 max-md:min-h-17 max-md:flex-wrap max-md:content-center"
      >
        <Bone className="size-4 max-md:hidden" after={i} />
        <Bone className={'h-2.5 max-md:max-w-3/5 ' + name} after={i} />
        <Bone className="size-4" after={i} />
        <div className="ml-auto max-md:w-full">
          <Bone className="w-32" after={i} />
        </div>
      </div>
    ))}
  </Loading>
)

export const PostsLoading = () => (
  <Loading what="posts" className="card list">
    {names.map((name, i) => (
      <div
        key={i}
        // The same columns as the rows that take its place.
        className="grid min-h-26.5 grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)_140px] items-center gap-x-3.5 gap-y-3 px-4 py-3 max-md:grid-cols-[auto_minmax(0,1fr)] max-md:gap-x-3 max-md:py-3.5 max-md:*:nth-[n+3]:col-start-2"
      >
        <Bone className="size-5 rounded-md" after={i} />
        <div className="grid grid-cols-1 gap-3">
          <Bone className={'h-2.5 ' + name} after={i} />
          <Bone className={notes[i]} after={i} />
          <Bone className="w-40" after={i} />
          <Bone className="w-16" after={i} />
        </div>
        <Bone className="h-5 w-18 rounded-md" after={i} />
        <Bone
          className="h-8.5 w-28 justify-self-end rounded-control max-md:justify-self-start"
          after={i}
        />
      </div>
    ))}
  </Loading>
)

export const AccountsLoading = () => (
  <Loading what="accounts" className="grid gap-4">
    {[0, 1].map((i) => (
      <div key={i} className="card">
        <div className="strip min-h-12.5">
          <Bone className="size-5 rounded-md" after={i} />
          <Bone className="h-2.5 w-20" after={i} />
          <Bone className="ml-auto h-8.5 w-26 rounded-control" after={i} />
        </div>
        <div className="flex min-h-15 items-center gap-4 px-4 py-2.5 max-md:min-h-27 max-md:flex-wrap max-md:content-center max-md:gap-y-6">
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-2.5 max-md:basis-full">
            <Bone className={'h-2.5 ' + names[i]} after={i + 1} />
            <Bone className={notes[i + 1]} after={i + 1} />
          </div>
          <Bone className="w-20" after={i + 1} />
          <Bone className="w-20" after={i + 1} />
        </div>
      </div>
    ))}
  </Loading>
)
