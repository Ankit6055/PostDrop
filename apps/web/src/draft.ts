import type { Account, Platform } from './accounts'

export type Reel = {
  // Shown to people who don't follow the account first, or not.
  trial: '' | 'manual' | 'auto'
  feed: boolean
  collaborators: string[]
  ai: boolean
}
export type Short = { tags: string[]; ai: boolean }
export type Text = {
  caption: string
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
  channels: Channel[]
}
export type Snapshot = Draft & { original: string; alternate: string | null }
export type Post = { id: string; name: string; draft: Draft; updated: number }

export const empty: Draft = {
  instagram: true,
  youtube: true,
  caption: '',
  title: '',
  description: '',
  privacy: '',
  audience: '',
  channels: [],
}
export const platforms: Platform[] = ['instagram', 'youtube']
export const platformName = { instagram: 'Instagram', youtube: 'YouTube' }

export const sharedText = (d: Text, p: Platform): Partial<Text> =>
  p === 'instagram'
    ? { caption: d.caption, reel: d.reel }
    : {
        title: d.title,
        description: d.description,
        privacy: d.privacy,
        audience: d.audience,
        short: d.short,
      }
// Text of its own comes with options of its own, as in the API's contentFor.
export const textFor = <T extends Text>(
  d: T,
  custom?: Partial<Text> | null,
): T =>
  custom ? { ...d, reel: undefined, short: undefined, ...custom } : d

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
