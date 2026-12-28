import assert from 'node:assert/strict'
import { test } from 'node:test'
import { brief } from '../src/shared/brief.ts'
import { currentFrames, empty, shownText, textFor } from '../src/compose/draft.ts'

const cover = (id, video) => ({ id, frame: video ? { video, at: 1 } : null })
const accounts = ['a', 'b'].map((id) => ({ provider: 'instagram', id }))
const channel = (id, custom = null) => ({ provider: 'instagram', id, custom })

test('only a long file name is shortened, and it keeps its end', () => {
  const long = 'AQNhKNfm8Ze460koBCely9OMmdAm6LcsEiE5RGe3dKk2DUY-FkhbS3ywNz.mp4'
  assert.equal(brief(long), 'AQNhKNfm8Ze460koBC…S3ywNz.mp4')
  assert.equal(brief(long.replace('.mp4', '.MOV')), 'AQNhKNfm8Ze460koBC…S3ywNz.MOV')
  assert.equal(brief('a'.repeat(28) + '.mp4'), 'a'.repeat(28) + '.mp4')
  assert.equal(brief(''), '')
  // A title is never cut, and neither is an emoji.
  assert.equal(brief('My title '.repeat(10)), 'My title '.repeat(10))
  assert.equal(brief('👩🏽‍💻'.repeat(40) + '.mp4'), '👩🏽‍💻'.repeat(18) + '…' + '👩🏽‍💻'.repeat(6) + '.mp4')
})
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
