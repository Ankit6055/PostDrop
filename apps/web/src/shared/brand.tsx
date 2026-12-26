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
  name: 'instagram' | 'youtube'
  className?: string
}) {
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
    <svg aria-hidden className={'platform ' + className} viewBox="0 0 32 32">
      <path
        fill="#ff0033"
        d="M19 1.4a7 7 0 0 1 6.5 12.4l-3.1 1.6a7 7 0 0 1 .1 12.3L13 31a7 7 0 0 1-6.5-12.4l3.1-1.7a7 7 0 0 1-.1-12.2Z"
      />
      <path fill="white" d="M13.2 11.2v9.6l8-4.8z" />
    </svg>
  )
}
