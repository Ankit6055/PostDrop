import assert from 'node:assert/strict'
import { test } from 'node:test'
import { currentFrames, empty, shownText, textFor } from '../src/compose/draft.ts'

const cover = (id, video) => ({ id, frame: video ? { video, at: 1 } : null })
const accounts = ['a', 'b'].map((id) => ({ provider: 'instagram', id }))
const channel = (id, custom = null) => ({ provider: 'instagram', id, custom })

test('text of its own never borrows the shared image or options', () => {
  const d = {
    ...empty,
    caption: 'Shared',
    cover: cover('x'),
    thumbnail: cover('x'),
    reel: { trial: 'auto' },
  }
  assert.equal(textFor(d, null), d)
  const own = textFor(d, { caption: 'Own' })
  assert.deepEqual(
    [own.caption, own.cover, own.thumbnail, own.reel],
    ['Own', undefined, undefined, undefined],
  )
  assert.equal(textFor(d, { cover: cover('y') }).cover.id, 'y')
})
test('frames go with their video, wherever they are, and images stay', () => {
  const d = {
    ...empty,
    cover: cover('frame', 'old'),
    thumbnail: cover('image'),
    channels: [
      channel('a', { caption: 'Own', cover: cover('frame', 'old') }),
      channel('b'),
    ],
  }
  const next = currentFrames(d, ['new', undefined])
  assert.equal(next.cover, null)
  assert.equal(next.thumbnail.id, 'image')
  assert.deepEqual(next.channels, [
    channel('a', { caption: 'Own', cover: null }),
    channel('b'),
  ])
  // Either of the two videos can be the source.
  assert.deepEqual(currentFrames(d, ['new', 'old']), d)
})
test('the image offered to the other platform is one that shows', () => {
  const own = { cover: cover('own') }
  const d = { ...empty, cover: cover('shared') }
  const offered = (channels, list = accounts) =>
    shownText({ ...d, channels }, 'instagram', list).cover?.id
  assert.equal(offered([]), 'shared')
  assert.equal(offered([], []), 'shared')
  assert.equal(offered([channel('a', own), channel('b')]), 'shared')
  assert.equal(offered([channel('a', own)]), 'own')
  assert.equal(offered([channel('a', { caption: '' })]), undefined)
  // An account that's no longer connected has no text to show.
  assert.equal(offered([channel('gone', own)]), 'shared')
})
