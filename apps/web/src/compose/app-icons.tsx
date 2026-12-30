import type { ReactNode } from 'react'

// The icons of the two iOS apps, drawn after Instagram's App Store pictures from
// December 2026 and those YouTube showed of its Shorts player in June 2026.
const icon = (drawing: ReactNode) =>
  function Icon({ className = '' }: { className?: string }) {
    return (
      <svg
        viewBox="0 0 24 24"
        className={'flex-none ' + className}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {drawing}
      </svg>
    )
  }
const solid = { fill: 'currentColor', stroke: 'none' }

const search = icon(
  <>
    <circle cx="10.5" cy="10.5" r="8" />
    <path d="m16.25 16.25 5.25 5.25" />
  </>,
)

export const Audio = icon(
  <>
    <path d="M9 17V6.5L20 4v10.5" />
    <g {...solid}>
      <ellipse cx="6.5" cy="17.5" rx="3.5" ry="2.9" />
      <ellipse cx="17.5" cy="15" rx="3.5" ry="2.9" />
    </g>
  </>,
)

export const instagram = {
  Plus: icon(<path d="M12 2.8v18.4M2.8 12h18.4" />),
  Tune: icon(
    <>
      <path d="M2 7h3M11 7h11M2 17h11M19 17h3" />
      <circle cx="8" cy="7" r="3" />
      <circle cx="16" cy="17" r="3" />
    </>,
  ),
  Like: icon(
    <path d="M12 20.7c-.5 0-1-.2-1.4-.6l-6.7-6.8C1 10.4 1.2 6.1 3.9 4.2c2.7-2 6.2-1.2 8.1 1.6 1.9-2.8 5.4-3.6 8.1-1.6 2.7 1.9 2.9 6.2 0 9.1l-6.7 6.8c-.4.4-.9.6-1.4.6z" />,
  ),
  Comment: icon(<path d="M20.2 16.5a9.25 9.25 0 1 0-3.7 3.7l4.8 1.1Z" />),
  Repost: icon(
    <path d="M3 14V10a4 4 0 0 1 4-4h9m-3.5-3.5L16 6l-3.5 3.5M21 10v4a4 4 0 0 1-4 4H8m3.5 3.5L8 18l3.5-3.5" />,
  ),
  Share: icon(
    <path d="M4.3 3.6h15.4c1.7 0 2.7 1.8 1.8 3.3l-7.4 12.6c-1 1.7-3.5 1.4-4-.5l-2-7-5.3-5.2c-1.2-1.2-.4-3.2 1.5-3.2zM8.1 12l7.3-4.2" />,
  ),
  Home: icon(
    <path d="M9 21.2H4.2A1.2 1.2 0 0 1 3 20v-9.8c0-.8.3-1.5.9-2l6.7-5.6a2.2 2.2 0 0 1 2.8 0l6.7 5.6c.6.5.9 1.2.9 2V20a1.2 1.2 0 0 1-1.2 1.2H15v-6a3 3 0 0 0-6 0z" />,
  ),
  Reels: icon(
    <path
      {...solid}
      fillRule="evenodd"
      d="M7.8 2h8.4A5.8 5.8 0 0 1 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8A5.8 5.8 0 0 1 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2zm1.4 6.2v7.6c0 .8.9 1.3 1.6.8l6-3.8c.6-.4.6-1.2 0-1.6l-6-3.8c-.7-.5-1.6 0-1.6.8z"
    />,
  ),
  Search: search,
  Profile: icon(
    <>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="9.2" r="3.5" />
      <path d="M5.6 19.4c1.4-2.3 3.7-3.7 6.4-3.7s5 1.4 6.4 3.7" />
    </>,
  ),
}

export const youtube = {
  Search: search,
  More: icon(
    <g {...solid}>
      <circle cx="12" cy="4.4" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="12" cy="19.6" r="2" />
    </g>,
  ),
  Like: icon(
    <path d="M12 20.4c-5-3.1-9-7.3-9-11.8 0-2.9 2.1-5 4.6-5 1.8 0 3.4 1 4.4 2.7 1-1.7 2.6-2.7 4.4-2.7 2.5 0 4.6 2.1 4.6 5 0 4.5-4 8.7-9 11.8z" />,
  ),
  Comment: icon(
    <path d="M5.5 3.4h13A2.5 2.5 0 0 1 21 5.9v9.2a2.5 2.5 0 0 1-2.5 2.5h-5l-5 3v-3h-3A2.5 2.5 0 0 1 3 15.1V5.9a2.5 2.5 0 0 1 2.5-2.5zM7.5 8.6h9M7.5 12.4h6" />,
  ),
  Share: icon(
    <path d="M11.3 3.8L21 12l-9.7 8.2v-5c-3.9 0-6.6 1-8.3 4.2.2-6.4 3-10.4 8.3-10.7z" />,
  ),
  Remix: icon(
    <path d="M3 10a9.25 9.25 0 0 1 17.75-1M21 4v5h-5M21 14a9.25 9.25 0 0 1-17.75 1M3 20v-5h5M12 8.75v6.5M8.75 12h6.5" />,
  ),
  Home: icon(
    <path d="M2 10.5 12 3l10 7.5M4 9v11.5h5.5V14h5v6.5H20V9" />,
  ),
  Shorts: icon(
    <path
      {...solid}
      fillRule="evenodd"
      transform="translate(2.2 2) scale(.82)"
      d="m18.931 9.99-1.441-.601 1.717-.913a4.48 4.48 0 0 0 1.874-6.078 4.506 4.506 0 0 0-6.09-1.874L4.792 5.929a4.504 4.504 0 0 0-2.402 4.193 4.521 4.521 0 0 0 2.666 3.904c.036.012 1.442.6 1.442.6l-1.706.901a4.51 4.51 0 0 0-2.369 3.967A4.528 4.528 0 0 0 6.93 24c.725 0 1.437-.174 2.08-.508l10.21-5.406a4.494 4.494 0 0 0 2.39-4.192 4.525 4.525 0 0 0-2.678-3.904zM9.597 15.19V8.824l6.007 3.184z"
    />,
  ),
  Create: icon(<path d="M12 3v18M3 12h18" />),
  Subscriptions: icon(
    <>
      <path {...solid} d="M6 2.5h12a1 1 0 0 1 0 2H6a1 1 0 0 1 0-2Z" />
      <rect x="3" y="7" width="18" height="13.6" rx="2.5" />
      <path {...solid} d="M10 10.4v6.8l5.7-3.4z" />
    </>,
  ),
}
