import { Film } from '../shared/icons'
import { useState } from 'react'
import type { Post } from '../../../api/src/insights/statistics'
import { amount } from './metrics'

export const formats = {
  short: { one: 'Short', all: 'Shorts' },
  video: { one: 'Video', all: 'Videos' },
  live: { one: 'Live', all: 'Live' },
}
const states = { private: 'Private', unlisted: 'Unlisted', live: 'Live now' }
export const titleOf = (p: Post) =>
  p.title.trim() || (p.kind === 'story' ? 'Story' : 'Untitled post')
// What it is, whose, and who can see it, where that isn't the usual.
export const kindOf = (p: Post) =>
  [
    p.kind === 'post' && 'Post',
    p.format && p.format !== 'other' && formats[p.format].one,
    p.by && 'By @' + p.by,
    p.state && states[p.state],
    p.state === 'live' &&
      p.stats.watching != null &&
      amount(p.stats.watching) + ' watching',
  ].filter(Boolean)
// YouTube has the counters at once, and everything else once it has counted.
export const later = 'More numbers in 2–3 days'
// Posts that are still taking off say nothing about how one usually does.
export const settled = (p: Post) => p.at < Date.now() - 48 * 3600000

export function Thumb({ src }: { src: string }) {
  // Addresses from the platforms stop working after a while.
  const [broken, breaks] = useState('')
  return (
    <span className="grid h-12 w-9 flex-none place-items-center overflow-hidden rounded-md bg-soft text-muted">
      {src && broken !== src ? (
        <img
          className="size-full object-cover"
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => breaks(src)}
        />
      ) : (
        <Film />
      )}
    </span>
  )
}
