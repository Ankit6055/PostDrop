import { execFileSync } from 'node:child_process'
export function video(duration = 4) {
  return execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=180x320:r=30',
    '-t',
    String(duration),
    '-c:v',
    'libx264',
    '-movflags',
    'frag_keyframe+empty_moov',
    '-f',
    'mp4',
    'pipe:1',
  ])
}
