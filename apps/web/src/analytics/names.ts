import type { Count } from '../../../api/src/insights/statistics'
import type { Bar } from './chart'
import { amount } from './metrics'

// What the platforms call things, in words.
const sources: Record<string, string> = {
  FOLLOWER: 'Followers',
  NON_FOLLOWER: 'Not following you yet',
  SHORTS: 'Shorts feed',
  YT_SEARCH: 'YouTube search',
  YT_CHANNEL: 'Channel pages',
  YT_OTHER_PAGE: 'Other YouTube pages',
  RELATED_VIDEO: 'Suggested videos',
  SUBSCRIBER: 'Home and subscriptions',
  EXT_URL: 'Other websites and apps',
  NO_LINK_OTHER: 'Direct or unknown',
  NO_LINK_EMBEDDED: 'Embedded players',
  NOTIFICATION: 'Notifications',
  PLAYLIST: 'Playlists',
  YT_PLAYLIST_PAGE: 'Playlist pages',
  END_SCREEN: 'End screens',
  ANNOTATION: 'Annotations',
  CAMPAIGN_CARD: 'Campaign cards',
  ADVERTISING: 'Ads',
  PROMOTED: 'YouTube promotions',
  HASHTAGS: 'Hashtag pages',
  SOUND_PAGE: 'Sound pages',
  LIVE_REDIRECT: 'Live redirects',
  PRODUCT_PAGE: 'Product pages',
  VIDEO_REMIXES: 'Remixes',
  SHORTS_CONTENT_LINKS: 'Links in Shorts',
  WATCH_WITH: 'Creators watching along',
}
const places: Record<string, string> = {
  REEL: 'Reels',
  REELS: 'Reels',
  STORY: 'Stories',
  POST: 'Posts',
  CAROUSEL_CONTAINER: 'Carousels',
  AD: 'Ads',
  LIVE: 'Live',
  IGTV: 'Longer videos',
}
const devices: Record<string, string> = {
  MOBILE: 'Phones',
  DESKTOP: 'Computers',
  TV: 'TVs',
  TABLET: 'Tablets',
  GAME_CONSOLE: 'Game consoles',
  UNKNOWN_PLATFORM: 'Unknown',
}
const services: Record<string, string> = {
  WHATS_APP: 'WhatsApp',
  COPY_PASTE: 'Copied link',
  FACEBOOK_MESSENGER: 'Messenger',
  FACEBOOK_PAGES: 'Facebook pages',
  TEXT_MESSAGE: 'Text message',
  GMAIL: 'Gmail',
  LINKEDIN: 'LinkedIn',
  YOUTUBE: 'YouTube',
}
// A new kind still gets a readable name.
const readable = (key: string) =>
  key.charAt(0).toUpperCase() + key.slice(1).toLowerCase().replaceAll('_', ' ')
const regions = new Intl.DisplayNames(undefined, { type: 'region' })
export function countryName(code: string) {
  try {
    return (code !== 'ZZ' && regions.of(code)) || 'Unknown'
  } catch {
    return code
  }
}
const lists = { sources, places, devices, services }
export const nameOf = (kind: keyof typeof lists, key: string) =>
  lists[kind][key] ?? readable(key)

export const bars = (
  rows: Count[] = [],
  label: (key: string) => string = (key) => key,
  kind?: 'percent',
): Bar[] =>
  rows.map((x) => ({
    ...x,
    label: label(x.key),
    text: amount(x.value, kind),
  }))
