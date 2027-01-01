import type { Account, Platform } from '../accounts/accounts'

// A still image, and the moment it shows if it was taken from a video.
export type Cover = {
  id: string
  frame: { video: string; at: number } | null
}
export type Reel = {
  // Shown to people who don't follow the account first, or not.
  trial: '' | 'manual' | 'auto'
  feed: boolean
  collaborators: string[]
  ai: boolean
}
export type Short = {
  tags: string[]
  ai: boolean
  // Newer than the two above, so some drafts lack them.
  paid?: boolean
  partner?: string
}
export type Text = {
  caption: string
  // LinkedIn's text and who sees it. Drafts from before LinkedIn have neither.
  commentary?: string
  viewers?: 'public' | 'connections'
  still?: Cover | null
  // Instagram's still image, and YouTube's. Drafts from before have neither.
  cover?: Cover | null
  thumbnail?: Cover | null
  title: string
  description: string
  privacy: string
  audience: string
  // Missing until something other than the defaults is chosen.
  reel?: Reel
  short?: Short
}
// A channel without custom text uses the text shared by its platform.
export type Channel = {
  provider: Platform
  id: string
  custom: Partial<Text> | null
}
export type Draft = Text & {
  instagram: boolean
  youtube: boolean
  // Missing from drafts saved before LinkedIn was added.
  linkedin?: boolean
  channels: Channel[]
}
export type Snapshot = Draft & { original: string; alternate: string | null }
export type Post = {
  id: string
  name: string
  draft: Draft & Partial<Pick<Snapshot, 'original' | 'alternate'>>
  updated: number
  // The platforms where every account it goes to has it.
  published: Platform[]
  // Whether only some accounts of a platform have it.
  partly: boolean
  // Published everywhere it goes, and not changed since. No longer a draft.
  done: boolean
}

export const empty: Draft = {
  instagram: true,
  youtube: true,
  linkedin: true,
  caption: '',
  cover: null,
  thumbnail: null,
  title: '',
  description: '',
  privacy: '',
  audience: '',
  commentary: '',
  channels: [],
}
export const platforms: Platform[] = ['instagram', 'youtube', 'linkedin']
export const platformName = {
  instagram: 'Instagram',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
}
// What a video is called there.
export const formatName = {
  instagram: 'Instagram Reel',
  youtube: 'YouTube Short',
  linkedin: 'LinkedIn post',
}

export const sharedText = (d: Text, p: Platform): Partial<Text> =>
  p === 'instagram'
    ? { caption: d.caption, cover: d.cover, reel: d.reel }
    : p === 'linkedin'
      ? { commentary: d.commentary, viewers: d.viewers, still: d.still }
      : {
        title: d.title,
        description: d.description,
        privacy: d.privacy,
        audience: d.audience,
        thumbnail: d.thumbnail,
        short: d.short,
      }
// Text of its own comes with an image and options of its own, even if it has
// none, as in the API's contentFor.
const bare = {
  cover: undefined,
  thumbnail: undefined,
  still: undefined,
  viewers: undefined,
  reel: undefined,
  short: undefined,
}
export const textFor = <T extends Text>(
  d: T,
  custom?: Partial<Text> | null,
): T => (custom ? { ...d, ...bare, ...custom } : d)

// The channels a draft posts to. An only account needs no choosing, unless the
// draft was meant for another one that is no longer connected.
export function channelsFor(
  d: Draft,
  p: Platform,
  accounts: Account[],
): Channel[] {
  const picked = d.channels.filter((c) => c.provider === p)
  const mine = accounts.filter((a) => a.provider === p)
  return picked.length || mine.length !== 1
    ? picked
    : [{ provider: p, id: mine[0].id, custom: null }]
}
// Writes an implied choice down, so connecting another account can't change it.
export const settle = (d: Draft, accounts?: Account[]): Draft =>
  accounts
    ? {
        ...d,
        channels: platforms.flatMap((p) =>
          d[p]
            ? channelsFor(d, p, accounts)
            : d.channels.filter((c) => c.provider === p),
        ),
      }
    : d
const connected = (d: Draft, p: Platform, accounts: Account[]) =>
  channelsFor(d, p, accounts).filter((c) => accounts.some((a) => a.id === c.id))
// Whether every account of a platform has its own text, so none uses the shared.
export function allOwn(d: Draft, p: Platform, accounts: Account[]) {
  const live = connected(d, p, accounts)
  return live.length > 0 && live.every((c) => c.custom)
}
// The text in a platform's card. When all its accounts have their own, the
// shared one isn't shown, so what it still holds shouldn't turn up elsewhere.
export function shownText(d: Draft, p: Platform, accounts: Account[]) {
  const live = connected(d, p, accounts)
  return (live.every((c) => c.custom) && live[0]?.custom) || d
}
// Drops frames of videos the draft no longer uses. Uploaded images stay.
export function currentFrames(d: Draft, videos: (string | undefined)[]): Draft {
  const stale = (c?: Cover | null) =>
    !!c?.frame && !videos.includes(c.frame.video)
  const clean = <T extends Partial<Text>>(t: T): T => ({
    ...t,
    ...(stale(t.cover) && { cover: null }),
    ...(stale(t.thumbnail) && { thumbnail: null }),
    ...(stale(t.still) && { still: null }),
  })
  return {
    ...clean(d),
    channels: d.channels.map((c) => ({
      ...c,
      custom: c.custom && clean(c.custom),
    })),
  }
}
