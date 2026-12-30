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

function Frame({ video }: { video: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const target = canvas.current!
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
        observer.disconnect()
        const longest = Math.max(player.videoWidth, player.videoHeight)
        if (!longest) return finish()
        const scale = Math.min(1, 400 / longest)
        target.width = Math.round(player.videoWidth * scale)
        target.height = Math.round(player.videoHeight * scale)
        target.getContext('2d')?.drawImage(player, 0, 0, target.width, target.height)
        finish()
      }
      player.onerror = finish
      player.src = '/api/media/' + video
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        waiting.delete(read)
        stop?.()
      } else if (!stop) {
        waiting.add(read)
        next()
      }
    })
    observer.observe(target)
    return () => {
      observer.disconnect()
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
          alt=""
          src={'/api/media/' + cover}
          onError={() => skip(cover)}
        />
      ) : video && <Frame key={video} video={video} />}
    </span>
  )
}
