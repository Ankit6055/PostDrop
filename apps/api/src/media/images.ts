import type { Hono } from 'hono'
import type { AppEnv } from '../index'
import { hold } from './media'
import { check, report } from '../shared'

// The browser turns every cover into a JPEG, the one format Instagram takes.
// Both platforms accept files of this size.
export const maxImage = 2 * 1024 ** 2
// Reads the size from the header, or resolves to null if this isn't a JPEG.
export function jpegSize(b: Uint8Array) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  for (let i = 2; i + 8 < b.length; ) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]
    if (marker === 0xff) {
      i++
      continue
    }
    if (marker === 0xd9 || marker === 0xda) return null
    // Frame headers, without the three tables that share their range.
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    ) {
      const height = (b[i + 5] << 8) | b[i + 6],
        width = (b[i + 7] << 8) | b[i + 8]
      return width && height ? { width, height } : null
    }
    i += 2 + ((b[i + 2] << 8) | b[i + 3])
  }
  return null
}
export function imageRoutes(app: Hono<AppEnv>) {
  app.post('/api/images', async (c) => {
    const fits = (n: number) => check(n <= maxImage, 'Choose a smaller image.')
    // Browsers always say how much they send. Nothing else is read.
    fits(Number(c.req.header('Content-Length') ?? Infinity))
    const bytes = new Uint8Array(await c.req.arrayBuffer())
    fits(bytes.length)
    const info = jpegSize(bytes)
    check(info, 'This image can’t be used. Choose another one.')
    const owner = c.var.user.id,
      db = c.env.DB
    const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    const fingerprint =
      'image:' + Array.from(sum, (x) => x.toString(16).padStart(2, '0')).join('')
    const known = await db
      .prepare(
        `UPDATE media_assets SET updated=? WHERE id=(SELECT id FROM media_assets
 WHERE owner=? AND fingerprint=? AND status='ready' LIMIT 1) AND status='ready' RETURNING id`,
      )
      .bind(Date.now(), owner, fingerprint)
      .first<string>('id')
    if (known) return c.json({ id: known })
    const id = crypto.randomUUID()
    await hold(c.env, {
      id,
      owner,
      name: 'cover.jpg',
      size: bytes.length,
      upload: '',
      fingerprint,
    })
    const settle = (status: string, updated: number) =>
      db
        .prepare(
          "UPDATE media_assets SET status=?,updated=?,info=? WHERE id=? AND status='uploading'",
        )
        .bind(status, updated, JSON.stringify(info), id)
        .run()
    try {
      await c.env.MEDIA.put(id, bytes, {
        httpMetadata: { contentType: 'image/jpeg' },
      })
    } catch (e) {
      report('image', e, { asset: id })
      // The next cleanup removes whatever was stored.
      await settle('invalid', 0)
      check(false, 'Couldn’t save the image. Try again.', 503)
    }
    if (!(await settle('ready', Date.now())).meta.changes) {
      // The account was deleted meanwhile.
      await c.env.MEDIA.delete(id)
      check(false, 'Couldn’t save the image. Try again.', 409)
    }
    return c.json({ id })
  })
}
