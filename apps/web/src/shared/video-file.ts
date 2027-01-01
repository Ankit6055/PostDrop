const largest = 4 * 1024 ** 3
// Why a file can't be uploaded. Said at once, not after reading all of it.
export function refuseFile(f: File) {
  if (
    !['video/mp4', 'video/quicktime'].includes(f.type) &&
    !/\.(mp4|mov)$/i.test(f.name)
  )
    return 'Choose an MP4 or MOV video.'
  if (!f.size) return 'This file is empty. Choose another one.'
  if (f.size > largest) return 'Choose a video up to 4 GB.'
}
