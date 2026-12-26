import { api } from './media.mjs'
import { creator, request } from './session.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
// Adds an account, or renews the given one, and returns it.
export async function connect(cookie, p, account) {
  const before = await api('/accounts', cookie)
  assert.equal(before.mode, 'demo')
  await api('/connect/' + p, cookie, account ? { account } : {})
  const { pending } = await api('/accounts', cookie)
  const { id, external } = pending.find((a) => a.provider === p)
  await api('/confirm', cookie, { id })
  const { accounts } = await api('/accounts', cookie)
  return accounts.find((a) => a.provider === p && a.external === external)
}
export const disconnect = (cookie, { id }) =>
  request('/accounts/' + id, cookie, undefined, 'DELETE')
test('preview, confirmation ownership, replay and discarding', async () => {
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
  await api('/confirm/' + id, b.cookie, undefined, 'DELETE')
  await api('/confirm', a.cookie, { id })
  assert.equal((await request('/confirm', a.cookie, { id })).status, 409)
  await api('/connect/youtube', a.cookie, {})
  const again = (await api('/accounts', a.cookie)).pending[0]
  await api('/confirm/' + again.id, a.cookie, undefined, 'DELETE')
  assert.deepEqual((await api('/accounts', a.cookie)).pending, [])
  assert.equal(
    (await request('/confirm', a.cookie, { id: again.id })).status,
    409,
  )
  assert.equal((await request('/connect/other', a.cookie, {})).status, 400)
  const list = await api('/accounts', a.cookie)
  assert.equal(list.accounts.length, 1)
  assert.ok(!JSON.stringify(list).includes('secret'))
})
test('several accounts per platform, renewing and removing only one', async () => {
  const { cookie } = await creator()
  const other = await creator()
  // Two consents can wait at once, and confirming one keeps the other.
  await api('/connect/youtube', cookie, {})
  await api('/connect/youtube', cookie, {})
  const { pending } = await api('/accounts', cookie)
  assert.equal(new Set(pending.map((a) => a.external)).size, 2)
  await api('/confirm', cookie, { id: pending[0].id })
  assert.equal((await api('/accounts', cookie)).pending.length, 1)
  await api('/confirm', cookie, { id: pending[1].id })
  await connect(cookie, 'instagram')
  const { accounts } = await api('/accounts', cookie)
  assert.equal(accounts.length, 3)
  const [first, second] = accounts.filter((a) => a.provider === 'youtube')
  assert.deepEqual(
    [first.label, second.label],
    ['Sample channel', 'Sample channel 2'],
  )
  const renewed = await connect(cookie, 'youtube', first.id)
  assert.equal(renewed.id, first.id)
  assert.equal((await api('/accounts', cookie)).accounts.length, 3)
  for (const [p, c] of [
    ['instagram', cookie],
    ['youtube', other.cookie],
  ])
    assert.equal(
      (await request('/connect/' + p, c, { account: first.id })).status,
      404,
    )
  assert.equal((await disconnect(other.cookie, first)).status, 404)
  assert.equal((await disconnect(cookie, first)).status, 200)
  assert.equal((await disconnect(cookie, first)).status, 404)
  const left = (await api('/accounts', cookie)).accounts
  assert.deepEqual(
    left.map((a) => a.id).sort(),
    accounts
      .filter((a) => a.id !== first.id)
      .map((a) => a.id)
      .sort(),
  )
})
