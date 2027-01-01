import { Menu, MenuContent, MenuTrigger } from '@ui-sdk/react/menu'
import { useRef, type ReactNode } from 'react'
import { Ellipsis } from './icons'

export const menuItem =
  'min-h-8.5 cursor-pointer gap-2.5 rounded-lg px-2.25 py-1.5 leading-[1.4] font-[450] data-highlighted:bg-soft pointer-coarse:min-h-11 '

// The three dots at the end of a row, and what they open.
export function RowMenu({
  label,
  busy,
  children,
}: {
  label: string
  busy: boolean
  // Items pass what they do to this function.
  children: (then: (act: () => void) => void) => ReactNode
}) {
  // Runs once the menu is gone, with the focus on its button, which is where a
  // dialog gives it back.
  const next = useRef<() => void>(undefined)
  const button = useRef<HTMLButtonElement>(null)
  return (
    <Menu
      onOpenChangeComplete={(open) => {
        if (open || !next.current) return
        button.current?.focus()
        next.current()
        next.current = undefined
      }}
    >
      <MenuTrigger
        ref={button}
        className="menu border-0 bg-transparent p-0 data-open:bg-soft data-open:text-ink"
        disabled={busy}
        aria-label={label}
      >
        <Ellipsis />
      </MenuTrigger>
      <MenuContent
        align="end"
        sideOffset={6}
        collisionPadding={12}
        className="min-w-48 origin-(--transform-origin) rounded-card border-0 bg-surface p-1.25 text-sm text-ink shadow-float transition-[opacity,scale] duration-120 ease-out data-ending-style:scale-97 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0"
      >
        {children((act) => void (next.current = act))}
      </MenuContent>
    </Menu>
  )
}
