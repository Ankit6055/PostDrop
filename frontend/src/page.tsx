import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export const when = (time: number) =>
  new Date(time).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

export function Head({
  title,
  children,
}: {
  title: string
  children?: ReactNode
}) {
  return (
    <header className="head">
      <h1>{title}</h1>
      {children}
    </header>
  )
}
export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon
  title: string
  children: ReactNode
}) {
  return (
    <div className="card empty">
      <Icon />
      <h2>{title}</h2>
      <p>{children}</p>
      <a className="secondary" href="#create">
        Create a post
      </a>
    </div>
  )
}
