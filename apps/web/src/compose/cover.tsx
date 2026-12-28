import { Film, Image as Picture, ImageUp, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Account, Platform } from '../accounts/accounts'
import { api } from '../shared/api'
import { PlatformIcon } from '../shared/brand'
import {
  allOwn,
  platformName,
  platforms,
  shownText,
  type Cover,
  type Draft,
  type Text,
} from './draft'

// What each platform calls the still image it shows for a video.
const coverName = { instagram: 'Cover', youtube: 'Thumbnail' } as const
export const coverOf = (p: Platform, t: Partial<Text>) =>
  p === 'instagram' ? t.cover : t.thumbnail
export const coverText = (p: Platform, cover: Cover | null) =>
  p === 'instagram' ? { cover } : { thumbnail: cover }

const automatic = {
  instagram: 'Instagram shows the first frame.',
  youtube: 'YouTube picks a frame.',
  both: 'Instagram shows the first frame, and YouTube picks one.',
}
function stamp(time: number) {
  const tenths = Math.round(time * 10)
  const seconds = ((tenths % 600) / 10).toFixed(1).padStart(4, '0')
  return Math.floor(tenths / 600) + ':' + seconds
}
const origin = (c: Cover) =>
  c.frame ? 'Frame at ' + stamp(c.frame.at) : 'Your image'

// Instagram only takes JPEG, so every cover becomes one. This also drops the
// location and other details a photo may carry.
async function jpeg(source: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(1, 1920 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const c = canvas.getContext('2d')
  if (!c) throw Error('This browser can’t prepare images.')
  // Transparent parts would turn black.
  c.fillStyle = '#fff'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.imageSmoothingQuality = 'high'
  c.drawImage(source, 0, 0, canvas.width, canvas.height)
  for (const quality of [0.92, 0.8, 0.6, 0.4]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    )
    if (blob && blob.size <= 2 * 1024 ** 2) return blob
  }
  throw Error('This image can’t be prepared. Choose another one.')
}
async function fromFile(file: File) {
  if (file.size > 50e6) throw Error('Choose an image under 50 MB.')
  const picture = await createImageBitmap(file).catch(() => {
    throw Error('This image can’t be opened. Choose a JPG, PNG or WebP image.')
  })
  try {
    return await jpeg(picture, picture.width, picture.height)
  } finally {
    picture.close()
  }
}

// The video to take a frame from, on this device when it was just picked.
export type Footage = { id: string; local?: string }

function FramePicker({
  title,
  footage,
  start,
  close,
  use,
}: {
  title: string
  footage: Footage
  start: number
  close: () => void
  use: (still: Promise<Blob>, at: number) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const stored = '/api/media/' + footage.id
  const [src, setSrc] = useState(footage.local ?? stored)
  const [length, setLength] = useState(0)
  const [time, setTime] = useState(start)
  const [ready, setReady] = useState(false)
  const [failed, fail] = useState(false)
  useEffect(() => {
    // The preview would play on behind this, maybe with sound.
    document.querySelector<HTMLVideoElement>('.phone video')?.pause()
    dialog.current?.showModal()
  }, [])
  const unreadable = () => {
    setReady(false)
    // The file may have moved since. The uploaded copy hasn't.
    if (src === stored) fail(true)
    else setSrc(stored)
  }
  const settle = () => {
    const v = video.current
    setReady(!!v && !v.seeking && v.readyState >= 2)
  }
  return (
    <dialog
      className="review frame-picker"
      ref={dialog}
      aria-label={title}
      onClose={close}
    >
      <h2>{title}</h2>
      {failed ? (
        <p role="alert">
          This browser can’t show this video. Upload an image instead.
        </p>
      ) : (
        <>
          <video
            className="mb-2.5 block h-[min(52vh,520px)] w-full rounded-control bg-black object-contain"
            ref={video}
            src={src}
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget
              // Some browsers play the sound of a format they can't show.
              if (!v.videoWidth || !Number.isFinite(v.duration))
                return unreadable()
              // The very end can be blank.
              const end = Math.max(0, v.duration - 0.05)
              const at = Math.min(time, end)
              setLength(end)
              setTime(at)
              // Safari only draws a frame after a jump.
              v.currentTime = at || 0.001
            }}
            onLoadedData={settle}
            onSeeking={() => setReady(false)}
            onSeeked={settle}
            onError={unreadable}
          />
          <div className="flex w-full items-center gap-1.5">
            <input
              className={slider}
              type="range"
              aria-label="Frame"
              aria-valuetext={stamp(time) + ' of ' + stamp(length)}
              min={0}
              max={length || Math.max(1, time)}
              step={1 / 30}
              value={time}
              onChange={(e) => {
                const to = Number(e.target.value)
                setTime(to)
                // Until the new frame is there, the old one would be used.
                setReady(false)
                if (video.current) video.current.currentTime = to
              }}
            />
            <small className="tabular-nums">{stamp(time)}</small>
          </div>
        </>
      )}
      <div className="bar">
        {/* A new button takes the focus that the slider had. */}
        <button
          key={String(failed)}
          type="button"
          className="secondary"
          autoFocus={failed}
          onClick={() => dialog.current?.close()}
        >
          {failed ? 'Close' : 'Go back'}
        </button>
        {!failed && (
          <button
            type="button"
            // Off for a moment at every step of the slider, which would flicker.
            // That's worse than a transition for anyone who asked for less motion.
            className="primary disabled:[transition:0.1s_0.25s]!"
            disabled={!ready}
            onClick={() => {
              const v = video.current!
              // Draws before the video goes away with this dialog.
              const still = jpeg(v, v.videoWidth, v.videoHeight)
              const at = v.currentTime
              dialog.current?.close()
              use(still, at)
            }}
          >
            {length || ready ? 'Use this frame' : 'Loading…'}
          </button>
        )}
      </div>
    </dialog>
  )
}

export const slider =
  'h-5 min-h-0 min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 accent-ink focus:shadow-none focus-visible:outline-2 focus-visible:outline-accent max-md:min-h-0'

// Looks like a switch, at the end of the line.
export const toggleLook =
  'order-1 ml-auto h-5 w-8.5 flex-none cursor-pointer appearance-none rounded-[10px] bg-[color-mix(in_srgb,var(--ink)_26%,transparent)] p-0.5 transition-[background-color] duration-160 before:block before:size-4 before:rounded-full before:bg-white before:shadow-[0_1px_2px_#0000004d] before:transition-transform before:duration-160 checked:bg-ink checked:before:translate-x-3.5 checked:before:bg-paper'

export function CoverField({
  p,
  both = false,
  titled = false,
  value,
  other,
  footage,
  run,
  change,
}: {
  p: Platform
  // One image for the two platforms.
  both?: boolean
  // Says which platform it's for, where its card doesn't.
  titled?: boolean
  value?: Cover | null
  // The other platform's image, to use here too.
  other?: Cover | null
  footage?: Footage
  run: (fn: () => Promise<void>) => void
  change: (next: Cover | null) => void
}) {
  const field = useRef<HTMLDivElement>(null)
  const [picking, pick] = useState(false)
  const [saving, save] = useState(false)
  const [size, measure] = useState({ id: '', width: 0, height: 0 })
  const [broken, setBroken] = useState('')
  const noun = both ? 'cover image' : coverName[p].toLowerCase()
  const name = both
    ? 'Image for both platforms'
    : titled
      ? platformName[p] + ' ' + noun
      : coverName[p]
  const from = p === 'instagram' ? 'youtube' : 'instagram'
  const store = (still: Promise<Blob>, frame: Cover['frame']) =>
    run(async () => {
      save(true)
      try {
        const { id } = await api('/images', await still)
        change({ id, frame })
      } finally {
        save(false)
      }
    })
  // The button for this goes away, so the focus moves to the first one.
  function set(next: Cover | null) {
    field.current?.querySelector<HTMLElement>('button, input')?.focus()
    change(next)
  }
  const known = value && size.id === value.id && size.height > 0
  const cropped =
    known && Math.abs(size.width / size.height / (9 / 16) - 1) > 0.03
  // Of a tall image, only as much height is left as fits its width.
  const small =
    known &&
    !value.frame &&
    Math.min(size.height, (size.width * 16) / 9) < 640
  return (
    <div
      className="cover-field flex flex-wrap items-center gap-x-3.5 gap-y-1.5"
      role="group"
      aria-label={name}
      ref={field}
    >
      {!both && (
        <span className="flex flex-[1_0_100%] items-center gap-2 font-[520]">
          {titled && <PlatformIcon name={p} className="size-4.5" />}
          {name}
        </span>
      )}
      {/* As tall as it appears on a profile. */}
      <i className="grid h-24 w-13.5 flex-none place-items-center self-start overflow-hidden rounded-lg border border-line bg-soft text-muted">
        {value && broken !== value.id ? (
          <img
            className="size-full object-cover"
            src={'/api/media/' + value.id}
            alt={origin(value)}
            onLoad={(e) =>
              measure({
                id: value.id,
                width: e.currentTarget.naturalWidth,
                height: e.currentTarget.naturalHeight,
              })
            }
            onError={() => setBroken(value.id)}
          />
        ) : (
          <Picture />
        )}
      </i>
      {/* Below the image when large text leaves too little room beside it. */}
      <div className="grid min-w-0 flex-[1_1_10rem] gap-0.5">
        <small aria-live="polite">
          {saving ? 'Saving image…' : value ? origin(value) : automatic[both ? 'both' : p]}
        </small>
        {value && broken === value.id && (
          <small className="error">This image can’t be shown.</small>
        )}
        {cropped && <small>The edges are cropped to fit 9:16.</small>}
        {small && <small>This image is small and may look blurry.</small>}
        {value && (both || p === 'youtube') && (
          <small>
            {both ? 'On YouTube, only shown' : 'Only shown'} if your channel can
            use custom thumbnails.
          </small>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {footage && (
            <button
              type="button"
              className="secondary"
              onClick={() => pick(true)}
            >
              <Film />
              Choose frame
            </button>
          )}
          <label className="picker secondary in-[.channel]:text-start in-[.channel]:whitespace-normal">
            <ImageUp />
            Upload image
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) store(fromFile(file), null)
              }}
            />
          </label>
          {other && other.id !== value?.id && (
            <button
              type="button"
              className="quiet text-start whitespace-normal"
              onClick={() => set(other)}
            >
              Use {platformName[from]} {coverName[from].toLowerCase()}
            </button>
          )}
          {value && (
            <button
              type="button"
              className="quiet text-start whitespace-normal"
              onClick={() => set(null)}
            >
              <X />
              Remove {noun}
            </button>
          )}
        </div>
      </div>
      {picking && footage && (
        <FramePicker
          title={'Choose a ' + noun}
          footage={footage}
          start={value?.frame?.video === footage.id ? value.frame.at : 0}
          close={() => pick(false)}
          use={(still, at) => store(still, { video: footage.id, at })}
        />
      )}
    </div>
  )
}

// The images of the shared text: one for both platforms, or one for each.
export function CoverCard({
  d,
  edit,
  accounts,
  footage,
  run,
}: {
  d: Draft
  // Names the platform when the change is only for that one.
  edit: (next: Partial<Draft>, p?: Platform) => void
  accounts: Account[]
  footage: Record<Platform, Footage | undefined>
  run: (fn: () => Promise<void>) => void
}) {
  const differ = d.cover?.id !== d.thumbnail?.id
  // Two images that happen to be the same can still be chosen separately.
  const [split, setSplit] = useState(differ)
  const separate = split || differ
  // Brings the images back when they were made the same by mistake.
  const before = useRef<Pick<Draft, 'cover' | 'thumbnail'>>(null)
  const shown = platforms.filter((p) => d[p] && !allOwn(d, p, accounts))
  if (!shown.length) return null
  const same = shown.length > 1 && !separate
  const own = platforms.some(
    (p) =>
      d[p] &&
      d.channels.some(
        (c) => c.provider === p && c.custom && accounts.some((a) => a.id === c.id),
      ),
  )
  function share(on: boolean) {
    setSplit(!on)
    if (on) {
      const { cover, thumbnail } = d
      before.current = differ ? { cover, thumbnail } : null
      const one = cover ?? thumbnail ?? null
      return edit({ cover: one, thumbnail: one })
    }
    const old = before.current
    before.current = null
    // An image chosen since then is the one to keep.
    if (old && d.cover?.id === (old.cover ?? old.thumbnail)?.id) edit(old)
  }
  function change(next: Cover | null, p: Platform) {
    if (separate) {
      setSplit(true)
      return edit(coverText(p, next), p)
    }
    // Also for a platform that's off, so that it has the image once it's on.
    edit({ cover: next, thumbnail: next }, same ? undefined : p)
  }
  return (
    <section className="card covers" aria-label="Cover image">
      <div className="strip flex-wrap">
        Cover image
        {shown.length > 1 && (
          <label className="ml-auto flex cursor-pointer items-center gap-2.5 font-[480] text-muted">
            Same for both platforms
            <input
              type="checkbox"
              className={toggleLook}
              checked={same}
              onChange={(e) => share(e.target.checked)}
            />
          </label>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 p-4">
        {same ? (
          <CoverField
            key="both"
            p="youtube"
            both
            value={d.cover}
            // YouTube always gets this video, and Instagram's may be another.
            footage={footage.youtube}
            run={run}
            change={(next) => change(next, 'youtube')}
          />
        ) : (
          shown.map((p) => {
            const other = p === 'instagram' ? 'youtube' : 'instagram'
            return (
              <CoverField
                key={p}
                p={p}
                titled
                value={coverOf(p, d)}
                other={
                  d[other] ? coverOf(other, shownText(d, other, accounts)) : null
                }
                footage={footage[p]}
                run={run}
                change={(next) => change(next, p)}
              />
            )
          })
        )}
        {own && <small>Accounts with their own text have their own image.</small>}
      </div>
    </section>
  )
}

// The image a post goes out with, in the last check before it's sent.
export function CoverNote({ p, text }: { p: Platform; text: Partial<Text> }) {
  const cover = coverOf(p, text)
  if (!cover) return null
  return (
    <small className="mt-1.5 flex items-center gap-2">
      <img
        className="h-12 w-6.75 rounded-sm object-cover"
        key={cover.id}
        src={'/api/media/' + cover.id}
        alt=""
        // Its name says enough without the browser's sign for a missing image.
        onError={(e) => (e.currentTarget.hidden = true)}
      />
      {coverName[p]} · {origin(cover)}
    </small>
  )
}
