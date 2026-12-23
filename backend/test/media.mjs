import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { request, creator } from './session.mjs'

export async function api(path, cookie, body, method) {
  const res = await request(path, cookie, body, method)
  const data = await res.json()
  assert.equal(res.ok, true, path + ' ' + data.error)
  return data
}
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
export async function upload(cookie, bytes) {
  const body = {
    size: bytes.length,
    name: 'reel.mp4',
    fingerprint: 'a'.repeat(64),
  }
  const { id, chunk } = await api('/uploads', cookie, body)
  const path = '/uploads/' + id
  for (let part = 1; (part - 1) * chunk < bytes.length; part++) {
    const { url } = await api(path + '/sign', cookie, { part })
    assert.ok(url.startsWith('/api/uploads/'))
    const put = await fetch('http://127.0.0.1:8787' + url, {
      method: 'PUT',
      headers: { cookie, origin: 'http://localhost:5173' },
      body: bytes.subarray((part - 1) * chunk, part * chunk),
    })
    assert.equal(put.status, 200)
    const etag = put.headers.get('etag')
    await api(path + '/ack', cookie, { part, etag })
    const resumed = await api('/uploads', cookie, body)
    assert.equal(resumed.id, id)
    assert.equal(resumed.parts[part], etag)
  }
  return api(path + '/finish', cookie, {})
}
export function draft(original, accounts = []) {
  return {
    original,
    alternate: null,
    title: 'Test',
    description: '',
    caption: 'Test',
    instagram: true,
    youtube: true,
    privacy: 'private',
    audience: 'general',
    channels: accounts.map(({ provider, id }) => ({
      provider,
      id,
      custom: null,
    })),
  }
}
test('resume multipart, validate both exports and isolate drafts', async () => {
  const { cookie } = await creator(),
    b = await creator()
  const large = Buffer.concat([video(), Buffer.alloc(16 * 1024 * 1024)])
  const original = await upload(cookie, large)
  assert.equal(original.youtube, '')
  assert.equal(original.instagram, '')
  const short = await upload(cookie, video(2))
  assert.ok(short.instagram)
  assert.equal(short.youtube, '')
  await assert.rejects(
    upload(cookie, Buffer.from('bad video')),
    /Cannot verify/,
  )
  const path = '/posts/' + crypto.randomUUID(),
    body = { ...draft(short.id), alternate: original.id }
  await api(path, cookie, body, 'PUT')
  assert.deepEqual((await api(path, cookie)).draft, body)
  assert.equal((await request('/media/' + short.id, b.cookie)).status, 404)
  assert.equal((await request(path, b.cookie)).status, 404)
  assert.equal((await request(path, b.cookie, body, 'PUT')).status, 404)
  assert.deepEqual(await api('/posts', b.cookie), [])
})
