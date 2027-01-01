import {
  badPartner,
  crowded,
  isPartner,
  tagLength,
} from '../../../api/src/publishing/text'
import type { Platform } from '../accounts/accounts'
import type { Text } from '../compose/draft'

const listFormat = new Intl.ListFormat('en')
const encoder = new TextEncoder()
const angleRe = /[<>]/
// What a platform still needs of the text before it takes a post, or nothing.
export function missing(p: Platform, t: Text) {
  if (p === 'instagram')
    return crowded(t.caption)
      ? 'Use up to 30 hashtags and 20 mentions in the caption.'
      : ''
  const parts = [
    !t.title.trim() && 'a title',
    !t.privacy && 'the visibility',
    !t.audience && 'the audience',
  ].filter((x) => x !== false)
  if (parts.length)
    return 'Add ' + listFormat.format(parts) + ' first.'
  // YouTube counts bytes, and most letters outside English take two or more.
  if (encoder.encode(t.description).length > 5000)
    return 'Shorten the description. Emoji and non-English letters count as more than one character on YouTube.'
  if (tagLength(t.short?.tags ?? []) > 500)
    return 'Remove some tags. Together they can have up to 500 characters.'
  if (t.short?.partner && !isPartner(t.short.partner)) return badPartner
  return angleRe.test(t.title) || angleRe.test(t.description)
    ? 'Remove < and > from the title and description.'
    : ''
}
