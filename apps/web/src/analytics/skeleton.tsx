import type { ReactNode } from 'react'
import { useNarrow } from '../shared/page'
import { Bone, Line, Loading } from '../shared/skeleton'
import { figure, panel, tile } from './parts'
import { accountRow, below, side, tiles } from './table'

// The numbers of an account's row, and the line beside them.
export const NumbersLoading = () => (
  <>
    <div className={'grid grid-cols-3 gap-x-3.5 gap-y-2 max-[361px]:gap-x-2 ' + below}>
      {['w-12', 'w-14', 'w-18'].map((width, i) => (
        <div key={i}>
          <Line className="text-xs">
            <Bone className={width} after={i} />
          </Line>
          <div className="flex flex-wrap gap-x-1.5">
            <Line>
              <Bone className="h-3 w-10" after={i} />
            </Line>
            {/* Below the number where there's no room beside it. */}
            <Line className="text-xs max-md:w-full">
              <Bone className="w-10" after={i} />
            </Line>
          </div>
        </div>
      ))}
    </div>
    <Bone className="max-lg:hidden" after={3} />
  </>
)

export const OverviewLoading = () => (
  <Loading what="accounts" className="grid grid-cols-1 gap-4">
    {[0, 1].map((i) => (
      <div key={i} className="card">
        <div className="strip">
          <Bone className="size-5 rounded-md" after={i} />
          <Bone className="h-2.5 w-20" after={i} />
          <Bone className="ml-auto size-4" after={i} />
        </div>
        <div className={accountRow}>
          <div className="flex min-w-0 items-center gap-3">
            <Bone className="size-9 rounded-full" after={i} />
            <div className="grid min-w-0 flex-1 grid-cols-1">
              <Line>
                <Bone className="h-2.5 w-36" after={i} />
              </Line>
              <Line className="text-caption">
                <Bone className="w-24" after={i} />
              </Line>
            </div>
          </div>
          <NumbersLoading />
          <Bone className="size-4" after={i} />
        </div>
      </div>
    ))}
  </Loading>
)

const Board = ({
  width,
  wide,
  tools,
  children,
}: {
  width: string
  wide?: boolean
  tools?: ReactNode
  children: ReactNode
}) => (
  <div className={panel(wide)}>
    <div className="flex min-h-8.5 flex-wrap items-center gap-2">
      <Line className="mr-auto">
        <Bone className={'h-2.5 ' + width} />
      </Line>
      {tools}
    </div>
    {children}
  </div>
)
const bars = ['w-full', 'w-3/5', 'w-2/5', 'w-1/2', 'w-1/4', 'w-1/5', 'w-1/12']
export const BarsLoading = ({ count }: { count: number }) => (
  <div className="grid gap-2.75">
    {bars.slice(0, count).map((size, i) => (
      <div key={size} className="grid gap-y-1.25">
        <Line className="justify-between">
          <Bone className="w-24" after={i} />
          <Bone className="w-9" after={i} />
        </Line>
        <Bone className={'h-1.5 ' + size} after={i} />
      </div>
    ))}
  </div>
)
// The area under a line, like the chart that takes its place.
export const ChartLoading = () => (
  <div className="flex h-57.5 pt-3.5 pr-3.5 pb-6.5">
    <div className="-my-1 flex w-11.5 flex-none flex-col items-end justify-between pr-2.5">
      {[0, 1, 2, 3].map((i) => (
        <Bone key={i} className="w-5" after={i} />
      ))}
    </div>
    <div className="relative min-w-0 flex-1">
      <div className="absolute inset-0 flex flex-col justify-between">
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className="border-t border-line" />
        ))}
      </div>
      <Bone className="h-full rounded-none [clip-path:polygon(0_72%,8%_66%,14%_30%,20%_70%,30%_62%,40%_68%,45%_18%,50%_66%,62%_72%,70%_76%,76%_62%,88%_72%,100%_64%,100%_100%,0_100%)]" />
      <div className="absolute inset-x-0 top-full flex justify-between pt-2.5">
        {[0, 1, 2, 3].map((i) => (
          <Bone key={i} className="w-9" after={i} />
        ))}
      </div>
    </div>
  </div>
)

const BestLoading = () => (
  <div className="grid gap-3.5">
    {[0, 1, 2, 3, 4].map((i) => (
      <div key={i} className="flex items-center gap-2.75">
        <Bone className="h-12 w-9 rounded-md" after={i} />
        <div className="grid min-w-0 flex-1 grid-cols-1">
          <Line className="text-xs">
            <Bone className="w-16" after={i} />
          </Line>
          <Line>
            <Bone className="h-2.5 w-32" after={i} />
          </Line>
        </div>
        <Bone className="w-9" after={i} />
      </div>
    ))}
  </div>
)
export const ChannelLoading = ({
  ig,
  brief,
}: {
  ig: boolean
  // Without what the last 24 hours don't have.
  brief: boolean
}) => (
  <Loading what="statistics" className="grid grid-cols-1 gap-4">
    <Line className="mt-2 -mb-1">
      <Bone className="h-2.5 w-52" />
    </Line>
    <div className={tiles}>
      {(ig ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5]).map((i) => (
        <div key={i} className={tile}>
          <Line className="text-caption">
            <Bone className="w-16" after={i} />
          </Line>
          <Line className={figure}>
            <Bone className="h-5 w-20" after={i} />
          </Line>
          <Line className="text-xs">
            <Bone className="w-12" after={i} />
          </Line>
        </div>
      ))}
    </div>
    <div className="flex flex-wrap gap-4">
      {!brief && (
        <Board
          wide
          width="w-20"
          tools={
            <>
              <Bone
                className={
                  'h-8.5 rounded-control max-md:h-10.5 ' + (ig ? 'w-44' : 'w-69')
                }
              />
              <Bone className="h-8.5 w-21 rounded-control max-md:h-9.5" />
            </>
          }
        >
          <ChartLoading />
          <Line className="text-caption">
            <Bone className="w-28" />
          </Line>
        </Board>
      )}
      <Board width="w-28">
        <BestLoading />
      </Board>
      <Board width="w-32">
        <BarsLoading count={ig ? 2 : 5} />
      </Board>
      <Board width="w-40">
        <BarsLoading count={ig ? 4 : 5} />
      </Board>
      {!ig && (
        <>
          <Board width="w-40">
            <BarsLoading count={5} />
          </Board>
          <Board width="w-28">
            <BarsLoading count={2} />
          </Board>
          <Board width="w-36">
            <BarsLoading count={4} />
          </Board>
        </>
      )}
      <Board width="w-24">
        <BarsLoading count={ig ? 6 : 3} />
      </Board>
      {ig && !brief && (
        <Board width="w-36">
          <TimesLoading />
        </Board>
      )}
      {!brief && (
        <Board wide width="w-28">
          <div className={side}>
            {[7, 3, 6].map((count) => (
              <BarsLoading key={count} count={count} />
            ))}
          </div>
        </Board>
      )}
    </div>
    <Board wide width="w-40">
      <VideosLoading />
    </Board>
  </Loading>
)

export const VideoLoading = () => (
  <Loading what="statistics" className="grid grid-cols-1 gap-4">
    {['w-32', 'w-40'].map((width) => (
      <Board
        key={width}
        wide
        width={width}
        tools={<Bone className="h-8.5 w-48 rounded-control max-md:h-10.5" />}
      >
        <ChartLoading />
        <Line className="text-caption">
          <Bone className="w-4/5" />
        </Line>
      </Board>
    ))}
  </Loading>
)

const titles = ['w-52', 'w-40', 'w-60', 'w-44', 'w-56']
const About = ({ i }: { i: number }) => (
  <div className="flex min-w-0 items-center gap-2.75">
    <Bone className="h-12 w-9 rounded-md" after={i} />
    <div className="grid min-w-0 flex-1 grid-cols-1">
      <Line>
        <Bone className={'h-2.5 ' + titles[i]} after={i} />
      </Line>
      <Line className="text-xs">
        <Bone className="w-24" after={i} />
      </Line>
    </div>
  </div>
)
// Cards where the table of posts doesn't fit, like the posts themselves.
export function VideosLoading() {
  const cards = useNarrow()
  if (cards)
    return (
      <div className="list">
        {titles.map((title, i) => (
          <div key={title} className="grid grid-cols-1 gap-2.5 py-3">
            <About i={i} />
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(7.25rem,100%),1fr))] gap-2">
              {[0, 1, 2, 3].map((n) => (
                <div key={n}>
                  <Line className="text-xs">
                    <Bone className="w-14" after={i} />
                  </Line>
                  <Line>
                    <Bone className="h-2.5 w-9" after={i} />
                  </Line>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    )
  const columns =
    'grid grid-cols-[minmax(230px,2.5fr)_repeat(8,minmax(0,1fr))] items-center gap-x-5 py-2 pr-2.5'
  const numbers = [0, 1, 2, 3, 4, 5, 6, 7]
  return (
    <div className="list">
      <div className={columns}>
        <span className="flex h-6 items-center">
          <Bone className="w-10" />
        </span>
        {numbers.map((n) => (
          <Bone key={n} className="w-12 justify-self-end" />
        ))}
      </div>
      {titles.map((title, i) => (
        <div key={title} className={columns}>
          <About i={i} />
          {numbers.map((n) => (
            <Bone key={n} className="w-8 justify-self-end" after={i} />
          ))}
        </div>
      ))}
    </div>
  )
}

export const TimesLoading = () => (
  <>
    <Line>
      <Bone className="w-3/4" />
    </Line>
    {/* The panel makes room for a table by this name. */}
    <div className="times grid grid-cols-[58px_repeat(7,minmax(0,1fr))] items-center gap-0.5 p-0.5 text-2xs">
      <span />
      {[0, 1, 2, 3, 4, 5, 6].map((day) => (
        <Line key={day} className="justify-center">
          <Bone className="w-2" after={day} />
        </Line>
      ))}
      {Array.from({ length: 32 }, (_, i) =>
        i % 8 ? (
          <Bone key={i} className="h-7.5 rounded-[5px]" after={i % 8} />
        ) : (
          <Bone key={i} className="w-10" />
        ),
      )}
    </div>
    <Bone className="h-8.5 w-56 rounded-control max-md:h-9.5" />
  </>
)
