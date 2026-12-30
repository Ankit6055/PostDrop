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

// As tall as a line of the text it stands for, at any text size.
export const Line = ({
  className = '',
  children,
}: {
  className?: string
  children: ReactNode
}) => (
  <span className={'flex h-[1lh] items-center ' + className}>{children}</span>
)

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

export const DraftsLoading = () => (
  <Loading what="drafts" className="card list">
    {names.map((name, i) => (
      <div key={i} className="flex items-center pr-2.5">
        <div className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 py-2 pr-1.5 pl-4 max-md:flex-wrap max-md:gap-x-2 max-md:gap-y-0.5 max-md:py-3">
          <Bone className="size-4 max-md:hidden" after={i} />
          <Line className="max-md:max-w-3/5">
            <Bone className={'h-2.5 ' + name} after={i} />
          </Line>
          <span className="flex flex-none gap-2">
            <Bone className="size-4" after={i} />
            <Bone className="size-4" after={i} />
          </span>
          <Line className="ml-auto text-caption max-md:m-0 max-md:w-full">
            <Bone className="w-40" after={i} />
          </Line>
        </div>
        <span className="grid size-8 flex-none place-items-center max-md:size-10">
          <Bone className="size-4" after={i} />
        </span>
      </div>
    ))}
  </Loading>
)

// A row of posts, for the real ones too. Every row is its own grid, so a fixed
// last column keeps them aligned.
export const postRow =
  'grid grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)_140px] items-center gap-x-3.5 gap-y-1 px-4 py-3 max-md:grid-cols-[auto_minmax(0,1fr)] max-md:items-start max-md:gap-x-3 max-md:gap-y-2 max-md:py-3.5 max-md:*:nth-[n+3]:col-start-2 max-md:*:nth-[n+3]:col-end-auto max-md:*:nth-[n+3]:justify-self-start'

export const PostsLoading = () => (
  <Loading what="posts" className="card list">
    {names.map((name, i) => (
      <div key={i} className={postRow}>
        <Bone className="size-5 rounded-md" after={i} />
        <div>
          <Line>
            <Bone className={'h-2.5 ' + name} after={i} />
          </Line>
          <div className="flex flex-wrap gap-x-3 text-caption">
            {['w-14', 'w-24', 'w-40'].map((width) => (
              <Line key={width}>
                <Bone className={width} after={i} />
              </Line>
            ))}
          </div>
        </div>
        <Bone className="h-5.5 w-18 rounded-md" after={i} />
        <Bone
          className="h-8.5 w-28 justify-self-end rounded-control max-md:h-9.5"
          after={i}
        />
        <Line className="col-[2/-1] text-caption">
          <Bone className="w-16" after={i} />
        </Line>
      </div>
    ))}
  </Loading>
)

// The history, for the real one too. Sizes are in rem, so that larger text gets
// the narrow layout sooner.
export const dayRow =
  'grid gap-x-6 gap-y-2.5 @min-[58rem]:grid-cols-[8.5rem_minmax(0,1fr)]'
export const entryRow =
  'grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 gap-y-3 p-3.5 @min-[42rem]:grid-cols-[auto_minmax(0,1fr)_auto] @min-[42rem]:grid-rows-[auto_1fr] @min-[42rem]:gap-x-4.5 @min-[42rem]:p-4'
export const thumb =
  'aspect-9/16 w-14 self-start rounded-lg @min-[42rem]:row-span-2 @min-[42rem]:w-18 '
export const stopRow =
  'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 @min-[48rem]:grid-cols-[auto_minmax(0,1fr)_17rem_5.5rem]'

export const HistoryLoading = () => (
  <Loading what="posts" className="@container">
    <div className={dayRow}>
      <Line className="self-start @min-[58rem]:mt-4">
        <Bone className="h-2.5 w-20" />
      </Line>
      <div className="card list">
        {names.map((name, i) => (
          <div key={i} className={entryRow}>
            <Bone className={thumb + 'h-auto'} after={i} />
            <div className="grid min-w-0 grid-cols-1 content-start gap-3 @min-[42rem]:col-span-2">
              <Line className="text-md">
                <Bone className={'h-2.5 ' + name} after={i} />
              </Line>
              <div className={stopRow}>
                <Bone className="size-5 rounded-md" after={i} />
                <Bone className="w-32" after={i} />
                <Bone
                  className="h-5.5 w-18 rounded-md @max-[48rem]:col-start-2"
                  after={i}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  </Loading>
)

// The name, what PostDrop knows about the account, and its menu. The facts move
// below the name where they don't fit beside it.
export const accountGrid =
  'grid min-h-18 grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_32px] items-center gap-x-5 gap-y-3 px-4 py-3 max-lg:grid-cols-[minmax(0,1fr)_32px] '
export const factGrid =
  'grid grid-cols-3 gap-x-4 gap-y-1.5 max-lg:[grid-area:2/1/auto/-1] max-lg:pl-12 max-md:grid-cols-1 max-md:pl-0 '
export const AccountsLoading = () => (
  <Loading what="accounts" className="grid gap-4">
    {[0, 1].map((i) => (
      <div key={i} className="card">
        <div className="strip">
          <Bone className="size-5 rounded-md" after={i} />
          <Bone className="h-2.5 w-18" after={i} />
          <Bone className="w-20 shrink" after={i} />
          <Bone
            className="ml-auto h-8.5 w-27 rounded-control max-md:h-9.5"
            after={i}
          />
        </div>
        <div className={accountGrid}>
          <div className="flex min-w-0 items-center gap-3">
            <Bone className="size-9 rounded-full" after={i + 1} />
            <div className="grid min-w-0 flex-1">
              <Line>
                <Bone className="h-2.5 w-32" after={i + 1} />
              </Line>
              {/* A channel has its handle and email below its name. */}
              {i > 0 &&
                ['w-24', 'w-36'].map((width) => (
                  <Line key={width} className="text-caption">
                    <Bone className={width} after={i + 1} />
                  </Line>
                ))}
            </div>
          </div>
          <div className={factGrid}>
            {['w-24', 'w-28', 'w-20'].map((width) => (
              <div key={width}>
                <Line className="text-xs max-md:hidden">
                  <Bone className="w-14" after={i + 1} />
                </Line>
                <Line className="text-sm">
                  <Bone className={'h-2.5 ' + width} after={i + 1} />
                </Line>
                <Line className="text-caption">
                  <Bone className="w-20" after={i + 1} />
                </Line>
              </div>
            ))}
          </div>
        </div>
      </div>
    ))}
  </Loading>
)
