import {
  ChevronLeft,
  ChevronRight,
  Image as Picture,
  ImageOff,
  ImageUp,
} from '../shared/icons'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Platform } from '../accounts/accounts'
import { api } from '../shared/api'
import { Segments } from '../shared/page'
import { platformName, type Cover, type Text } from './draft'

// What each platform calls the still image it shows for a video.
export const coverName = { instagram: 'Cover', youtube: 'Thumbnail', linkedin: 'Cover' } as const
export const coverOf = (p: Platform, t: Partial<Text>) =>
  p === 'instagram' ? t.cover : p === 'linkedin' ? t.still : t.thumbnail
export const coverText = (p: Platform, cover: Cover | null) =>
  p === 'instagram'
    ? { cover }
    : p === 'linkedin'
      ? { still: cover }
      : { thumbnail: cover }

const about = {
  instagram:
    'Shown before your Reel plays. Without one, Instagram uses the first frame.',
  youtube:
    'Shown before your Short plays, if your channel can use custom thumbnails. Otherwise, YouTube picks a frame.',
  linkedin: 'Shown before your video plays. Without one, LinkedIn picks a frame.',
}
const automatic = {
  instagram: 'Instagram shows the first frame.',
  youtube: 'YouTube picks a frame.',
  linkedin: 'LinkedIn picks a frame.',
}
function stamp(time: number) {
  const tenths = Math.round(time * 10)
  const seconds = ((tenths % 600) / 10).toFixed(1).padStart(4, '0')
  return Math.floor(tenths / 600) + ':' + seconds
}
export const origin = (c: Cover) =>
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

// Small stills under the slider, so a moment is found by sight. The slider's
// handle is as wide as one of them, and frames the one it would pick. They only
// help: without them, the slider works the same.
function Filmstrip({ src, length }: { src: string; length: number }) {
  const strip = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = strip.current
    const c = canvas?.getContext('2d')
    if (!canvas || !c || !length) return
    // As many as fit side by side, each of them 9:16.
    const count = Math.max(
      2,
      Math.round(canvas.clientWidth / (canvas.clientHeight * (9 / 16))),
    )
    const width = 72
    canvas.width = count * width
    canvas.height = 128
    // One of its own, so the frame being chosen stays where it is.
    const v = document.createElement('video')
    let i = 0
    const next = () => {
      v.currentTime = Math.max(0.001, (i / (count - 1)) * length)
    }
    v.muted = true
    v.playsInline = true
    v.preload = 'auto'
    v.onloadeddata = next
    v.onseeked = () => {
      const scale = Math.max(width / v.videoWidth, canvas.height / v.videoHeight)
      const w = width / scale
      const h = canvas.height / scale
      const x = (v.videoWidth - w) / 2
      const y = (v.videoHeight - h) / 2
      c.drawImage(v, x, y, w, h, i * width, 0, width, canvas.height)
      if (++i < count) next()
    }
    v.src = src
    return () => {
      v.onloadeddata = v.onseeked = null
      v.removeAttribute('src')
      v.load()
    }
  }, [src, length])
  return (
    <canvas
      className="filmstrip block h-16 w-full rounded-lg bg-soft"
      ref={strip}
      aria-hidden="true"
    />
  )
}
const step = 1 / 30
const stepper =
  'size-8 flex-none rounded-control text-muted hover:enabled:bg-soft hover:enabled:text-ink max-md:size-10.5'
const overStills =
  'absolute inset-0 h-full min-h-0 cursor-pointer appearance-none rounded-lg border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-muted max-md:min-h-0 [&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:h-16 [&::-moz-range-thumb]:w-9 [&::-moz-range-thumb]:rounded-lg [&::-moz-range-thumb]:border-3 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-transparent [&::-moz-range-thumb]:shadow-[0_0_0_1px_#000000b3,inset_0_0_0_1px_#000000b3] [&::-webkit-slider-runnable-track]:h-16 [&::-webkit-slider-thumb]:h-16 [&::-webkit-slider-thumb]:w-9 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-lg [&::-webkit-slider-thumb]:border-3 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-transparent [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_#000000b3,inset_0_0_0_1px_#000000b3]'

// What is about to become the image. It's only stored once it's confirmed.
type Still = { save: () => Promise<Cover> }
type Size = { width: number; height: number }

// The shape both platforms show, so what is cut off here is cut off there.
const stage =
  'relative mx-auto grid aspect-[9/16] h-(--stage) place-items-center overflow-hidden rounded-card '
// Below it. The same height for a frame and an image, so nothing jumps.
const under = 'mt-3 min-h-25.5 max-md:min-h-28 '

function FrameChoice({
  footage,
  start,
  still,
  measure,
  instead,
}: {
  footage: Footage
  start: number
  still: (next?: Still) => void
  measure: (size: Size) => void
  instead: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const stored = '/api/media/' + footage.id
  const [src, setSrc] = useState(footage.local ?? stored)
  const [length, setLength] = useState(0)
  const [time, setTime] = useState(start)
  const [failed, fail] = useState(false)
  const unreadable = () => {
    still()
    // The file may have moved since. The uploaded copy hasn't.
    if (src === stored) fail(true)
    else setSrc(stored)
  }
  function seek(to: number) {
    setTime(to)
    // Until the new frame is there, the old one would be used.
    still()
    if (video.current) video.current.currentTime = to
  }
  const settle = () => {
    const v = video.current
    if (!v || v.seeking || v.readyState < 2) return still()
    still({
      save: async () => {
        const at = v.currentTime
        const picture = await jpeg(v, v.videoWidth, v.videoHeight)
        const { id } = await api('/images', picture)
        return { id, frame: { video: footage.id, at } }
      },
    })
  }
  if (failed)
    return (
      <div className="grid grid-cols-1 justify-items-center gap-3 rounded-card bg-soft px-5 py-14 text-center">
        <p role="alert">This browser can’t show this video.</p>
        {/* It takes the focus that the slider had. */}
        <button
          type="button"
          className="secondary max-w-full whitespace-normal"
          autoFocus
          onClick={instead}
        >
          <ImageUp />
          Upload an image instead
        </button>
      </div>
    )
  return (
    <>
      <div className={stage + 'bg-black'}>
        <video
          className="absolute inset-0 size-full object-cover"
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
            measure({ width: v.videoWidth, height: v.videoHeight })
            // Safari only draws a frame after a jump.
            v.currentTime = at || 0.001
          }}
          onLoadedData={settle}
          onSeeking={() => still()}
          onSeeked={settle}
          onError={unreadable}
        />
      </div>
      <div className={under}>
        <div className="relative">
          <Filmstrip src={src} length={length} />
          <input
            className={overStills}
            type="range"
            aria-label="Frame"
            aria-valuetext={stamp(time) + ' of ' + stamp(length)}
            min={0}
            max={length || Math.max(1, time)}
            step={step}
            value={time}
            onChange={(e) => seek(Number(e.target.value))}
          />
        </div>
        {/* A finger on the slider can't stop at every frame. */}
        <div className="mt-1.5 flex items-center justify-center gap-1.5">
          <button
            type="button"
            className={stepper}
            aria-label="Previous frame"
            disabled={!length || time <= 0}
            onClick={() => seek(Math.max(0, time - step))}
          >
            <ChevronLeft />
          </button>
          <small className="min-w-[8ch] text-center tabular-nums">
            {stamp(time)}
          </small>
          <button
            type="button"
            className={stepper}
            aria-label="Next frame"
            disabled={!length || time + step > length}
            onClick={() => seek(time + step)}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
    </>
  )
}

function ImageChoice({
  src,
  gone,
  over,
  notes,
  choose,
  measure,
  broken,
}: {
  src?: string
  // Whether there was an image that can't be shown.
  gone: boolean
  // Whether an image is being dragged over the dialog.
  over: boolean
  notes: ReactNode
  choose: (file: File) => void
  measure: (size: Size) => void
  broken: () => void
}) {
  const input = (
    <input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      aria-label={src ? 'Choose another image' : 'Choose an image'}
      onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) choose(file)
      }}
    />
  )
  if (!src)
    return (
      <label
        className={
          'picker mt-0! grid! h-[calc(var(--stage)+114px)] w-full cursor-pointer place-items-center rounded-card border border-dashed p-4 text-center hover:bg-soft max-md:h-[calc(var(--stage)+124px)] ' +
          (over
            ? 'border-accent bg-soft'
            : 'border-[color-mix(in_srgb,var(--ink)_28%,transparent)]')
        }
      >
        <span className="grid justify-items-center gap-1">
          <ImageUp className="mb-2 size-6! text-muted" />
          {gone && <small className="error">This image can’t be shown.</small>}
          <b className="inline!">
            {over ? 'Drop it here' : 'Choose an image'}
            {!over && (
              <span className="pointer-coarse:hidden">, or drop one here</span>
            )}
          </b>
          <small>JPG, PNG or WebP. 1080 × 1920 fits best.</small>
        </span>
        {input}
      </label>
    )
  return (
    <>
      <div className={stage + 'bg-soft ' + (over ? 'ring-2 ring-accent' : '')}>
        <img
          className="absolute inset-0 size-full object-cover"
          src={src}
          alt=""
          onLoad={({ currentTarget: img }) =>
            measure({ width: img.naturalWidth, height: img.naturalHeight })
          }
          onError={broken}
        />
      </div>
      <div
        className={
          under + 'grid content-start justify-items-center gap-1 text-center'
        }
      >
        <label className="picker secondary mt-0! mb-1 inline-flex!">
          <ImageUp />
          Choose another
          {input}
        </label>
        {notes}
      </div>
    </>
  )
}

export type CoverChoice = {
  p: Platform
  value?: Cover | null
  footage?: Footage
  // Whether the other platform has the same image. Missing where that isn't
  // offered.
  same?: boolean
  change: (next: Cover | null, same: boolean) => void
}

export function CoverPicker({
  p,
  value,
  footage,
  same,
  change,
  close,
}: CoverChoice & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const use = useRef<HTMLButtonElement>(null)
  const [from, show] = useState(
    footage && (!value || value.frame) ? 'frame' : 'image',
  )
  const [still, hold] = useState<Still>()
  // The image chosen here, which isn't stored yet.
  const [own, setOwn] = useState<{ picture: Blob; url: string }>()
  const [opening, setOpening] = useState(false)
  const [size, measure] = useState<Size>()
  const [broken, setBroken] = useState(false)
  const [over, hover] = useState(false)
  const [saving, save] = useState(false)
  const [problem, setProblem] = useState('')
  const [both, share] = useState(!!same)
  const other = p === 'instagram' ? 'youtube' : 'instagram'
  const noun = coverName[p].toLowerCase()
  const kept = value && !value.frame && !broken ? value : undefined
  const src = own?.url ?? (kept && '/api/media/' + kept.id)
  const ready = from === 'frame' ? !!still : !!src && !opening
  useEffect(() => {
    // The preview would play on behind this, maybe with sound.
    document.querySelector<HTMLVideoElement>('.phone video')?.pause()
    const el = dialog.current!
    el.showModal()
    // The arrow keys work right away. Without the slider, the first button would
    // have the focus, which removes the image.
    const first = el.querySelector<HTMLElement>('[type=range]') ?? use.current
    first?.focus({ preventScroll: true })
  }, [])
  useEffect(() => () => URL.revokeObjectURL(own?.url ?? ''), [own])
  // Saving turned this button off, which cost it the focus.
  useEffect(() => {
    if (problem && !saving) use.current?.focus()
  }, [problem, saving])
  function turn(to: string) {
    show(to)
    setProblem('')
    measure(undefined)
    hold(undefined)
  }
  async function choose(file: File) {
    if (from !== 'image') turn('image')
    setProblem('')
    setOpening(true)
    try {
      const picture = await fromFile(file)
      setOwn({ picture, url: URL.createObjectURL(picture) })
    } catch (e) {
      setProblem((e as Error).message)
    } finally {
      setOpening(false)
    }
  }
  async function store() {
    const make = async (): Promise<Cover> => {
      if (from === 'frame') return still!.save()
      if (!own) return kept!
      return { id: (await api('/images', own.picture)).id, frame: null }
    }
    setProblem('')
    save(true)
    try {
      const next = await make()
      // Closing it meanwhile gives the image up.
      if (!dialog.current?.open) return
      dialog.current.close()
      change(next, both)
    } catch (e) {
      setProblem((e as Error).message)
    } finally {
      save(false)
    }
  }
  const cropped =
    size && Math.abs(size.width / size.height / (9 / 16) - 1) > 0.03
  // Of a tall image, only as much height is left as fits its width.
  const small =
    size &&
    from === 'image' &&
    Math.min(size.height, (size.width * 16) / 9) < 640
  const notes = (
    <>
      {cropped && <small>The edges are cropped to fit 9:16.</small>}
      {small && <small>This image is small and may look blurry.</small>}
    </>
  )
  return (
    // The buttons do the same without a drag.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      // The stage is as tall as the window allows, with the rest still in view.
      className="review cover-picker w-[min(540px,calc(100%-32px))] [--stage:clamp(200px,100dvh-452px,440px)]"
      ref={dialog}
      aria-label={'Choose a ' + noun}
      onClose={close}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        if (!saving) hover(true)
      }}
      onDragLeave={(e) => {
        if (
          !(e.relatedTarget instanceof Node) ||
          !e.currentTarget.contains(e.relatedTarget)
        )
          hover(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        hover(false)
        const file = e.dataTransfer.files[0]
        if (file && !saving) void choose(file)
      }}
    >
      <fieldset className="min-w-0" disabled={saving}>
        <div className="flex flex-wrap items-start gap-x-3">
          <h2>Choose a {noun}</h2>
          {value && (
            <button
              type="button"
              className="quiet -my-1.5 -mr-1.5 ml-auto"
              aria-label={'Remove ' + noun}
              onClick={() => {
                dialog.current?.close()
                change(null, both)
              }}
            >
              Remove
            </button>
          )}
        </div>
        <p className="text-balance">{about[p]}</p>
        {footage && (
          <div className="my-3.5 *:flex *:w-full *:flex-wrap *:*:flex-1">
            <Segments
              label="Image from"
              choices={{ frame: 'Video frame', image: 'Upload image' }}
              value={from}
              choose={turn}
            />
          </div>
        )}
        {from === 'frame' && footage ? (
          <>
            <FrameChoice
              footage={footage}
              start={value?.frame?.video === footage.id ? value.frame.at : 0}
              still={hold}
              measure={measure}
              instead={() => turn('image')}
            />
            {notes}
          </>
        ) : (
          <ImageChoice
            src={src}
            gone={broken}
            over={over}
            notes={notes}
            choose={choose}
            measure={measure}
            broken={() => setBroken(true)}
          />
        )}
        {same !== undefined && (
          <label className="check mt-3.5! cursor-pointer">
            <input
              type="checkbox"
              checked={both}
              onChange={(e) => share(e.target.checked)}
            />
            Use the same on {platformName[other]}
            {other === 'youtube' && ', if your channel can use custom thumbnails'}
          </label>
        )}
      </fieldset>
      <p role="alert">{problem}</p>
      <div className="bar">
        <button
          type="button"
          className="secondary"
          onClick={() => dialog.current?.close()}
        >
          Go back
        </button>
        <button
          type="button"
          ref={use}
          // Off for a moment at every step of the slider, which would flicker.
          // That's worse than a transition for anyone who asked for less motion.
          className="primary disabled:[transition:color_0.1s_0.25s,background-color_0.1s_0.25s,box-shadow_0.1s_0.25s]!"
          disabled={!ready || saving}
          onClick={store}
        >
          {saving
            ? 'Saving…'
            : from === 'frame'
              ? 'Use this frame'
              : 'Use this image'}
        </button>
      </div>
    </dialog>
  )
}

// The image itself, small.
function Mini({
  value,
  gone,
  lose,
  className,
}: {
  value?: Cover | null
  gone: boolean
  lose: () => void
  className: string
}) {
  return (
    <i
      className={
        'grid flex-none place-items-center overflow-hidden ' + className
      }
    >
      {!value ? (
        <Picture />
      ) : gone ? (
        <ImageOff />
      ) : (
        <img
          className="size-full object-cover"
          src={'/api/media/' + value.id}
          alt=""
          onError={lose}
        />
      )}
    </i>
  )
}

// On the phone's screen. It belongs to PostDrop, not to the app shown there.
export function CoverButton({
  p,
  value,
  busy,
  open,
}: {
  p: Platform
  value?: Cover | null
  busy: boolean
  open: () => void
}) {
  const [broken, setBroken] = useState('')
  const gone = !!value && broken === value.id
  const name = coverName[p]
  return (
    <button
      type="button"
      className={
        'cover-button absolute top-[6.4em] right-[0.7em] z-1 min-h-9 gap-2 rounded-xl border border-[#ffffff40] bg-[#000000a6] py-0.75 text-sm font-[520] text-white backdrop-blur-md hover:enabled:bg-[#000000d9] hover:enabled:text-white max-md:min-h-10.5 ' +
        (value ? 'pr-3 pl-1' : 'px-3')
      }
      aria-label={
        value
          ? `Change ${name.toLowerCase()}, ${gone ? 'can’t be shown' : origin(value)}`
          : 'Choose ' + name.toLowerCase()
      }
      disabled={busy}
      onClick={open}
    >
      <Mini
        value={value}
        gone={gone}
        lose={() => setBroken(value!.id)}
        className={
          value
            ? 'h-7 w-5 rounded-lg ring-1 ring-[#ffffff40] max-md:h-8.5 max-md:w-6'
            : ''
        }
      />
      {name}
    </button>
  )
}

// Among the text that an account has of its own.
export function CoverRow({ busy, ...choice }: CoverChoice & { busy: boolean }) {
  const [open, setOpen] = useState(false)
  const [broken, setBroken] = useState('')
  const { p, value } = choice
  const gone = !!value && broken === value.id
  const noun = coverName[p].toLowerCase()
  return (
    <div
      className="cover-row grid min-w-0 grid-cols-1 gap-1.5"
      role="group"
      aria-label={coverName[p]}
    >
      <span className="font-[520]">{coverName[p]}</span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-control border border-line p-1.5">
        <Mini
          value={value}
          gone={gone}
          lose={() => setBroken(value!.id)}
          className="h-14 w-8 rounded-md bg-soft text-muted"
        />
        <small className={'min-w-0 flex-[1_1_8rem] ' + (gone ? 'error' : '')}>
          {gone
            ? 'This image can’t be shown.'
            : value
              ? origin(value)
              : automatic[p]}
        </small>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => setOpen(true)}
        >
          {(value ? 'Change ' : 'Choose ') + noun}
        </button>
      </div>
      {open && <CoverPicker {...choice} close={() => setOpen(false)} />}
    </div>
  )
}

export const slider =
  'h-5 min-h-0 min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 accent-ink focus-visible:outline-2 focus-visible:outline-muted max-md:min-h-0'

// Looks like a switch, at the end of the line.
export const toggleLook =
  'order-1 ml-auto h-5 w-8.5 flex-none cursor-pointer appearance-none rounded-[10px] bg-[color-mix(in_srgb,var(--ink)_26%,transparent)] p-0.5 transition-[background-color] duration-160 before:block before:size-4 before:rounded-full before:bg-white before:shadow-[0_1px_2px_#0000004d] before:transition-transform before:duration-160 checked:bg-ink checked:before:translate-x-3.5 checked:before:bg-paper'
