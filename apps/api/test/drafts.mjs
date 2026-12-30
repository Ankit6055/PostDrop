// When a saved draft counts as published, and so leaves the list of drafts.
import test from 'node:test'
import assert from 'node:assert/strict'
import { outcome } from '../src/publishing/drafts.ts'
import { contentFor } from '../src/media/media.ts'

const ig = { provider: 'instagram', id: 'ig', custom: null }
const a = { provider: 'youtube', id: 'a', custom: null }
const b = { provider: 'youtube', id: 'b', custom: null }
const connected = new Set(['ig', 'a', 'b'])
const make = (rest) => ({
  original: 'video',
  alternate: null,
  instagram: true,
  youtube: true,
  caption: 'Caption',
  title: 'Title',
  description: '',
  privacy: 'public',
  audience: 'general',
  channels: [ig, a],
  ...rest,
})
const sent = (d, c, account = c.id) => ({
  post: 'post',
  provider: c.provider,
  metadata: JSON.stringify(contentFor(d, c.id)),
  account,
})
const see = (d, jobs, accounts = connected) => {
  const { published, partly, done } = outcome(d, jobs, accounts)
  return [published.join(), partly, done]
}

test('a draft is done once every platform it goes to has it', () => {
  const d = make()
  assert.deepEqual(see(d, []), ['', false, false])
  assert.deepEqual(see(d, [sent(d, a)]), ['youtube', false, false])
  assert.deepEqual(see(d, [sent(d, a), sent(d, ig)]), [
    'instagram,youtube',
    false,
    true,
  ])
  // Unticking the other platform finishes it too.
  assert.deepEqual(see(make({ instagram: false }), [sent(d, a)]), [
    'youtube',
    false,
    true,
  ])
  assert.deepEqual(see(make({ channels: undefined }), []), ['', false, false])
})
test('a platform without an account is not waited for', () => {
  const d = make({ channels: [a] })
  assert.deepEqual(see(d, [], new Set(['a'])), ['', false, false])
  assert.deepEqual(see(d, [sent(d, a)], new Set(['a'])), ['youtube', false, true])
  // Connecting one later doesn't bring the post back, until it's chosen.
  assert.deepEqual(see(d, [sent(d, a)]), ['youtube', false, true])
  assert.deepEqual(see(make(), [sent(d, a)]), ['youtube', false, false])
  // Changes made since still do.
  assert.deepEqual(see({ ...d, title: 'Better' }, [sent(d, a)]), [
    'youtube',
    false,
    false,
  ])
})
test('every account of a platform counts', () => {
  const d = make({ instagram: false, channels: [a, b] })
  assert.deepEqual(see(d, [sent(d, a)]), ['', true, false])
  assert.deepEqual(see(d, [sent(d, a), sent(d, b)]), ['youtube', false, true])
})
test('changes made after publishing keep a draft', () => {
  const d = make({ instagram: false, channels: [a] })
  const jobs = [sent(d, a)]
  assert.deepEqual(see({ ...d, title: 'Better' }, jobs), ['youtube', false, false])
  // Instagram's text isn't what YouTube got.
  assert.deepEqual(see({ ...d, caption: 'Other' }, jobs), ['youtube', false, true])
})
test('a disconnected account neither hides nor brings back a draft', () => {
  const own = { ...a, custom: { title: 'Its own' } }
  const d = make({ instagram: false, channels: [own] })
  assert.deepEqual(see(d, [sent(d, own, null)], new Set()), ['youtube', false, true])
  // The one that's gone never got it.
  const two = make({ instagram: false, channels: [a, b] })
  assert.deepEqual(see(two, [sent(two, a)], new Set(['a'])), ['', true, false])
})
