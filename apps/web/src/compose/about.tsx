import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import { Info } from '../shared/icons'
import type { ReactNode } from 'react'

// A short explanation beside a control, on hover, focus or a press.
export const About = ({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) => (
  <Tooltip toggleable>
    <TooltipTrigger
      type="button"
      aria-label={label}
      className="size-8 flex-none rounded-control text-muted hover:bg-soft hover:text-ink pointer-coarse:size-11"
    >
      <Info />
    </TooltipTrigger>
    <TooltipContent
      side="bottom"
      sideOffset={6}
      collisionPadding={12}
      className="w-max max-w-[min(260px,calc(100vw-24px))] origin-(--transform-origin) rounded-control border-0 bg-surface px-3 py-2 text-start text-sm leading-[1.4] font-[450] whitespace-normal text-ink shadow-float transition-[opacity,scale] duration-120 ease-out data-ending-style:scale-97 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0"
    >
      {children}
    </TooltipContent>
  </Tooltip>
)
