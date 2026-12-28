import { useSyncExternalStore } from 'react'

// Whether email addresses are kept off the screen, everywhere they're shown.
const key = 'postdrop-email'
let hidden = false
try {
  hidden = localStorage.getItem(key) === 'hidden'
} catch {
  // They show when storage is blocked.
}
const changes = new EventTarget()

function subscribe(listener: () => void) {
  changes.addEventListener('change', listener)
  return () => changes.removeEventListener('change', listener)
}
function apply(next: boolean) {
  hidden = next
  changes.dispatchEvent(new Event('change'))
}
// Another tab may be the one that's being shared.
window.addEventListener('storage', (e) => {
  if (e.key === key || e.key === null) apply(e.newValue === 'hidden')
})

export function hideEmails(next: boolean) {
  apply(next)
  try {
    localStorage.setItem(key, next ? 'hidden' : 'shown')
  } catch {
    // It still hides on this page when storage is blocked.
  }
}
export const useEmailsHidden = () => useSyncExternalStore(subscribe, () => hidden)

export function Email({
  address,
  as: Tag = 'span',
  className = '',
}: {
  address: string
  as?: 'span' | 'small'
  className?: string
}) {
  if (!useEmailsHidden())
    return (
      <Tag className={className}>
        <bdi>{address}</bdi>
      </Tag>
    )
  // The address itself stays off the page, not just out of focus.
  return (
    <Tag
      className={className + ' blur-[4px] select-none'}
      role="img"
      aria-label="Email hidden"
    >
      hidden@example.com
    </Tag>
  )
}
