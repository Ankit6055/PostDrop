import { icon } from './icon'
export type { IconComponent } from './icon'
export * from './media-icons'

const solid = { fill: 'currentColor', stroke: 'none' }
const tint = { ...solid, fillOpacity: 0.16 }

// Studio destinations
export const Compose = icon(
  <>
    <path d="M11 3H7a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h10a4 4 0 0 0 4-4v-4" />
    <path {...solid} d="m8.1 14.8.8-3.5L15.3 5 19 8.7 12.7 15l-3.5.9a.9.9 0 0 1-1.1-1.1ZM16.6 3.7l1-1a2.62 2.62 0 0 1 3.7 3.7l-1 1z" />
  </>,
)
export const Chat = icon(
  <>
    <path {...tint} d="M3 12a8 8 0 0 1 8-8h2a8 8 0 0 1 0 16H5a2 2 0 0 1-2-2Z" />
    <path d="M12.5 4H11a8 8 0 0 0-8 8v6a2 2 0 0 0 2 2h8a8 8 0 0 0 8-7" />
    <path {...solid} d="M18.5 1.5q.5 3.5 4 4-3.5.5-4 4-.5-3.5-4-4 3.5-.5 4-4ZM11 8.5q.5 3.5 4 4-3.5.5-4 4-.5-3.5-4-4 3.5-.5 4-4Z" />
  </>,
)
export const CalendarDays = icon(
  <>
    <path {...tint} d="M3 9a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v1H3Z" />
    <rect x="3" y="5" width="18" height="16" rx="4" />
    <path d="M7.5 2.5V7m9-4.5V7M3 10h18" />
    <path strokeWidth="2.6" d="M8 14h0m4 0h0m4 0h0m-8 3.5h0m4 0h0" />
  </>,
)
export const Scheduled = icon(
  <>
    <circle cx="13.5" cy="13.5" r="8" />
    <path d="M13.5 9v4.5l3.25 2M3 3.5h4.5M2 7.5h2M2 11.5h.1" />
  </>,
)
export const Drafts = icon(
  <>
    <path d="M3 12V6.5A2.5 2.5 0 0 1 5.5 4h3.1c1 0 1.5.3 2.2 1l1.1 1.1c.7.7 1.3.9 2.3.9h4.3A2.5 2.5 0 0 1 21 9.5V13" />
    <rect x="3" y="10" width="18" height="11" rx="3" />
    <path {...solid} d="M10 13.3a.8.8 0 0 1 1.2-.7l4 2.2a.8.8 0 0 1 0 1.4l-4 2.2a.8.8 0 0 1-1.2-.7z" />
  </>,
)
export const ChartColumn = icon(
  <g {...solid}>
    <rect x="2" y="10" width="5" height="11" rx="2" opacity=".6" />
    <rect x="9.5" y="3" width="5" height="18" rx="2" />
    <rect x="17" y="7" width="5" height="14" rx="2" opacity=".8" />
  </g>,
)
export const History = icon(
  <>
    <path d="M2.5 4v5h5M3.5 8.5A9.25 9.25 0 1 1 4 16.6" />
    <path {...solid} d="M10 9.1a1 1 0 0 1 1.5-.86l5 2.9a1 1 0 0 1 0 1.72l-5 2.9a1 1 0 0 1-1.5-.86Z" />
  </>,
)

// Navigation and actions
const line = (d: string) => icon(<path d={d} />)
export const ArrowLeft = line('M21 12H3m7-7-7 7 7 7')
export const ArrowRight = line('M3 12h18m-7-7 7 7-7 7')
export const ArrowUp = line('M12 21V3m-7 7 7-7 7 7')
export const ArrowDown = line('M12 3v18m-7-7 7 7 7-7')
export const ArrowUpRight = line('M5 19 19 5M6 5h13v13')
export const ArrowDownRight = line('M5 5l14 14M6 19h13V6')
export const ChevronLeft = line('m15 5-6.3 6.3a1 1 0 0 0 0 1.4L15 19')
export const ChevronRight = line('M9 5l6.3 6.3a1 1 0 0 1 0 1.4L9 19')
export const ChevronDown = line('m5 9 6.3 6.3a1 1 0 0 0 1.4 0L19 9')
export const ChevronsUpDown = line('m7 9 5-5 5 5M7 15l5 5 5-5')
export const Menu = line('M3 6h18M3 12h14M3 18h18')
export const Plus = line('M3.5 12h17M12 3.5v17')
export const X = line('M5 5l14 14M5 19 19 5')
export const Check = line('m3.5 12 5.4 5.4L20.5 5.8')
export const Ellipsis = icon(<path strokeWidth="3.6" d="M4.5 12h0m7.5 0h0m7.5 0h0" />)
export const ExternalLink = line('M10 4H7a4 4 0 0 0-4 4v9a4 4 0 0 0 4 4h9a4 4 0 0 0 4-4v-3M13 3h8v8m0-8L10 14')
export const Download = line('M12 3v12m-6-6 6 6 6-6M3 16v1a4 4 0 0 0 4 4h10a4 4 0 0 0 4-4v-1')
export const RefreshCw = line('M21 4v5h-5m4.5-.5a9.2 9.2 0 0 0-17 0M3 20v-5h5m-4.5.5a9.2 9.2 0 0 0 17 0')
export const LoaderCircle = line('M12 2.5a9.5 9.5 0 1 1-9.5 9.5')
const panel = (arrow: string) => icon(
  <>
    <path {...tint} d="M3 8a3 3 0 0 1 3-3h3v14H6a3 3 0 0 1-3-3Z" />
    <rect x="2" y="4" width="20" height="16" rx="4" />
    <path d="M9 4v16" />
    <path d={arrow} />
  </>,
)
export const PanelLeftClose = panel('m17 9-3 3 3 3')
export const PanelLeftOpen = panel('m14 9 3 3-3 3')
export const Table2 = icon(
  <>
    <path {...tint} d="M3 8a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v2H3Z" />
    <rect x="2" y="4" width="20" height="16" rx="4" />
    <path d="M2 10h20M9 10v10m-7-5h20" />
  </>,
)

// Publishing states
const disc = (d: string) => icon(
  <>
    <circle {...tint} cx="12" cy="12" r="9.5" />
    <circle cx="12" cy="12" r="9.5" />
    <path fill="none" d={d} />
  </>,
)
export const CircleCheck = disc('m7.5 12 3 3 6-6')
export const CircleAlert = disc('M12 7.5v5m0 4h0')
export const Info = disc('M12 7.5h0m0 4v5')
export const Clock = disc('M12 6.5V12l3.8 2.3')
export const TriangleAlert = icon(
  <>
    <path fill="currentColor" fillOpacity=".16" d="M9.5 4.6a2.85 2.85 0 0 1 5 0l7 12.4a2.7 2.7 0 0 1-2.4 4H4.9a2.7 2.7 0 0 1-2.4-4z" />
    <path d="M12 9v4m0 4h0" />
  </>,
)

// Accounts and preferences
export const AllAccounts = icon(
  <g strokeWidth="2.7">
    <circle cx="11.6" cy="12" r="4.2" />
    <path d="M15.8 8v5.2c0 4.5 6.2 3.6 6.2-1.2a10 10 0 1 0-4.9 8.6" />
  </g>,
)
export const Accounts = icon(
  <g {...solid}>
    <circle cx="8.5" cy="7.5" r="4" />
    <path d="M1 18.6c0-3.2 3.4-5.1 7.5-5.1s7.5 1.9 7.5 5.1c0 1.3-.9 2.1-2.4 2.1H3.4C1.9 20.7 1 19.9 1 18.6Z" />
    <g opacity=".68">
      <circle cx="17.6" cy="8" r="3.3" />
      <path d="M15.4 13.3c4.3-.6 7.6 1.6 7.6 4.5 0 1.1-.8 1.9-2 1.9h-3.2c.5-2.5-.5-4.8-2.4-6.4Z" />
    </g>
  </g>,
)
export const Unlink = line('m12 5 1-1a5 5 0 0 1 7 7l-1 1M5 12l-1 1a5 5 0 0 0 7 7l1-1M3 3l18 18')
export const UserRound = icon(
  <>
    <circle cx="12" cy="7" r="4.5" {...solid} />
    <path fill="currentColor" fillOpacity=".16" d="M4 19c0-3.3 3.6-5 8-5s8 1.7 8 5q0 2-3 2H7q-3 0-3-2Z" />
  </>,
)
export const SlidersHorizontal = icon(
  <>
    <path d="M2 7h3m8 0h9M2 17h9m8 0h3" />
    <g {...solid}><circle cx="8" cy="7" r="3.6" /><circle cx="16" cy="17" r="3.6" /></g>
  </>,
)
export const Trash2 = icon(
  <>
    <path fill="currentColor" fillOpacity=".16" d="m5 6 1 12q.2 3 3 3h6q2.8 0 3-3l1-12" />
    <path d="M3 6h18M9 3h6m-5 7 .3 7m3.7-7-.3 7" />
  </>,
)
export const House = icon(
  <path fill="currentColor" fillOpacity=".16" d="M3 11q0-1.6 1.3-2.6l5.7-5a3 3 0 0 1 4 0l5.7 5Q21 9.4 21 11v6a4 4 0 0 1-4 4h-2v-5a3 3 0 0 0-6 0v5H7a4 4 0 0 1-4-4z" />,
)
export const LogOut = icon(
  <>
    <path d="M11 3H7a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h4" />
    <path d="M10 12h12m-5-5 5 5-5 5" />
  </>,
)
export const Monitor = icon(
  <>
    <rect fill="currentColor" fillOpacity=".16" x="2" y="3" width="20" height="14" rx="4" />
    <path d="M12 17v4m-5 0h10" />
  </>,
)
export const Moon = icon(
  <path fill="currentColor" fillOpacity=".16" d="M21.5 13.5A9.6 9.6 0 1 1 10.5 2.5a8 8 0 0 0 11 11Z" />,
)
export const Sun = icon(
  <>
    <circle {...solid} cx="12" cy="12" r="5.4" />
    <path d="M12 1.5v2m0 17v2M1.5 12h2m17 0h2M4.6 4.6 6 6m12 12 1.4 1.4M4.6 19.4 6 18M18 6l1.4-1.4" />
  </>,
)
