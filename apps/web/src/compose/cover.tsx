import { Film, Image as Picture, ImageUp, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Platform } from '../accounts/accounts'
import { api } from '../shared/api'
import { platformName, type Cover, type Text } from './draft'

// What each platform calls the still image it shows for a video.
const coverName = { instagram: 'Cover', youtube: 'Thumbnail' } as const
export const coverOf = (p: Platform, t: Partial<Text>) =>
  p === 'instagram' ? t.cover : t.thumbnail
export const coverText = (p: Platform, cover: Cover | null) =>
  p === 'instagram' ? { cover } : { thumbnail: cover }

const automatic = {
  instagram: 'Instagram shows the first frame.',
  youtube: 'YouTube picks a frame.',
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

export function CoverField({
  p,
  value,
  other,
  footage,
  run,
  change,
}: {
  p: Platform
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
  const name = coverName[p]
  const noun = name.toLowerCase()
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
      <span className="flex-[1_0_100%] font-[520]">{name}</span>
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
          {saving ? 'Saving image…' : value ? origin(value) : automatic[p]}
        </small>
        {value && broken === value.id && (
          <small className="error">This image can’t be shown.</small>
        )}
        {cropped && <small>The edges are cropped to fit 9:16.</small>}
        {small && <small>This image is small and may look blurry.</small>}
        {value && p === 'youtube' && (
          <small>Only shown if your channel can use custom thumbnails.</small>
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
