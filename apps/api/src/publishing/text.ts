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
const partnerRe = /^(@[\p{L}\p{N}\p{M}_.·-]{3,30}|UC[\w-]{22})$/u
const angleRe = /[<>]/
const hashtagRe = /#[\p{L}\p{N}_]+/gu
const mentionRe = /(?<![\p{L}\p{N}_.])@[a-z0-9._]+/giu
const spaceRe = /\s/
const encoder = new TextEncoder()

export const isPartner = (x: string) => partnerRe.test(x)
export const badPartner =
  'Write the brand partner’s handle with its @, or remove it.'
export const byteLength = (text: string) => encoder.encode(text).length
// What YouTube takes as the text of a video.
export const fitsYouTube = (title: string, description: string) =>
  !!title.trim() &&
  title.length <= 100 &&
  !angleRe.test(title) &&
  !angleRe.test(description) &&
  byteLength(description) <= 5000
export const fitsTags = (tags: string[]) => {
  let len = Math.max(0, tags.length - 1)
  for (let i = 0; i < tags.length; i++) {
    const t = tags[i]
    if (angleRe.test(t)) return false
    len += t.length + (spaceRe.test(t) ? 2 : 0)
    if (len > 500) return false
  }
  return true
}

const count = (text: string, mark: RegExp) => text.match(mark)?.length ?? 0
export const hashtags = (caption: string) => count(caption, hashtagRe)
export const mentions = (caption: string) => count(caption, mentionRe)
// Instagram refuses a caption with more of either.
export const crowded = (caption: string) =>
  hashtags(caption) > 30 || mentions(caption) > 20
// YouTube counts the quotes around a tag with spaces, and the commas between.
export const tagLength = (tags: string[]) => {
  let len = Math.max(0, tags.length - 1)
  for (let i = 0; i < tags.length; i++) {
    const t = tags[i]
    len += t.length + (spaceRe.test(t) ? 2 : 0)
  }
  return len
}

// What LinkedIn takes as the text of a post.
export const longestPost = 3000
// A word with a letter in it, which isn't part of a link or another word.
const topicRe = /(?<![\p{L}\p{N}_/&=?.])#([\p{N}_]*\p{L}[\p{L}\p{M}\p{N}_]*)/gu
const reservedRe = /[\\|{}@[\]()<>#*_~]/g
const plain = (text: string) => text.replace(reservedRe, '\\$&')
// LinkedIn reads these signs as markup, and cuts a text off where it's wrong.
export function little(text: string) {
  let out = ''
  let at = 0
  for (const m of text.matchAll(topicRe)) {
    out += plain(text.slice(at, m.index)) + `{hashtag|\\#|${plain(m[1])}}`
    at = m.index + m[0].length
  }
  return out + plain(text.slice(at))
}
