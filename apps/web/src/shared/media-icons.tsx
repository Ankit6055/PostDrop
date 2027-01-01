import { icon } from './icon'

const solid = { fill: 'currentColor', stroke: 'none' }
const tint = { fill: 'currentColor', fillOpacity: 0.16 }

export const Clapperboard = icon(
  <>
    <path {...tint} d="M3 10h18v7.5a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" />
    <path d="m3 10-.5-2.4a2 2 0 0 1 1.6-2.4L17.7 2.5A2 2 0 0 1 20 4l.5 2.5zM7 5l3 3.5M13.5 3.5l3 3.5" />
    <path {...solid} d="M10 13.3q0-1.1 1-.6l3.6 2q1 .6 0 1.2l-3.6 2q-1 .5-1-.6z" />
  </>,
)

export const CloudUpload = icon(
  <>
    <path d="M7 18H6a4.5 4.5 0 0 1-.7-8.9 6.8 6.8 0 0 1 13.4 0A4.5 4.5 0 0 1 18 18h-1" />
    <path d="M12 21V10m-4 4 4-4 4 4" />
  </>,
)

export const EyeOff = icon(
  <>
    <path d="M3 3l18 18M6 6.5a16 16 0 0 0-4 5.5c2.1 4.5 5.7 7 10 7 2.1 0 4.1-.6 5.8-1.7M10 5.2A10 10 0 0 1 12 5c4.3 0 7.9 2.5 10 7a16 16 0 0 1-1.6 2.7" />
    <path {...solid} d="M9.2 9.2a4 4 0 0 0 5.6 5.6z" />
  </>,
)

export const Film = icon(
  <>
    <rect {...tint} x="2.5" y="3.5" width="19" height="17" rx="3.5" />
    <path d="M3 8h18M3 16h18M9 4v4m6-4v4M9 16v4m6-4v4" />
  </>,
)

const sun = <circle {...solid} cx="8.25" cy="8.5" r="1.8" />

export const Image = icon(
  <>
    <rect x="2.5" y="3" width="19" height="18" rx="4.5" />
    {sun}
    <path {...tint} stroke="none" d="m3 18 4-4a2 2 0 0 1 3 0l1.5 1.5 5-5a2 2 0 0 1 3 0l2 2V17a4 4 0 0 1-4 4H7q-3 0-4-3Z" />
    <path d="m3 18 4-4a2 2 0 0 1 3 0l1.5 1.5 5-5a2 2 0 0 1 3 0l2 2" />
  </>,
)

export const ImageOff = icon(
  <>
    <path d="M3 3l18 18M4.2 4.2A4.5 4.5 0 0 0 2.5 8v8.5A4.5 4.5 0 0 0 7 21h10q1.5 0 2.7-1.2M9 3h8a4.5 4.5 0 0 1 4.5 4.5V16" />
    <path d="m3 18 4-4a2 2 0 0 1 3 0l1.5 1.5 2-2" />
  </>,
)

export const ImageUp = icon(
  <>
    <path d="M11 21H7a4.5 4.5 0 0 1-4.5-4.5v-9A4.5 4.5 0 0 1 7 3h10a4.5 4.5 0 0 1 4.5 4.5V9" />
    {sun}
    <path {...tint} stroke="none" d="m3 18 4.5-4.5a2 2 0 0 1 3 0l1 1V21H7q-3 0-4-3Z" />
    <path d="m3 18 4.5-4.5a2 2 0 0 1 3 0l1 1M18 21V12m-4 4 4-4 4 4" />
  </>,
)

export const Pause = icon(
  <g {...solid}>
    <rect x="5" y="3" width="5" height="18" rx="1.75" />
    <rect x="14" y="3" width="5" height="18" rx="1.75" />
  </g>,
)

export const Play = icon(
  <path {...solid} d="M5 5.2c0-1.9 1.9-3 3.6-2l11.5 6.8a2.3 2.3 0 0 1 0 4L8.6 20.8c-1.7 1-3.6-.1-3.6-2z" />,
)

export const Send = icon(
  <>
    <path {...tint} d="M20 2.6a1.1 1.1 0 0 1 1.4 1.4l-6.1 16.5a1.2 1.2 0 0 1-2.2 0L10 14l-6.5-3.1a1.2 1.2 0 0 1 0-2.2z" />
    <path d="m10 14 6-6" />
  </>,
)

const speaker = (
  <path {...solid} d="M2 10a2 2 0 0 1 2-2h2l4.5-3.8c1-.8 2.5-.1 2.5 1.2v13.2c0 1.3-1.5 2-2.5 1.2L6 16H4a2 2 0 0 1-2-2z" />
)

export const Volume2 = icon(
  <>
    {speaker}
    <path d="M16.5 8.5a5.5 5.5 0 0 1 0 7M19.5 5.5a10 10 0 0 1 0 13" />
  </>,
)

export const VolumeX = icon(
  <>
    {speaker}
    <path d="m16.5 9.5 5 5m-5 0 5-5" />
  </>,
)

export const SaveDraft = icon(
  <>
    <path {...tint} d="M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4z" />
    <path d="m9 10 2 2 4-4" />
  </>,
)
export const Reply = icon(
  <path {...tint} d="M10 4 2 11l8 7v-4c5 0 9 1 12 6-1-9-5-12-12-12z" />,
)
export const Captions = icon(
  <>
    <rect {...tint} x="2" y="4" width="20" height="16" rx="4" />
    <path d="M6 11h3m4 0h5M6 15h6m4 0h2" />
  </>,
)
export const PlaylistAdd = icon(
  <>
    <path d="M3 5h15M3 10h10M17 13v8m-4-4h8" />
    <path {...solid} d="M3 14q0-1.4 1.2-.7l5 3q1.2.7 0 1.4l-5 3Q3 21.4 3 20z" />
  </>,
)
