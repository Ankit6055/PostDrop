import type { ReactNode, SVGProps } from 'react'

// A 24-unit grid with a two-unit stroke. Inherit the control's color in
// either theme, including hover, selection and publishing status colors.
export function icon(drawing: ReactNode) {
  return function Icon({ className = '', ...props }: SVGProps<SVGSVGElement>) {
    const labelled = props['aria-label'] || props['aria-labelledby']
    return (
      <svg
        viewBox="0 0 24 24"
        className={'icon ' + className}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden={labelled ? undefined : true}
        role={labelled ? 'img' : undefined}
        {...props}
      >
        {drawing}
      </svg>
    )
  }
}
export type IconComponent = ReturnType<typeof icon>
