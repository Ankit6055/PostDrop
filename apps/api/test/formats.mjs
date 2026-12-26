import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { live } from './live.mjs'
import { verdict } from '../src/media/media.ts'
import { judge, maxReel } from '../src/media/video.ts'

const folder = mkdtempSync(join(tmpdir(), 'postdrop-'))
test.after(() => rmSync(folder, { recursive: true }))
let n = 0
function make({ sound, video = [], codec = ['libx264'], fast = true, type = 'mp4', size = '180x320' } = {}) {
  const file = join(folder, ++n + '.' + type)
  execFileSync('ffmpeg', [
    ...['-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=blue:s=${size}:r=30`],
    ...(sound ? ['-f', 'lavfi', '-i', 'sine'] : []),
    ...['-t', '4', '-c:v', ...codec, ...video],
    ...(sound ? ['-c:a', 'aac', ...sound] : []),
    ...(fast ? ['-movflags', '+faststart'] : []),
    file,
  ])
  return readFileSync(file)
}
// A stored file, which reads as zeros after its last byte.
async function check(t, bytes, size = bytes.length, info = null) {
  const w = live(t)
  w.env.MEDIA.get = async (id, { range: { offset, length } }) => ({
    arrayBuffer: async () => {
      const out = new Uint8Array(Math.min(length, size - offset))
      out.set(bytes.subarray(offset, offset + out.length))
      return out.buffer
    },
  })
  w.db.prepare('UPDATE media_assets SET size=?,info=?').run(size, info)
  const a = w.db.prepare('SELECT * FROM media_assets').get()
  const v = await verdict(w.env, a)
  return { ...v, facts: JSON.parse(w.db.prepare('SELECT info FROM media_assets').get().info) }
}
test('usual exports pass, for both platforms', async (t) => {
  const stereo = ['-ar', '48000', '-ac', '2']
  for (const [options, front] of [
    [{ sound: stereo }],
    [{ sound: ['-ar', '44100', '-ac', '1'], codec: ['libx265', '-tag:v', 'hvc1'], type: 'mov' }],
    [{ video: ['-profile:v', 'baseline', '-pix_fmt', 'yuv420p'] }],
  ]) {
    const { instagram, youtube, advice, facts } = await check(t, make(options))
    assert.deepEqual([instagram, youtube, advice], ['', '', ''])
    assert.deepEqual([facts.chroma, facts.interlaced, facts.front], ['4:2:0', false, true])
  }
})
test('what Instagram refuses is named, and YouTube can still have it', async (t) => {
  const cases = [
    [{ sound: ['-ar', '96000', '-ac', '2'] }, /48 kHz/],
    [{ sound: ['-ar', '48000', '-ac', '6'] }, /mono or stereo/],
    [{ video: ['-pix_fmt', 'yuv422p'] }, /4:2:0/],
    [{ video: ['-pix_fmt', 'yuv444p'] }, /4:2:0/],
    [{ video: ['-pix_fmt', 'yuv422p'], codec: ['libx265', '-tag:v', 'hvc1'] }, /4:2:0/],
    [{ video: ['-flags', '+ildct+ilme'] }, /progressive/],
    [{ size: '360x640', video: ['-vf', 'noise=alls=100:allf=t', '-preset', 'ultrafast', '-qp', '8'] }, /25 Mbps/],
  ]
  for (const [options, reason] of cases) {
    const { instagram, youtube } = await check(t, make(options))
    assert.match(instagram, reason, JSON.stringify(options))
    assert.equal(youtube, '')
  }
})
test('padding isn’t bitrate, and 300 MB is the most for a Reel', async (t) => {
  const bytes = make({ sound: ['-ar', '48000', '-ac', '2'] })
  assert.equal((await check(t, bytes, maxReel)).instagram, '')
  for (const size of [maxReel + 1, 320_000_000, 4 * 1024 ** 3]) {
    const { instagram, youtube } = await check(t, bytes, size)
    assert.match(instagram, /up to 300 MB/)
    assert.equal(youtube, '')
  }
})
test('a file with its index at the end is only advised against', async (t) => {
  const { instagram, advice } = await check(t, make({ fast: false }))
  assert.equal(instagram, '')
  assert.match(advice, /fast start/)
})
test('older verdicts are replaced by measuring again', async (t) => {
  const bytes = make({ sound: ['-ar', '96000', '-ac', '2'] })
  const old = JSON.stringify({ width: 180, height: 320, duration: 4, codec: 'avc', fps: 30, instagram: '', youtube: '' })
  const { instagram, facts } = await check(t, bytes, bytes.length, old)
  assert.match(instagram, /48 kHz/)
  assert.equal(facts.audio.rate, 96000)
  assert.equal('instagram' in facts, false)
  // One that can't be read isn't approved either.
  assert.equal((await verdictOf(t, Buffer.from('not a video'), old)), null)
})
async function verdictOf(t, bytes, info) {
  const w = live(t)
  w.env.MEDIA.get = async (id, { range: { offset, length } }) => ({
    arrayBuffer: async () => new Uint8Array(bytes.subarray(offset, offset + length)).buffer,
  })
  w.db.prepare('UPDATE media_assets SET size=?,info=?').run(bytes.length, info)
  return verdict(w.env, w.db.prepare('SELECT * FROM media_assets').get())
}
test('shapes outside Instagram’s range are refused', () => {
  const f = { width: 1, height: 200, duration: 4, codec: 'avc', fps: 30 }
  assert.match(judge(f, 1).instagram, /too narrow/)
  assert.match(judge({ ...f, width: 1100, height: 100 }, 1).instagram, /too wide/)
})
