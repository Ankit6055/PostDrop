import { Bone, Loading } from '../shared/skeleton'
import { tile } from './parts'
import { tiles } from './table'

// The numbers of an account's row, and the line beside them.
export const NumbersLoading = () => (
  <>
    <div className="grid grid-cols-3 gap-x-3.5 max-lg:[grid-area:2/1]">
      {['w-12', 'w-16', 'w-20'].map((width, i) => (
        <div key={i} className="grid content-center gap-2.5">
          <Bone className={width} after={i} />
          <Bone className="h-3 w-10" after={i} />
          <Bone className="w-12 lg:hidden" after={i} />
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
        </div>
        <div className="grid min-h-16.5 grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_120px_16px] items-center gap-x-5 gap-y-3.5 px-4 py-2.5 max-lg:min-h-32 max-lg:grid-cols-[minmax(0,1fr)_16px]">
          <div className="grid grid-cols-1 gap-2.5">
            <Bone className="h-2.5 w-36" after={i} />
            <Bone className="w-24" after={i} />
          </div>
          <NumbersLoading />
        </div>
      </div>
    ))}
  </Loading>
)

const heights = [34, 52, 41, 66, 58, 82, 47, 61, 90, 72, 55, 78, 64, 86]
const Heading = ({ width }: { width: string }) => (
  <div className="flex min-h-8.5 items-center">
    <Bone className={'h-2.5 ' + width} />
  </div>
)
export const ChannelLoading = ({ count }: { count: number }) => (
  <Loading what="statistics" className="grid grid-cols-1 gap-4">
    <div className={tiles}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={tile + 'gap-3.5! max-md:gap-3!'}>
          <Bone className="mt-1.5 w-16" after={i} />
          <Bone className="h-5 w-20" after={i} />
          <Bone className="w-12" after={i} />
        </div>
      ))}
    </div>
    <div className="card grid gap-3 px-4 pt-3.5 pb-4">
      <Heading width="w-24" />
      <div className="flex h-56 items-end gap-[2%] border-b border-line">
        {heights.map((height, i) => (
          <span key={i} className="flex-1" style={{ height: height + '%' }}>
            <Bone className="h-full rounded-b-none" after={i} />
          </span>
        ))}
      </div>
    </div>
    <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
      {['w-32', 'w-24'].map((width) => (
        <div key={width} className="card grid gap-3 px-4 pt-3.5 pb-4">
          <Heading width={width} />
          {['w-full', 'w-3/4', 'w-1/2'].map((size, i) => (
            <div key={size} className="grid gap-2.5 py-1">
              <Bone className="w-28" after={i} />
              <Bone className={'h-1.5 ' + size} after={i} />
            </div>
          ))}
        </div>
      ))}
    </div>
  </Loading>
)

export const VideosLoading = () => (
  <Loading what="posts" className="list">
    {['w-52', 'w-40', 'w-60', 'w-44'].map((width, i) => (
      <div key={width} className="flex min-h-15 items-center gap-6">
        <div className="mr-auto grid min-w-0 flex-1 grid-cols-1 gap-2.5">
          <Bone className={'h-2.5 ' + width} after={i} />
          <Bone className="w-24" after={i} />
        </div>
        {[0, 1, 2, 3].map((n) => (
          <Bone key={n} className="w-10 max-lg:hidden" after={i} />
        ))}
      </div>
    ))}
  </Loading>
)

export const TimesLoading = () => (
  <Loading what="best times" className="grid gap-3">
    <Bone className="my-1.5 w-3/4" />
    <div className="grid grid-cols-7 gap-0.5">
      {Array.from({ length: 28 }, (_, i) => (
        <Bone key={i} className="h-7.5 rounded-[5px]" after={i % 7} />
      ))}
    </div>
  </Loading>
)
