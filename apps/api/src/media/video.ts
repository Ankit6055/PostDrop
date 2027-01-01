// What the platforms accept, judged from a video's measured facts. The facts
// are stored, the verdict isn't, so a changed rule covers older videos too.

// Goes up when `measure` learns something new. Older facts are measured again.
export const measured = 3
export type Facts = {
  measured?: number
  width: number
  height: number
  duration: number
  codec: string
  fps: number
  // Everything below is missing from videos stored before it was measured.
  audio?: { codec: string | null; rate: number; channels: number } | null
  // Bits per second of the picture alone.
  bitrate?: number
  // As in '4:2:0', or null when the file doesn't say.
  chroma?: string | null
  interlaced?: boolean
  // Whether the index comes before the video itself.
  front?: boolean
  // Whether it's a QuickTime file, and not an MP4.
  mov?: boolean
}
// Meta's reference for Reels says 300 MB, its Postman collection 1 GB.
export const maxReel = 300_000_000

const names: Record<string, string> = {
  avc: 'H.264',
  hevc: 'HEVC',
  vp8: 'VP8',
  vp9: 'VP9',
  av1: 'AV1',
  prores: 'ProRes',
  mp3: 'MP3',
  opus: 'Opus',
  vorbis: 'Vorbis',
  flac: 'FLAC',
  ac3: 'Dolby Digital',
  eac3: 'Dolby Digital Plus',
}
const named = (codec: string | null, other: string) =>
  codec?.startsWith('pcm') || codec === 'ulaw' || codec === 'alaw'
    ? 'uncompressed'
    : (names[codec ?? ''] ?? other)
// Rounded away from the limit, so that a value just past it doesn't read as
// the limit itself.
const over = (n: number) => String(Math.ceil(n * 10) / 10)
const under = (n: number) => String(Math.floor(n * 10) / 10)
const weight = (bytes: number) =>
  bytes < 1e9 ? over(bytes / 1e6) + ' MB' : over(bytes / 1e9) + ' GB'
function time(seconds: number) {
  const s = Math.ceil(seconds)
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

// Everything that's wrong at once, so that one new export can settle it.
function reelProblem(f: Facts, size: number) {
  const found: string[] = []
  if (size > maxReel)
    found.push(`This video is ${weight(size)}. Instagram takes up to 300 MB.`)
  if (f.duration < 3)
    found.push(
      `This video is ${under(f.duration)} seconds long. Instagram needs at least 3.`,
    )
  if (f.duration > 900)
    found.push(
      `This video is ${time(f.duration)} long. Instagram takes up to 15 minutes.`,
    )
  if (f.width > 1920)
    found.push(
      `This video is ${f.width} pixels wide. Instagram takes up to 1920.`,
    )
  const ratio = f.width / f.height
  if (!(ratio >= 0.01 && ratio <= 10))
    found.push(
      `This video is too ${ratio > 10 ? 'wide' : 'narrow'} for Instagram. Use 9:16.`,
    )
  if (!(f.fps >= 22.95 && f.fps <= 60.1))
    found.push(
      f.fps > 0
        ? `This video is ${f.fps > 60 ? over(f.fps) : under(f.fps)} fps. Instagram needs 23–60.`
        : 'The frame rate of this video can’t be read. Instagram needs 23–60 fps.',
    )
  if (f.codec !== 'avc' && f.codec !== 'hevc')
    found.push(
      `This video is in ${named(f.codec, 'another format')}. Instagram needs H.264 or HEVC.`,
    )
  if (f.bitrate && f.bitrate > 25e6)
    found.push(
      `This video is ${over(f.bitrate / 1e6)} Mbps. Instagram takes up to 25 Mbps.`,
    )
  if (f.chroma && f.chroma !== '4:2:0')
    found.push(`This video has ${f.chroma} color. Instagram needs 4:2:0.`)
  if (f.interlaced)
    found.push('This video is interlaced. Instagram needs progressive video.')
  if (f.audio) {
    const { codec, rate, channels } = f.audio
    if (codec !== 'aac')
      found.push(
        `The sound is ${named(codec, 'in another format')}. Instagram needs AAC.`,
      )
    if (!(rate <= 48000))
      found.push(
        `The sound is ${over(rate / 1000)} kHz. Instagram takes up to 48 kHz.`,
      )
    if (channels !== 1 && channels !== 2)
      found.push(
        `The sound has ${channels} channels. Instagram needs mono or stereo.`,
      )
  }
  return found.join(' ')
}
function shortProblem(f: Facts) {
  const found: string[] = []
  if (f.duration > 180)
    found.push(
      `This video is ${time(f.duration)} long. YouTube Shorts can be up to 3 minutes.`,
    )
  if (f.width > f.height)
    found.push(
      `This video is ${f.width} × ${f.height}. YouTube Shorts need a square or vertical one.`,
    )
  return found.join(' ')
}
// LinkedIn's page for its Videos API. It names no codecs.
const maxUpdate = 500_000_000
function updateProblem(f: Facts, size: number) {
  const found: string[] = []
  if (f.mov)
    found.push('This is a MOV file. LinkedIn needs an MP4.')
  if (size > maxUpdate)
    found.push(`This video is ${weight(size)}. LinkedIn takes up to 500 MB.`)
  if (size < 75_000)
    found.push('This file is too small for LinkedIn, which needs at least 75 KB.')
  if (f.duration < 3)
    found.push(
      `This video is ${under(f.duration)} seconds long. LinkedIn needs at least 3.`,
    )
  if (f.duration > 1800)
    found.push(
      `This video is ${time(f.duration)} long. LinkedIn takes up to 30 minutes.`,
    )
  return found.join(' ')
}
export const judge = (f: Facts, size: number) => ({
  instagram: reelProblem(f, size),
  youtube: shortProblem(f),
  linkedin: updateProblem(f, size),
  // Cameras often write files this way, and Instagram may well take them.
  advice:
    f.front === false
      ? 'Instagram asks for files with “fast start” (web optimized), which this isn’t. If it refuses the Reel, export it again with that on.'
      : '',
})

// Reads the numbers in an H.264 header, which are as long as they need to be.
function bits(bytes: Uint8Array) {
  let at = 0
  const bit = () => {
    if (at >= bytes.length * 8) throw Error('Header too short')
    const b = (bytes[at >> 3] >> (7 - (at & 7))) & 1
    at++
    return b
  }
  const read = (n: number) => {
    let v = 0
    while (n--) v = v * 2 + bit()
    return v
  }
  const ue = () => {
    let zeros = 0
    while (!bit()) if (++zeros > 32) throw Error('Bad header')
    return 2 ** zeros - 1 + read(zeros)
  }
  const se = () => {
    const v = ue()
    return v % 2 ? (v + 1) / 2 : -v / 2
  }
  return { bit, read, ue, se }
}
const chromas = ['4:0:0', '4:2:0', '4:2:2', '4:4:4']
const highProfiles = new Set([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135])
const unknown = { chroma: null, interlaced: false }
type Picture = { chroma: string | null; interlaced: boolean }
// The color detail and scan type, from the header stored next to the index.
export function picture(codec: string, header?: Uint8Array): Picture {
  if (!header) return unknown
  try {
    if (codec === 'hevc')
      return {
        chroma: chromas[header[16] & 3],
        // Marked as interlaced, and not as progressive too.
        interlaced: (header[6] & 0xc0) === 0x40,
      }
    if (codec !== 'avc' || !(header[5] & 31)) return unknown
    const length = (header[6] << 8) | header[7]
    // Without the bytes that only keep the data from looking like a marker.
    const sps = header
      .subarray(8, 8 + length)
      .filter((b, i, all) => !(b === 3 && i > 2 && !all[i - 1] && !all[i - 2]))
    const { bit, read, ue, se } = bits(sps.subarray(4))
    ue()
    let chroma = 1
    if (highProfiles.has(sps[1])) {
      chroma = ue()
      if (chroma === 3) bit()
      ue()
      ue()
      bit()
      if (bit())
        for (let i = 0; i < (chroma === 3 ? 12 : 8); i++)
          if (bit())
            for (let j = 0, last = 8, next = 8; j < (i < 6 ? 16 : 64); j++) {
              if (next) next = (last + se() + 256) % 256
              last = next || last
            }
    }
    ue()
    const order = ue()
    if (order === 0) ue()
    else if (order === 1) {
      bit()
      se()
      se()
      for (let n = ue(); n > 0; n--) se()
    }
    ue()
    read(1)
    ue()
    ue()
    return { chroma: chromas[chroma] ?? null, interlaced: !bit() }
  } catch {
    // An odd header is left for Instagram to judge.
    return unknown
  }
}
// Whether the index ('moov') comes before the video ('mdat').
export async function indexFirst(
  size: number,
  read: (start: number, end: number) => Promise<Uint8Array>,
) {
  let head: Uint8Array | undefined
  for (let at = 0, n = 0; at + 8 <= size && n < 64; n++) {
    const need = Math.min(size, at + 16)
    let b: Uint8Array
    if (at === 0) {
      head = await read(0, Math.min(size, 4096))
      b = head.subarray(0, need)
    } else if (head && need <= head.length) {
      b = head.subarray(at, need)
    } else {
      b = await read(at, need)
    }
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
    const type = String.fromCharCode(b[4], b[5], b[6], b[7])
    if (type === 'moov') return true
    if (type === 'mdat') return false
    let length = view.getUint32(0)
    if (length === 1 && b.length === 16) length = Number(view.getBigUint64(8))
    if (length < 8) break
    at += length
  }
  return true
}
