// What the platforms accept, judged from a video's measured facts. The facts
// are stored, the verdict isn't, so a changed rule covers older videos too.

// Goes up when `measure` learns something new. Older facts are measured again.
export const measured = 2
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
}
// Meta's reference for Reels says 300 MB, its Postman collection 1 GB.
export const maxReel = 300_000_000

function reelProblem(f: Facts, size: number) {
  if (size > maxReel)
    return 'Instagram takes files up to 300 MB. Attach a smaller Instagram export. YouTube can still use this one.'
  if (f.duration < 3 || f.duration > 900)
    return 'Use a Reel from 3 seconds to 15 minutes.'
  const ratio = f.width / f.height
  if (
    f.width > 1920 ||
    !['avc', 'hevc'].includes(f.codec) ||
    (f.audio && f.audio.codec !== 'aac') ||
    !(f.fps >= 22.95 && f.fps <= 60.1)
  )
    return 'Use H.264 or HEVC, AAC audio, 23–60 fps and up to 1920 pixels wide.'
  if (!(ratio >= 0.01 && ratio <= 10))
    return 'This video is too narrow or too wide for Instagram. Use 9:16.'
  if (f.audio && !(f.audio.rate <= 48000 && [1, 2].includes(f.audio.channels)))
    return 'Export the sound for Instagram in mono or stereo, at 48 kHz or less.'
  if (f.bitrate && f.bitrate > 25e6)
    return 'Export this for Instagram at 25 Mbps or less.'
  if ((f.chroma && f.chroma !== '4:2:0') || f.interlaced)
    return 'Export this for Instagram as progressive video with 4:2:0 color.'
  return ''
}
export const judge = (f: Facts, size: number) => ({
  instagram: reelProblem(f, size),
  youtube:
    f.duration > 180 || f.width > f.height
      ? 'Use a square or vertical Short up to 3 minutes.'
      : '',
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
      .slice(8, 8 + length)
      .filter((b, i, all) => !(b === 3 && i > 2 && !all[i - 1] && !all[i - 2]))
    const { bit, read, ue, se } = bits(sps.slice(4))
    ue()
    let chroma = 1
    if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].includes(sps[1])) {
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
  for (let at = 0, n = 0; at + 8 <= size && n < 64; n++) {
    const b = await read(at, Math.min(size, at + 16))
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
    const type = String.fromCharCode(...b.subarray(4, 8))
    if (type === 'moov') return true
    if (type === 'mdat') return false
    let length = view.getUint32(0)
    if (length === 1 && b.length === 16) length = Number(view.getBigUint64(8))
    if (length < 8) break
    at += length
  }
  return true
}
