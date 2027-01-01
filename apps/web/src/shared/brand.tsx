export function Brand({ className = '' }: { className?: string }) {
  return (
    <a className={'brand ' + className} href="/">
      <img width="36" height="36" src="/favicon.svg" alt="" />
      PostDrop
    </a>
  )
}
export function PlatformIcon({
  name,
  className = '',
}: {
  name: 'instagram' | 'youtube' | 'linkedin'
  className?: string
}) {
  if (name === 'linkedin')
    return (
      <svg aria-hidden className={'platform ' + className} viewBox="0 0 24 24">
        <rect x="1" y="1" width="22" height="22" rx="3" fill="#0a66c2" />
        <path
          fill="white"
          d="M4.6 9.3h3v9.9h-3zM6.1 4.4a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5M9.6 9.3h2.9v1.35h.05c.4-.75 1.4-1.6 2.9-1.6 3.1 0 3.7 2 3.7 4.7v5.45h-3v-4.8c0-1.2 0-2.65-1.6-2.65s-1.9 1.25-1.9 2.55v4.9h-3.05z"
        />
      </svg>
    )
  return name === 'instagram' ? (
    <svg
      aria-hidden
      className={'platform instagram ' + className}
      viewBox="0 0 32 32"
    >
      <rect
        x="6.5"
        y="6.5"
        width="19"
        height="19"
        rx="5.7"
        fill="none"
        stroke="white"
        strokeWidth="2.15"
      />
      <circle
        cx="16"
        cy="16"
        r="4.65"
        stroke="white"
        strokeWidth="2.1"
        fill="none"
      />
      <circle cx="22" cy="10" r="1.4" fill="white" />
    </svg>
  ) : (
    <svg aria-hidden className={'platform ' + className} viewBox="0 0 24 24">
      <path
        fill="#ff0033"
        d="m18.931 9.99-1.441-.601 1.717-.913a4.48 4.48 0 0 0 1.874-6.078 4.506 4.506 0 0 0-6.09-1.874L4.792 5.929a4.504 4.504 0 0 0-2.402 4.193 4.521 4.521 0 0 0 2.666 3.904c.036.012 1.442.6 1.442.6l-1.706.901a4.51 4.51 0 0 0-2.369 3.967A4.528 4.528 0 0 0 6.93 24c.725 0 1.437-.174 2.08-.508l10.21-5.406a4.494 4.494 0 0 0 2.39-4.192 4.525 4.525 0 0 0-2.678-3.904z"
      />
      <path fill="white" d="M9.597 15.19V8.824l6.007 3.184z" />
    </svg>
  )
}
