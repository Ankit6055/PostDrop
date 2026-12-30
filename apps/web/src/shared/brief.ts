const longest = 32
const videoExt = /\.(mp4|mov)$/i
const segmenter = new Intl.Segmenter()
// The start and the end of a long file name. What tells two exports of a video
// apart is often at the end. Titles people wrote themselves stay whole.
export function brief(name: string) {
  if (!videoExt.test(name)) return name
  // By characters as people see them, since an emoji can be several long.
  const letters = [...segmenter.segment(name)].map((s) => s.segment)
  return letters.length > longest
    ? letters.slice(0, 18).join('').trimEnd() +
        '…' +
        letters.slice(-10).join('').trimStart()
    : name
}
