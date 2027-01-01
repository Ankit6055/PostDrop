import { useEffect, useState } from 'react'
import { api } from '../shared/api'
import { initial } from '../shared/page'
import { Photo } from '../shared/photo'

const cacheTtl = 5 * 60000
let cachedKey: unknown
let cachedAt = 0
let cachedData: Record<string, string> | undefined
let inflightKey: unknown
let inflight: Promise<Record<string, string>> | undefined

// The profile pictures of connected accounts, by the account's ID. They're asked
// for again when what they depend on changes.
export function usePictures(on: unknown) {
  const [pictures, set] = useState<Record<string, string>>(() =>
    on && cachedKey === on && cachedData ? cachedData : {},
  )
  useEffect(() => {
    if (!on) {
      set({})
      return
    }
    if (cachedKey === on && cachedData && Date.now() - cachedAt < cacheTtl) {
      set(cachedData)
      return
    }
    let stale = false
    let req: Promise<Record<string, string>>
    if (inflightKey === on && inflight) {
      req = inflight
    } else {
      inflightKey = on
      req = api('/pictures').then(
        (found: Record<string, string>) => {
          if (inflight === req) {
            cachedKey = on
            cachedData = found
            cachedAt = Date.now()
            inflight = undefined
            inflightKey = undefined
          }
          return found
        },
        (e) => {
          if (inflight === req) {
            inflight = undefined
            inflightKey = undefined
          }
          throw e
        },
      )
      inflight = req
    }
    req.then(
      (found) => stale || set(found),
      () => {},
    )
    return () => {
      stale = true
    }
  }, [on])
  return pictures
}

// The first letter of the name shows until there's a picture. It stays at the top
// of a name with several lines.
export const Mark = ({ label, picture }: { label: string; picture?: string }) => (
  <span
    aria-hidden
    className="mark grid size-9 flex-none self-start place-items-center overflow-hidden rounded-full bg-soft text-[min(0.875rem,18px)] font-[580]"
  >
    <Photo src={picture}>{initial(label)}</Photo>
  </span>
)
