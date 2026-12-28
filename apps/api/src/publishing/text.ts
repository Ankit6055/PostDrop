// What the API and the web app both know about the text and options of a post.

// A post without options gets these.
export const reelDefaults = {
  trial: '' as '' | 'manual' | 'auto',
  feed: true,
  collaborators: [] as string[],
  ai: false,
}
export const shortDefaults = {
  tags: [] as string[],
  ai: false,
  // Someone paid for it, or gave something for it.
  paid: false,
  // The brand's channel, which then sees how the video does.
  partner: '',
}
// A handle such as @brand, or the ID of a channel.
export const isPartner = (x: string) =>
  /^(@[\p{L}\p{N}\p{M}_.·-]{3,30}|UC[\w-]{22})$/u.test(x)
export const badPartner =
  'Write the brand partner’s handle with its @, or remove it.'
export const byteLength = (text: string) =>
  new TextEncoder().encode(text).length
// What YouTube takes as the text of a video.
export const fitsYouTube = (title: string, description: string) =>
  !!title.trim() &&
  title.length <= 100 &&
  !/[<>]/.test(title + description) &&
  byteLength(description) <= 5000
export const fitsTags = (tags: string[]) =>
  tagLength(tags) <= 500 && !/[<>]/.test(tags.join())

const count = (text: string, mark: RegExp) => text.match(mark)?.length ?? 0
export const hashtags = (caption: string) =>
  count(caption, /#[\p{L}\p{N}_]+/gu)
export const mentions = (caption: string) =>
  count(caption, /(?<![\p{L}\p{N}_.])@[a-z0-9._]+/giu)
// Instagram refuses a caption with more of either.
export const crowded = (caption: string) =>
  hashtags(caption) > 30 || mentions(caption) > 20
// YouTube counts the quotes around a tag with spaces, and the commas between.
export const tagLength = (tags: string[]) =>
  tags.reduce((n, t) => n + t.length + (/\s/.test(t) ? 2 : 0), 0) +
  Math.max(0, tags.length - 1)
