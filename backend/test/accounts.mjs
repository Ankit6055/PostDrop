import { api } from './media.mjs'
import { creator, request } from './session.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
export async function connect(cookie, p) {
  const before = await api('/accounts', cookie)
  assert.equal(before.mode, 'demo')
  await api('/connect/' + p, cookie, {})
  const { pending } = await api('/accounts', cookie)
  const { id } = pending.find((a) => a.provider === p)
  await api('/confirm', cookie, { id })
  return id
}
test('preview, confirmation ownership, replay, replacement and disconnect', async () => {
  const a = await creator(),
    b = await creator()
  const path = '/connect/instagram'
  assert.equal((await api('/accounts', a.cookie)).mode, 'demo')
  await api(path, a.cookie, {})
  const { pending, accounts } = await api('/accounts', a.cookie)
  assert.equal(accounts.length, 0)
  const { id, label } = pending[0]
  assert.equal(label, '@sample.creator')
  assert.equal((await request('/confirm', b.cookie, { id })).status, 409)
  await api('/confirm', a.cookie, { id })
  assert.equal((await request('/confirm', a.cookie, { id })).status, 409)
  await connect(a.cookie, 'instagram')
  await api('/connect/youtube', a.cookie, {})
  await connect(a.cookie, 'youtube')
  assert.deepEqual((await api('/accounts', a.cookie)).pending, [])
  assert.equal((await request('/connect/other', a.cookie, {})).status, 400)
  const list = await api('/accounts', a.cookie)
  assert.equal(list.accounts.length, 2)
  assert.ok(!JSON.stringify(list).includes('secret'))
  await api(path, a.cookie, {}, 'DELETE')
  assert.equal((await api('/accounts', a.cookie)).accounts.length, 1)
})
