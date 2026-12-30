import { Film } from './icons'
import { useEffect, useRef, useState } from 'react'

// Keep a long queue from opening a decoder and a media stream for every post.
const waiting = new Set<() => void>()
let reading = 0
function next() {
  const read = waiting.values().next().value
  if (read && reading < 2) {
    waiting.delete(read)
    reading++
    read()
  }
}

// Cache decoded thumbnails across view switches (bounded LRU).
const frameCache = new Map<string, HTMLCanvasElement>()
function cacheFrame(video: string, source: HTMLCanvasElement) {
  const copy = document.createElement('canvas')
  copy.width = source.width
  copy.height = source.height
  copy.getContext('2d')?.drawImage(source, 0, 0)
  frameCache.delete(video)
  frameCache.set(video, copy)
  if (frameCache.size > 60) {
    const oldest = frameCache.keys().next().value
    if (oldest) frameCache.delete(oldest)
  }
}

// One shared observer instead of an IntersectionObserver per post card.
const observerHandlers = new WeakMap<Element, (intersecting: boolean) => void>()
let sharedObserver: IntersectionObserver | undefined
function observe(el: Element, onChange: (intersecting: boolean) => void) {
  sharedObserver ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        observerHandlers.get(entry.target)?.(entry.isIntersecting)
    },
    { rootMargin: '200px' },
  )
  observerHandlers.set(el, onChange)
  sharedObserver.observe(el)
  return () => {
    observerHandlers.delete(el)
    sharedObserver?.unobserve(el)
  }
}

function Frame({ video }: { video: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const target = canvas.current!
    const cached = frameCache.get(video)
    if (cached) {
      frameCache.delete(video)
      frameCache.set(video, cached)
      target.width = cached.width
      target.height = cached.height
      target.getContext('2d')?.drawImage(cached, 0, 0)
      return
    }
    let stop: (() => void) | undefined
    function read() {
      const player = document.createElement('video')
      const timeout = setTimeout(finish, 12000)
      function finish() {
        if (!stop) return
        clearTimeout(timeout)
        player.onseeked = player.onloadedmetadata = player.onerror = null
        player.removeAttribute('src')
        player.load()
        stop = undefined
        reading--
        next()
      }
      stop = finish
      player.muted = true
      player.playsInline = true
      player.preload = 'metadata'
      player.onloadedmetadata = () => {
        if (!Number.isFinite(player.duration) || !player.duration) return finish()
        player.currentTime = Math.min(0.5, player.duration / 2)
      }
      player.onseeked = () => {
        unobserve()
        const longest = Math.max(player.videoWidth, player.videoHeight)
        if (!longest) return finish()
        const scale = Math.min(1, 400 / longest)
        target.width = Math.round(player.videoWidth * scale)
        target.height = Math.round(player.videoHeight * scale)
        target.getContext('2d')?.drawImage(player, 0, 0, target.width, target.height)
        cacheFrame(video, target)
        finish()
      }
      player.onerror = finish
      player.src = '/api/media/' + video
    }
    const unobserve = observe(target, (intersecting) => {
      if (!intersecting) {
        waiting.delete(read)
        stop?.()
      } else if (!stop) {
        waiting.add(read)
        next()
      }
    })
    return () => {
      unobserve()
      waiting.delete(read)
      stop?.()
    }
  }, [video])
  return (
    <canvas ref={canvas} width={1} height={1} className="absolute inset-0 size-full object-cover" />
  )
}

export function PostPicture({
  cover,
  video,
  className,
}: {
  cover?: string | null
  video?: string | null
  className: string
}) {
  const [broken, skip] = useState<string>()
  return (
    <span
      aria-hidden="true"
      className={'relative grid shrink-0 place-items-center overflow-hidden rounded-lg bg-soft text-muted after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-line ' + className}
    >
      <Film className="size-6" />
      {cover && cover !== broken ? (
        <img
          className="absolute inset-0 size-full object-cover"
          loading="lazy"
          decoding="async"
          alt=""
          src={'/api/media/' + cover}
          onError={() => skip(cover)}
        />
      ) : video && <Frame key={video} video={video} />}
    </span>
  )
}
