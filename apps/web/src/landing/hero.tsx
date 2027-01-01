import { Clock, Play } from '../shared/icons'
import type { ReactNode } from 'react'
import { PlatformIcon } from '../shared/brand'

// Sized in em, so that the headline scales as one piece.
function Chip({
  name,
  children,
}: {
  name: 'instagram' | 'youtube'
  children: ReactNode
}) {
  return (
    <span className="inline-flex items-center gap-[0.16em] rounded-[0.27em] border border-line bg-surface pt-[0.05em] pr-[0.24em] pb-[0.09em] pl-[0.2em] leading-none shadow-[0_0.03em_0.09em_#0000000f]">
      <PlatformIcon name={name} className="mt-[0.06em] size-[0.74em]" />
      {/* The words line up with the rest of the headline, not the icons. */}
      <span className="self-baseline">{children}</span>
    </span>
  )
}

export function Headline() {
  return (
    <h1 className="text-[calc(6.5*var(--u))] leading-[1.27] font-[640] tracking-[-0.058em] whitespace-nowrap stacked:text-[calc(7.6*var(--u))] small:text-[10.6vw] small:leading-[1.35]">
      One{' '}
      <span
        aria-hidden="true"
        className="still photo2 -mx-[0.02em] inline-grid h-[1.02em] w-[0.7em] rotate-[-7deg] animate-drop place-items-center rounded-[0.15em] border-[length:max(2px,0.035em)] border-surface bg-size-[300%_auto] align-middle -top-[0.09em] relative shadow-[0_0.03em_0.06em_#00000024,0_0.1em_0.25em_#00000026]"
      >
        <Play className="size-[0.27em] text-white" fill="currentColor" />
      </span>{' '}
      upload <br className="hidden small:inline" />
      for <br className="small:hidden" />
      <Chip name="instagram">
        <span className="sr-only">Instagram </span>Reels
      </Chip>{' '}
      <span className="mr-[0.08em] small:mr-0">and</span>{' '}
      <br className="hidden small:inline" />
      <Chip name="youtube">
        <span className="sr-only">YouTube </span>Shorts
      </Chip>
    </h1>
  )
}

// The clip from the headline, as the two posts it becomes. The bottom of each
// is below the edge of the hero, so its text sits higher than in the apps.
export function Posts({
  clip,
}: {
  clip: { caption: string; title: string; ig: string; yt: string }
}) {
  const posts = [
    { name: 'instagram', label: 'Reels', text: clip.caption, time: clip.ig },
    { name: 'youtube', label: 'Shorts', text: clip.title, time: clip.yt },
  ] as const
  return (
    <div className="posts absolute top-(--posts-top) left-1/2 z-2 flex w-(--posts-width) -translate-x-1/2 justify-between">
      {posts.map(({ name, label, text, time }, i) => (
        <div
          key={name}
          className={
            'still photo2 @container relative aspect-9/16 w-[51%] compact:w-[53%] animate-split overflow-hidden rounded-[calc(1.5*var(--u))] border-[length:max(3px,0.24*var(--u))] border-surface bg-size-[300%_auto] text-left text-white shadow-[0_2px_5px_#00000014,0_14px_34px_#00000026] compact:rounded-[20px] ' +
            (i
              ? 'mt-[5%] rotate-[5deg] [--from:-48%]'
              : 'z-1 rotate-[-5deg] [--from:48%]')
          }
        >
          <div className="absolute inset-0 bg-linear-to-t from-[#08090ae6] from-22% to-transparent to-62%" />
          <div className="absolute top-[7cqw] left-[7cqw] flex items-center gap-[0.4em] rounded-[0.7em] bg-white py-[0.3em] pr-[0.65em] pl-[0.45em] text-[length:max(11px,7.6cqw)] font-[640] tracking-[-0.03em] text-[#171717]">
            <PlatformIcon name={name} className="size-[1.3em]" />
            {label}
          </div>
          <div className="absolute inset-x-[8cqw] bottom-[25%]">
            <b className="block text-[length:max(12px,8.6cqw)] leading-[1.2] font-[620] tracking-[-0.02em]">
              {text}
            </b>
            <span className="mt-[0.4em] flex items-center gap-[0.35em] text-[length:max(11px,7.2cqw)] font-medium opacity-90">
              <Clock className="size-[1em]" />
              {time}
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}
