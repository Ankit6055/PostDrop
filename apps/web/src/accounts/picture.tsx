import { useEffect, useState } from 'react'
import { api } from '../shared/api'
import { initial } from '../shared/page'
import { Photo } from '../shared/photo'

// The profile pictures of connected accounts, by the account's ID. They're asked
// for again when what they depend on changes.
export function usePictures(on: unknown) {
  const [pictures, set] = useState<Record<string, string>>({})
  useEffect(() => {
    let stale = false
    api('/pictures').then(
      (found) => stale || set(found),
      () => {},
    )
    return () => {
      stale = true
    }
  }, [on])
  return pictures
}

// The first letter of the name shows until there's a picture.
export const Mark = ({ label, picture }: { label: string; picture?: string }) => (
  <span
    aria-hidden
    className="mark grid size-9 flex-none place-items-center overflow-hidden rounded-full bg-soft text-[min(0.875rem,18px)] font-[580]"
  >
    <Photo src={picture}>{initial(label)}</Photo>
  </span>
)
