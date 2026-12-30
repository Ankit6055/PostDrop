import { useState, type ReactNode } from 'react'

// Someone's photo, filling what it's in. The children show when there is none,
// or it can't be loaded.
export function Photo({
  src,
  children,
}: {
  src?: string | null
  children: ReactNode
}) {
  const [broken, fail] = useState<string>()
  if (!src || src === broken) return children
  return (
    <img
      className="size-full object-cover"
      loading="lazy"
      decoding="async"
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => fail(src)}
    />
  )
}
