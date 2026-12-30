import { useState } from 'react'
import { brief } from './brief'

// Shows a long file name in short, and all of it when it's clicked.
export function FileName({ children: name }: { children: string }) {
  const [whole, show] = useState(false)
  const short = brief(name)
  if (short === name) return name
  return (
    <button
      type="button"
      className="file-name inline rounded-sm text-[length:inherit] font-[inherit] wrap-anywhere whitespace-normal text-inherit [text-align:inherit] decoration-muted underline-offset-3 aria-[expanded=false]:hover:underline pointer-coarse:aria-[expanded=false]:underline pointer-coarse:decoration-dotted"
      aria-expanded={whole}
      title={whole ? 'Show less' : 'Show full name'}
      onClick={() => show(!whole)}
    >
      <bdi>{whole ? name : short}</bdi>
    </button>
  )
}
