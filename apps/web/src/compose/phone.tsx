import { Pause, Play, Volume2, VolumeX } from '../shared/icons'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Account, Platform } from '../accounts/accounts'
import { initial, parts, useStill } from '../shared/page'
import { Photo } from '../shared/photo'
import { Audio, instagram, youtube } from './app-icons'
import { origin, slider } from './cover'
import {
  channelsFor,
  formatName,
  platforms,
  textFor,
  type Cover,
  type Draft,
  type Text,
} from './draft'

// What the preview shows: a platform, and one of its accounts when they differ.
export type Look = { p: Platform; id?: string }
type Target = Look & {
  value: string
  label: string
  name: string
  text: Text
  // Whether the text is only for this account.
  own?: boolean
}


export function targetsFor(
  d: Draft,
  accounts: Account[] = [],
  offers = platforms,
): Target[] {
  return offers.flatMap((p): Target[] => {
    const live = channelsFor(d, p, accounts).flatMap((c) => {
      const account = accounts.find((a) => a.id === c.id)
      return account ? [{ c, account }] : []
    })
    if (!live.length)
      return [{ p, value: p, label: formatName[p], name: '', text: d }]
    return live.map(({ c, account }) => ({
      p,
      id: c.id,
      value: p + ':' + c.id,
      label:
        live.length > 1
          ? formatName[p].split(' ')[1] + ', ' + account.label
          : formatName[p],
      name: account.label,
      text: textFor(d, c.custom),
      own: !!c.custom,
    }))
  })
}
// An account may have been unticked since it was looked at, or its platform may
// no longer be shown.
export const targetFor = (targets: Target[], look: Look) =>
  targets.find((t) => t.p === look.p && t.id === look.id) ??
  targets.find((t) => t.p === look.p) ??
  targets[0]

// The phone is a black device in both themes, and so are the apps on it. Sizes
// inside follow its width. The app steps back until there's a video to show.
const app = 'in-[.vacant]:opacity-45 max-md:in-[.vacant]:hidden '
const icon = 'size-[1.8em]'
const tabIcon = 'size-[2.4em]'
// The faint edge keeps a dark photo apart from the black around it.
const round =
  'relative grid flex-none place-items-center overflow-hidden rounded-full has-[img]:after:absolute has-[img]:after:inset-0 has-[img]:after:rounded-full has-[img]:after:shadow-[inset_0_0_0_1px_#ffffff26] '
const face = round + 'bg-[#6b6c73] font-semibold uppercase not-italic '
const follow =
  'flex-none border px-[0.8em] text-[0.9em] font-semibold '
const words = 'm-0 overflow-hidden text-left text-[0.95em] font-[450] text-white '
const sound =
  'grid size-[2em] place-items-center rounded-[0.45em] border-[0.13em] border-white bg-[linear-gradient(135deg,#7a7b82,#35363a)]'
const top =
  app +
  'pointer-events-none absolute inset-x-[0.8em] top-[3.8em] flex items-center '
const rail =
  app +
  'rail pointer-events-none absolute grid justify-items-center '
const byline =
  app + 'absolute right-[4.2em] left-[1em] isolate grid gap-[0.7em] '
// Proportions and corners are measured from Apple's drawing of the iPhone 18
// Pro Max. Every layer shares the screen's curve, so its radius is the screen's
// plus the distance between them. The frame is 9px: 4 of metal, 5 of glass.
const curve = '[corner-shape:superellipse(1.3)] '
const key =
  'absolute w-1 rounded-l-[1.5px] bg-[linear-gradient(90deg,#2a2b2e_12%,#8d8e94_30%,#5a5b60_50%)] shadow-[inset_0_0.5px_0_#1c1c1f,inset_0_-0.5px_0_#1c1c1f] '
const antenna = 'absolute inset-x-0 h-1 bg-[#5f6066] '
const housing = (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute inset-0 max-md:in-[.vacant]:hidden"
  >
    <i className={key + '-left-0.5 top-[18.9%] h-[4.2%]'} />
    <i className={key + '-left-0.5 top-[26.2%] h-[6.9%]'} />
    <i className={key + '-left-0.5 top-[34.9%] h-[6.9%]'} />
    <i className={key + '-right-0.5 top-[28.6%] h-[10.9%] -scale-x-100'} />
    {/* The metal is dark where it curves away and bright along its ridge. */}
    <div
      className={
        curve +
        'absolute inset-0 overflow-hidden rounded-[calc(var(--corner)+9px)] bg-[linear-gradient(#a9aab0,#85868c_30%,#7b7c82_70%,#96979d)] shadow-[0_0_0_0.5px_#ffffff26,0_2px_4px_-1px_#0003,0_18px_32px_-14px_#0006]'
      }
    >
      <i className={antenna + 'top-[10.6%]'} />
      <i className={antenna + 'bottom-[10.6%]'} />
      <div
        className={
          curve +
          'absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_1px_#2f3034]'
        }
      />
      <div
        className={
          curve +
          'absolute inset-[2.5px] rounded-[calc(var(--corner)+6.5px)] bg-black shadow-[inset_0_0_0_1px_#56575d,inset_0_0_1px_1.5px_#0b0b0c,inset_0_0_1px_2.5px_#27282b]'
        }
      />
      {/* The earpiece, a slot along the edge of the glass. */}
      <i className="absolute top-[4.5px] left-1/2 h-[1.5px] w-[37%] -translate-x-1/2 rounded-b-[1px] bg-black shadow-[0_0.5px_0_#3a3b3f]" />
    </div>
  </div>
)

const status = (
  <div className="pointer-events-none absolute inset-x-0 top-[0.76em] grid grid-cols-[1fr_5.25em_1fr] items-center justify-items-center font-semibold max-md:in-[.vacant]:hidden">
    <span className="translate-y-[0.13em]">9:41</span>
    <i className="relative h-[2.06em] w-full rounded-full bg-black">
      <i className="absolute top-1/2 right-[1.03em] size-[0.95em] translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle_at_42%_38%,#32374d_0%,#161a29_16%,#060710_33%,#0f1119_48%,#050507_65%)]" />
    </i>
    <svg className="w-[4.6em]" viewBox="0 0 69 12.5" fill="currentColor">
      <path d="M.8 7.6h1.6q.8 0 .8.8v2.4q0 .8-.8.8H.8q-.8 0-.8-.8V8.4q0-.8.8-.8zM5.4 5.3H7q.8 0 .8.8v4.7q0 .8-.8.8H5.4q-.8 0-.8-.8V6.1q0-.8.8-.8zM10 2.9h1.6q.8 0 .8.8v7.1q0 .8-.8.8H10q-.8 0-.8-.8V3.7q0-.8.8-.8zM14.6.5h1.6q.8 0 .8.8v9.5q0 .8-.8.8h-1.6q-.8 0-.8-.8V1.3q0-.8.8-.8z" />
      <path
        d="M23.2 4.4a9.8 9.8 0 0 1 13.6 0M25.7 7.1a6.2 6.2 0 0 1 8.6 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="M27.5 9.2a3.6 3.6 0 0 1 5 0L30 11.8z" />
      <rect
        x="43.5"
        y=".9"
        width="22"
        height="10.6"
        rx="3.4"
        fill="none"
        stroke="currentColor"
        opacity=".45"
      />
      <rect x="45.1" y="2.5" width="18.8" height="7.4" rx="2" />
      <path d="M67 4.4V8c.8-.3 1.3-1 1.3-1.8S67.8 4.7 67 4.4z" opacity=".5" />
    </svg>
  </div>
)

// The controls each app draws over a video, after their 2026 players.
function Overlay({ target, photo }: { target: Target; photo?: string | null }) {
  const [open, expand] = useState(false)
  const { p, text } = target
  if (p === 'youtube') {
    const { title, handle } = parts(target.name || 'Your channel @yourchannel')
    return (
      <>
        <div className={top + 'justify-end gap-[1.4em]'} aria-hidden="true">
          <youtube.Search className={icon} />
          <youtube.More className={icon} />
        </div>
        <div
          className={rail + 'right-[1em] bottom-[5.9em] gap-[1.45em]'}
          aria-hidden="true"
        >
          <youtube.Like className={icon} />
          <youtube.Comment className={icon} />
          <youtube.Share className={icon} />
          <span className="grid justify-items-center gap-[0.2em] text-[0.8em] font-semibold">
            <youtube.Remix className="size-[2.25em]" />
            Remix
          </span>
          <i className={sound}><Audio className="size-[1.25em]" /></i>
        </div>
        <div className={byline + 'bottom-[5.9em]'}>
          <div className="flex min-w-0 items-center gap-[0.6em]">
            <i className={face + 'size-[2em]'}>
              <Photo src={photo}>{initial(title)}</Photo>
            </i>
            {/* Shorts names a channel by its handle only. */}
            <b className="min-w-0 truncate" dir="auto">{handle || title}</b>
            <span className={follow + 'rounded-[2em] border-white bg-white py-[0.35em] text-[#0f0f0f]'}>Subscribe</span>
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
  if (p === 'linkedin') {
    const post = text.commentary?.trim()
    return (
      <div className={app + 'absolute inset-x-[1em] bottom-[2.6em] grid gap-[0.7em]'}>
        <div className="flex min-w-0 items-center gap-[0.6em]">
          <i className={face + 'size-[2.4em]'}>
            <Photo src={photo}>{initial(target.name || 'You')}</Photo>
          </i>
          <b className="min-w-0 truncate" dir="auto">{target.name || 'Your name'}</b>
        </div>
        <p className={words + 'line-clamp-3 whitespace-pre-wrap ' + (post ? '' : 'opacity-65')} dir="auto">
          {post || 'Your text appears here'}
        </p>
        <div className="flex justify-between text-[0.85em] font-semibold" aria-hidden="true">
          <span>Like</span>
          <span>Comment</span>
          <span>Repost</span>
          <span>Send</span>
        </div>
      </div>
    )
  }
  const name = target.name.replace(/^@/, '') || 'your_account'
  const caption = text.caption.trim()
  return (
    <>
      <div className={top + 'justify-between'} aria-hidden="true">
        <instagram.Plus className={icon} />
        <b className="text-[1.2em] font-semibold">
          Reels <span className="ml-[0.4em] opacity-65">Friends</span>
        </b>
        <instagram.Tune className={icon} />
      </div>
      <div
        className={rail + 'right-[0.7em] bottom-[6.6em] gap-[0.95em]'}
        aria-hidden="true"
      >
        <instagram.Like className={icon} />
        <instagram.Comment className={icon} />
        <instagram.Repost className={icon} />
        <instagram.Share className={icon} />
        <i className={sound}><Audio className="size-[1.25em]" /></i>
      </div>
      <div
        className={
          byline +
          'bottom-[6.6em] ' +
          (open && caption
            ? 'open before:pointer-events-none before:absolute before:inset-[-4em_-5em_-6.6em_-1em] before:-z-1 before:bg-[linear-gradient(#0000,#000b_4em)]'
            : '')
        }
      >
        <div className="flex min-w-0 items-center gap-[0.6em]">
          <i className={face + 'size-[2em]'}>
            <Photo src={photo}>{initial(name)}</Photo>
          </i>
          <b className="min-w-0 truncate text-[0.95em] font-semibold">{name}</b>
          <span className={follow + 'rounded-[0.6em] border-[#ffffff80] py-[0.2em]'}>Follow</span>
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
// The bar every iPhone has at the bottom, to swipe an app away.
const swipe =
  'after:absolute after:bottom-[0.45em] after:left-1/2 after:h-[0.3em] after:w-[8.5em] after:-translate-x-1/2 after:rounded-[1em] after:bg-white '
function Tabs({ target, photo }: { target: Target; photo?: string | null }) {
  // Its player has none.
  if (target.p === 'linkedin')
    return (
      <div
        className={app + swipe + 'pointer-events-none absolute inset-x-0 bottom-0'}
        aria-hidden="true"
      />
    )
  if (target.p === 'youtube')
    return (
      <div
        className={
          app +
          swipe +
          'relative flex h-[4.6em] items-start justify-around bg-[#0f0f0f] px-[0.4em] pt-[0.45em]'
        }
        aria-hidden="true"
      >
        <span className={tab}>
          <youtube.Home className={tabIcon} />
          Home
        </span>
        <span className={tab}>
          <youtube.Shorts className={tabIcon} />
          Shorts
        </span>
        <span className="grid size-[2.1em] place-items-center rounded-full bg-[#ffffff1f]">
          <youtube.Create className="size-[1.4em]" />
        </span>
        <span className={tab}>
          <youtube.Subscriptions className={tabIcon} />
          Subscriptions
        </span>
        <span className={tab}>
          <i className={face + 'size-[2.4em]'}>
            <Photo src={photo}>{initial(target.name || 'Your channel')}</Photo>
          </i>
          You
        </span>
      </div>
    )
  // Its glass bar floats over the video.
  return (
    <div
      className={
        app +
        swipe +
        'pointer-events-none absolute inset-x-0 bottom-0 px-[1.6em] pb-[1.35em]'
      }
      aria-hidden="true"
    >
      <div className="flex h-[3.55em] items-center justify-between rounded-full bg-[#3a3c3ecc] px-[0.12em] shadow-[inset_0_0_0_1px_#ffffff1f] backdrop-blur-md">
        <span className={pill}>
          <instagram.Home className={barIcon} />
        </span>
        <span className={pill + ' bg-[#ffffff1f]'}>
          <instagram.Reels className={barIcon} />
        </span>
        <span className={pill}>
          <instagram.Share className={barIcon} />
        </span>
        <span className={pill}>
          <instagram.Search className={barIcon} />
        </span>
        <span className={pill}>
          <i className={round + 'size-[1.8em]'}>
            <Photo src={photo}>
              <instagram.Profile className={barIcon} />
            </Photo>
          </i>
        </span>
      </div>
    </div>
  )
}
const pill = 'grid h-[3.3em] w-[4.05em] place-items-center rounded-full'
const barIcon = 'size-[1.6em]'

const control =
  'size-8 flex-none rounded-control text-muted hover:bg-soft hover:text-ink max-md:size-10.5'
const clock = (s: number) =>
  Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')

// A phone playing the post. The video comes straight from the person's device
// when they just picked it, so there's nothing to wait for.
export function Phone({
  target,
  photo,
  src,
  cover,
  corner,
  shown,
  broken,
  children,
}: {
  target: Target
  // The person's own. The platforms' photos of their accounts aren't stored.
  photo?: string | null
  src: string
  // The image people see until the video plays.
  cover?: Cover | null
  // Goes on the screen, over the video.
  corner?: ReactNode
  // Whether the page with the phone is the one on screen.
  shown: boolean
  // The local file can't be read anymore. Returns whether there's a fallback.
  broken: () => boolean
  // Shown on the screen until there is a video.
  children: ReactNode
}) {
  const video = useRef<HTMLVideoElement>(null)
  const reducedMotion = useStill()
  const [playing, setPlaying] = useState(false)
  const [muted, mute] = useState(true)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(0)
  const [ratio, setRatio] = useState(0)
  const [failed, fail] = useState(false)
  // The image that made way for the video, or that can't be shown.
  const [passed, pass] = useState('')
  const still = !playing && cover && cover.id !== passed ? cover : undefined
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
        className={
          'phone @container relative w-full p-2.25 text-left text-white [--corner:14.8cqw] supports-[corner-shape:round]:[--corner:17.4cqw] ' +
          (src
            ? 'max-md:max-w-68'
            : 'vacant max-md:rounded-[14px] max-md:p-0')
        }
        role="group"
        aria-label={'Preview as ' + target.label}
      >
        {housing}
        <div className={curve + 'screen relative flex aspect-[1320/2868] flex-col overflow-hidden rounded-(--corner) bg-black text-[4.25cqw] leading-[1.35] in-[.dragging]:shadow-[0_0_0_2px_var(--accent)] max-md:in-[.vacant]:aspect-auto max-md:in-[.vacant]:h-57.5 max-md:in-[.vacant]:rounded-[inherit] max-md:in-[.vacant]:[corner-shape:round]'}>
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
                autoPlay={local && shown && !reducedMotion}
                onPlay={() => {
                  setPlaying(true)
                  if (cover) pass(cover.id)
                }}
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
            {src && still && !failed && (
              <img
                className="absolute inset-0 size-full object-cover"
                decoding="async"
                src={'/api/media/' + still.id}
                alt={origin(still)}
                onError={() => pass(still.id)}
              />
            )}
            {failed && (
              <p className="unplayable absolute inset-x-[2em] top-[30%] text-center text-[max(1em,12px)] text-white" aria-live="polite">
                This browser can’t play this video. You can still save and
                publish it.
              </p>
            )}
          </div>
          {src && !failed && !playing && ratio > 0 && (
            <Play className="pointer-events-none absolute top-1/2 left-1/2 size-[3.8em] -translate-1/2 stroke-[1.9] opacity-85" fill="currentColor" />
          )}
          {!src && (
            // In the middle of the video, which YouTube ends above its tab bar.
            <div
              className={
                'prompt absolute inset-x-[3.6em] z-1 grid -translate-y-1/2 justify-items-center gap-1.25 text-center text-sm max-md:top-1/2 ' +
                (target.p === 'youtube' ? 'top-[44%]' : 'top-1/2')
              }
            >
              {children}
            </div>
          )}
          {status}
          <Overlay key={target.value} target={target} photo={photo} />
          {corner}
          <div
            className={
              'bg-[#ffffff40] max-md:in-[.vacant]:hidden ' +
              (target.p === 'youtube'
                ? 'h-[0.2em]'
                : 'pointer-events-none absolute inset-x-[1em] h-[0.15em] overflow-hidden rounded-full ' +
                  // LinkedIn's is below its text.
                  (target.p === 'linkedin' ? 'bottom-[1.8em]' : 'bottom-[5.5em]'))
            }
          >
            <i
              className={
                'block h-full w-full origin-left ' +
                (target.p === 'youtube' ? 'bg-[#f03]' : 'bg-white')
              }
              style={{
                transform: `scaleX(${length ? time / length : 0})`,
              }}
            />
          </div>
          <Tabs target={target} photo={photo} />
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
              if (cover) pass(cover.id)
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
