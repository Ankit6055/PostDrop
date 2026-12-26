import {
  CircleUserRound,
  Ellipsis,
  EllipsisVertical,
  Forward,
  Heart,
  House,
  ListVideo,
  MessageCircle,
  MessageSquareText,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat2,
  Search,
  Send,
  SquarePlay,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Account, Platform } from '../accounts/accounts'
import { initial } from '../shared/page'
import { slider } from './cover'
import { channelsFor, platforms, type Draft, type Text } from './draft'

// What the preview shows: a platform, and one of its accounts when they differ.
export type Look = { p: Platform; id?: string }
type Target = Look & { value: string; label: string; name: string; text: Text }

const format = { instagram: 'Instagram Reel', youtube: 'YouTube Short' }

export function targetsFor(d: Draft, accounts: Account[] = []): Target[] {
  return platforms.flatMap((p): Target[] => {
    const live = channelsFor(d, p, accounts).flatMap((c) => {
      const account = accounts.find((a) => a.id === c.id)
      return account ? [{ c, account }] : []
    })
    if (!live.length)
      return [{ p, value: p, label: format[p], name: '', text: d }]
    return live.map(({ c, account }) => ({
      p,
      id: c.id,
      value: p + ':' + c.id,
      label:
        live.length > 1
          ? format[p].split(' ')[1] + ', ' + account.label
          : format[p],
      name: account.label,
      text: { ...d, ...c.custom },
    }))
  })
}
// An account may have been unticked since it was looked at.
export const targetFor = (targets: Target[], look: Look) =>
  targets.find((t) => t.p === look.p && t.id === look.id) ??
  targets.find((t) => t.p === look.p)!

// The phone is a black device in both themes, and so are the apps on it. Sizes
// inside follow its width. The app steps back until there's a video to show.
const app = 'in-[.vacant]:opacity-45 max-md:in-[.vacant]:hidden '
const icon = 'size-[1.95em] stroke-[1.9]'
const tabIcon = 'size-[2.4em] stroke-[1.9]'
const face =
  'grid size-[2.2em] flex-none place-items-center rounded-full bg-[#6b6c73] font-semibold uppercase not-italic'
const follow =
  'flex-none border px-[0.75em] py-[0.25em] text-[0.92em] font-semibold '
const words = 'm-0 overflow-hidden text-left text-[1em] font-[450] text-white '
const sound =
  'size-[2em] rounded-[0.5em] border-[0.14em] border-white bg-[linear-gradient(135deg,#7a7b82,#35363a)]'
const top =
  app +
  'pointer-events-none absolute inset-x-[1.1em] top-[3.8em] flex items-center gap-[1.1em] '
const rail =
  app +
  'rail pointer-events-none absolute right-[0.8em] bottom-[6em] grid justify-items-center gap-[1.35em]'
const byline =
  app + 'absolute right-[4.2em] bottom-[5.4em] left-[1em] isolate grid gap-[0.6em] '
const shorts = (
  <svg viewBox="0 0 32 32" className={'lucide ' + tabIcon}>
    <path
      fill="currentColor"
      stroke="none"
      d="M19 1.4a7 7 0 0 1 6.5 12.4l-3.1 1.6a7 7 0 0 1 .1 12.3L13 31a7 7 0 0 1-6.5-12.4l3.1-1.7a7 7 0 0 1-.1-12.2Z"
    />
    <path fill="#0f0f0f" stroke="none" d="M13.2 11.2v9.6l8-4.8z" />
  </svg>
)
const status = (
  <div className="pointer-events-none absolute top-[1em] right-[1.7em] left-[2em] flex items-center justify-between font-semibold max-md:in-[.vacant]:hidden">
    <span>9:41</span>
    <i className="absolute left-1/2 h-[1.95em] w-[6.6em] translate-x-[calc(-50%-0.15em)] rounded-[1em] bg-black" />
    <svg className="w-[3.7em]" viewBox="0 0 46 12" fill="currentColor">
      <path d="M0 8h3v4H0zM4.5 5.5h3V12h-3zM9 3h3v9H9zM13.5 0h3v12h-3z" />
      <rect x="22" y=".5" width="20" height="11" rx="3" opacity=".45" />
      <rect x="23.5" y="2" width="17" height="8" rx="1.8" />
      <path d="M43.5 4v4c1.2-.4 1.8-1.1 1.8-2s-.6-1.6-1.8-2z" />
    </svg>
  </div>
)

// The controls each app draws over a video, after their 2026 players.
function Overlay({ target }: { target: Target }) {
  const [open, expand] = useState(false)
  const { p, text } = target
  if (p === 'youtube') {
    const channel = target.name || 'Your channel'
    return (
      <>
        <div className={top + 'justify-end'} aria-hidden="true">
          <Search className={icon} />
          <EllipsisVertical className={icon} />
        </div>
        <div className={rail} aria-hidden="true">
          <Heart className={icon} fill="currentColor" />
          <MessageSquareText className={icon} />
          <Forward className={icon} />
          <span className="grid justify-items-center text-[0.8em] font-semibold">
            <RefreshCw className="size-[2.4em] stroke-[1.9]" />
            Remix
          </span>
          <i className={sound} />
        </div>
        <div className={byline}>
          <div className="flex min-w-0 items-center gap-[0.6em]">
            <i className={face}>{initial(channel)}</i>
            <b className="min-w-0 truncate" dir="auto">{channel}</b>
            <span className={follow + 'rounded-[2em] border-white bg-white text-[#0f0f0f]'}>Subscribe</span>
          </div>
          <p className={
              words +
              'line-clamp-2 ' +
              (text.title.trim() ? '' : 'opacity-65')
            } dir="auto">
            {text.title.trim() || 'Your title appears here'}
          </p>
        </div>
      </>
    )
  }
  const name = target.name.replace(/^@/, '') || 'your_account'
  const caption = text.caption.trim()
  return (
    <>
      <div className={top} aria-hidden="true">
        <Plus className={icon} />
        <b className="mx-auto pr-[2em] text-[1.25em]">
          Reels <span className="ml-[0.5em] opacity-60">Friends</span>
        </b>
      </div>
      <div className={rail} aria-hidden="true">
        <Heart className={icon} />
        <MessageCircle className={icon} />
        <Repeat2 className={icon} />
        <Send className={icon} />
        <Ellipsis className={icon} />
        <i className={sound} />
      </div>
      <div
        className={
          byline +
          (open && caption
            ? 'open before:pointer-events-none before:absolute before:inset-[-4em_-5em_-1em_-1em] before:-z-1 before:bg-[linear-gradient(#0000,#000b_4em)]'
            : '')
        }
      >
        <div className="flex min-w-0 items-center gap-[0.6em]">
          <i className={face}>{initial(name)}</i>
          <span className="grid min-w-0 leading-tight">
            <b className="min-w-0 truncate">{name}</b>
            <span className="flex items-center gap-[0.25em] text-[0.82em] whitespace-nowrap">
              <Music2 className="size-[1.05em] stroke-[1.9]" /> Original audio
            </span>
          </span>
          <span className={follow + 'rounded-[0.6em] border-[#ffffffa6]'}>Follow</span>
        </div>
        {caption ? (
          <button
            type="button"
            className={
              words +
              'block hover:text-white ' +
              (open
                ? 'max-h-[16em] overflow-y-auto whitespace-pre-wrap'
                : 'text-ellipsis whitespace-nowrap')
            }
            dir="auto"
            aria-expanded={open}
            title={open ? 'Show less' : 'Show the full caption'}
            onClick={() => expand(!open)}
          >
            {caption}
          </button>
        ) : (
          <p className={words + 'block text-ellipsis whitespace-nowrap opacity-65'}>Your caption appears here</p>
        )}
      </div>
    </>
  )
}

const tab =
  'grid w-[4.4em] justify-items-center text-[0.7em] tracking-[-0.02em] whitespace-nowrap'
function Tabs({ p }: { p: Platform }) {
  return (
    <div
      className={
        app +
        'relative flex h-[4.6em] items-start justify-around px-[0.4em] after:absolute after:bottom-[0.45em] after:left-1/2 after:h-[0.3em] after:w-[8.5em] after:-translate-x-1/2 after:rounded-[1em] after:bg-white ' +
        (p === 'youtube' ? 'bg-[#0f0f0f] pt-[0.55em]' : 'pt-[0.75em]')
      }
      aria-hidden="true"
    >
      {p === 'youtube' ? (
        <>
          <span className={tab}>
            <House className={tabIcon} />
            Home
          </span>
          <span className={tab}>
            {shorts}
            Shorts
          </span>
          <Plus className="size-[2.2em] rounded-full bg-[#ffffff26] stroke-[1.9] p-[0.3em]" />
          <span className={tab}>
            <ListVideo className={tabIcon} />
            Subscriptions
          </span>
          <span className={tab}>
            <CircleUserRound className={tabIcon} />
            You
          </span>
        </>
      ) : (
        <>
          <House className={icon} />
          <SquarePlay className={icon + ' fill-white stroke-black'} />
          <Send className={icon} />
          <Search className={icon} />
          <CircleUserRound className={icon} />
        </>
      )}
    </div>
  )
}

const control =
  'size-8 flex-none rounded-control text-muted hover:bg-soft hover:text-ink max-md:size-10.5'
const clock = (s: number) =>
  Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')

// A phone playing the post. The video comes straight from the person's device
// when they just picked it, so there's nothing to wait for.
export function Phone({
  target,
  src,
  shown,
  broken,
  children,
}: {
  target: Target
  src: string
  // Whether the page with the phone is the one on screen.
  shown: boolean
  // The local file can't be read anymore. Returns whether there's a fallback.
  broken: () => boolean
  // Shown on the screen until there is a video.
  children: ReactNode
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, mute] = useState(true)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(0)
  const [ratio, setRatio] = useState(0)
  const [failed, fail] = useState(false)
  const local = src.startsWith('blob:')
  useEffect(() => {
    if (!shown) video.current?.pause()
  }, [shown])
  const play = () => {
    const v = video.current
    if (!v || failed) return
    if (v.paused) v.play().catch(() => {})
    else v.pause()
  }
  const unreadable = () => {
    if (!broken()) fail(true)
  }
  return (
    <>
      <div
        // The buttons on its sides are drawn behind it. Before there's a video,
        // a whole phone would only push the form away on a small screen.
        className={
          'phone @container relative w-full rounded-[46px] bg-[#050506] p-2.25 text-left text-white shadow-[inset_0_0_0_1px_#000,inset_0_0_0_3px_#55565b,inset_0_0_0_4px_#1d1d20,0_0_0_1px_#ffffff1f,0_14px_30px_-12px_#00000059] before:absolute before:top-[19%] before:-left-0.75 before:-z-1 before:h-[7%] before:w-1 before:rounded-xs before:bg-[#55565b] before:shadow-[0_54px_#55565b] after:absolute after:top-[23%] after:-right-0.75 after:-z-1 after:h-[12%] after:w-1 after:rounded-xs after:bg-[#55565b] ' +
          (src
            ? 'max-md:max-w-68'
            : 'vacant max-md:rounded-[14px] max-md:p-0 max-md:before:hidden max-md:after:hidden')
        }
        role="group"
        aria-label={'Preview as ' + target.label}
      >
        <div className="screen relative flex aspect-[9/19.3] flex-col overflow-hidden rounded-[37px] bg-black text-[4.25cqw] leading-[1.35] in-[.dragging]:shadow-[0_0_0_2px_var(--accent)] max-md:in-[.vacant]:aspect-auto max-md:in-[.vacant]:h-57.5 max-md:in-[.vacant]:rounded-[inherit]">
          {/* The buttons on top of it do the same from the keyboard. */}
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
          <div
            className="feed relative min-h-0 flex-1 cursor-pointer after:pointer-events-none after:absolute after:inset-0 after:bg-[linear-gradient(#0006,#0000_17%_62%,#000a)] in-[.vacant]:bg-[linear-gradient(#2a2b2f,#17181a)]"
            onClick={(e) => {
              if (src) return play()
              // All of the empty screen opens the file picker.
              e.currentTarget.parentElement
                ?.querySelector<HTMLInputElement>('input[type=file]')
                ?.click()
            }}
          >
            {src && (
              <video
                ref={video}
                /* The time makes Safari draw the first frame before playing. */
                src={src + '#t=0.001'}
                /* Phones are a bit taller than 9:16, so the apps fill the
                   screen. Other shapes keep black bars. */
                className={
                  'absolute inset-0 size-full ' +
                  (ratio > 0.5 && ratio < 0.6 ? 'object-cover' : 'object-contain')
                }
                playsInline
                loop
                muted={muted}
                preload="metadata"
                /* A saved video could be large, so it waits for a tap. */
                autoPlay={
                  local &&
                  shown &&
                  !matchMedia('(prefers-reduced-motion: reduce)').matches
                }
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget
                  // Some browsers play the sound of a format they can't show.
                  if (!v.videoWidth) return unreadable()
                  setLength(Number.isFinite(v.duration) ? v.duration : 0)
                  setRatio(v.videoWidth / v.videoHeight)
                }}
                onError={unreadable}
              />
            )}
            {failed && (
              <p className="unplayable absolute inset-x-[2em] top-[30%] text-center text-[max(1em,12px)] text-white" aria-live="polite">
                This browser can’t play this video. You can still save and
                publish it.
              </p>
            )}
            {src && !failed && !playing && ratio > 0 && (
              <Play className="pointer-events-none absolute top-[46%] left-1/2 size-[3.8em] -translate-1/2 stroke-[1.9] opacity-85" fill="currentColor" />
            )}
          </div>
          {!src && (
            // In the middle of the video, above the app's tab bar.
            <div className="prompt absolute inset-x-[3.6em] top-[44%] z-1 grid -translate-y-1/2 justify-items-center gap-1.25 text-center text-sm max-md:top-1/2">
              {children}
            </div>
          )}
          {status}
          <Overlay key={target.value} target={target} />
          <div className="h-[0.2em] bg-[#ffffff40] max-md:in-[.vacant]:hidden">
            <i
              className={
                'block h-full ' +
                (target.p === 'youtube' ? 'bg-[#f03]' : 'bg-white')
              }
              style={{ width: length ? (100 * time) / length + '%' : 0 }} />
          </div>
          <Tabs p={target.p} />
        </div>
      </div>
      {src && !failed && (
        <div className="flex w-full items-center gap-1.5">
          <button
            className={control}
            type="button"
            aria-label={playing ? 'Pause video' : 'Play video'}
            onClick={play}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <input
            className={slider}
            type="range"
            aria-label="Position in the video"
            aria-valuetext={clock(time) + ' of ' + clock(length)}
            min={0}
            max={length || 1}
            step={0.1}
            value={Math.min(time, length || 1)}
            onChange={(e) => {
              const to = Number(e.target.value)
              if (video.current) video.current.currentTime = to
              setTime(to)
            }}
          />
          <small className="tabular-nums">{clock(time)}</small>
          <button
            className={control}
            type="button"
            aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
            onClick={() => mute(!muted)}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
        </div>
      )}
    </>
  )
}
