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

const shorts = (
  <svg viewBox="0 0 32 32" className="lucide">
    <path
      fill="currentColor"
      stroke="none"
      d="M19 1.4a7 7 0 0 1 6.5 12.4l-3.1 1.6a7 7 0 0 1 .1 12.3L13 31a7 7 0 0 1-6.5-12.4l3.1-1.7a7 7 0 0 1-.1-12.2Z"
    />
    <path fill="#0f0f0f" stroke="none" d="M13.2 11.2v9.6l8-4.8z" />
  </svg>
)
const status = (
  <div className="status-bar">
    <span>9:41</span>
    <i />
    <svg viewBox="0 0 46 12" fill="currentColor">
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
        <div className="app-top" aria-hidden="true">
          <Search />
          <EllipsisVertical />
        </div>
        <div className="rail" aria-hidden="true">
          <Heart fill="currentColor" />
          <MessageSquareText />
          <Forward />
          <span>
            <RefreshCw />
            Remix
          </span>
          <i className="sound" />
        </div>
        <div className="byline">
          <div>
            <i className="face">{initial(channel)}</i>
            <b dir="auto">{channel}</b>
            <span className="follow">Subscribe</span>
          </div>
          <p className={text.title.trim() ? 'words' : 'words unset'} dir="auto">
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
      <div className="app-top" aria-hidden="true">
        <Plus />
        <b>
          Reels <span>Friends</span>
        </b>
      </div>
      <div className="rail" aria-hidden="true">
        <Heart />
        <MessageCircle />
        <Repeat2 />
        <Send />
        <Ellipsis />
        <i className="sound" />
      </div>
      <div className={open && caption ? 'byline open' : 'byline'}>
        <div>
          <i className="face">{initial(name)}</i>
          <span className="who">
            <b>{name}</b>
            <span>
              <Music2 /> Original audio
            </span>
          </span>
          <span className="follow">Follow</span>
        </div>
        {caption ? (
          <button
            type="button"
            className="words"
            dir="auto"
            aria-expanded={open}
            title={open ? 'Show less' : 'Show the full caption'}
            onClick={() => expand(!open)}
          >
            {caption}
          </button>
        ) : (
          <p className="words unset">Your caption appears here</p>
        )}
      </div>
    </>
  )
}

function Tabs({ p }: { p: Platform }) {
  return (
    <div className="tabs" aria-hidden="true">
      {p === 'youtube' ? (
        <>
          <span>
            <House />
            Home
          </span>
          <span>
            {shorts}
            Shorts
          </span>
          <Plus className="lucide add" />
          <span>
            <ListVideo />
            Subscriptions
          </span>
          <span>
            <CircleUserRound />
            You
          </span>
        </>
      ) : (
        <>
          <House />
          <SquarePlay className="lucide here" />
          <Send />
          <Search />
          <CircleUserRound />
        </>
      )}
    </div>
  )
}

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
        className={'phone ' + target.p + (src ? '' : ' vacant')}
        role="group"
        aria-label={'Preview as ' + target.label}
      >
        <div className="screen">
          {/* The buttons on top of it do the same from the keyboard. */}
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
          <div
            className="feed"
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
                className={ratio > 0.5 && ratio < 0.6 ? 'fills' : ''}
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
              <p className="unplayable" aria-live="polite">
                This browser can’t play this video. You can still save and
                publish it.
              </p>
            )}
            {src && !failed && !playing && ratio > 0 && (
              <Play className="lucide paused" fill="currentColor" />
            )}
          </div>
          {!src && <div className="prompt">{children}</div>}
          {status}
          <Overlay key={target.value} target={target} />
          <div className="line">
            <i style={{ width: length ? (100 * time) / length + '%' : 0 }} />
          </div>
          <Tabs p={target.p} />
        </div>
      </div>
      {src && !failed && (
        <div className="playback">
          <button
            type="button"
            aria-label={playing ? 'Pause video' : 'Play video'}
            onClick={play}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <input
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
          <small>{clock(time)}</small>
          <button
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
