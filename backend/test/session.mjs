import assert from 'node:assert/strict'
import test from 'node:test'
import { createUser, signIn } from './identity.mjs'

export async function request(
  path,
  cookie = '',
  body,
  method = body ? 'POST' : 'GET',
  origin = 'http://localhost:5173',
) {
  return fetch('http://127.0.0.1:8787/api' + path, {
    method,
    headers: { cookie, origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}
const cookieFor = (id) => {
  const { name, value } = signIn(id)
  return name + '=' + value
}
export async function creator() {
  const id = createUser()
  return { id, cookie: cookieFor(id) }
}
test('login, reload, owner checks, origin, logout and replay', async () => {
  const a = await creator(),
    b = await creator()
  assert.equal((await request('/me')).status, 401)
  const path = '/users/' + b.id
  assert.equal((await request(path, a.cookie)).status, 404)
  assert.equal(
    (await request(path, a.cookie, { name: 'bad' }, 'PATCH')).status,
    404,
  )
  assert.equal(
    (
      await request(
        path,
        b.cookie,
        { name: 'bad' },
        'PATCH',
        'https://example.org',
      )
    ).status,
    403,
  )
  assert.equal(
    (await (await request(path, b.cookie)).json()).user.name,
    'Creator',
  )
  assert.equal((await request('/auth/sign-out', a.cookie, {})).status, 200)
  assert.equal((await request('/me', a.cookie)).status, 401)
  const cookie = cookieFor(a.id)
  for (let i = 0; i < 2; i++)
    assert.equal((await (await request('/me', cookie)).json()).user.id, a.id)
})
test('email and password sign-in is gone', async () => {
  const body = {
    name: 'x',
    email: crypto.randomUUID() + '@example.org',
    password: crypto.randomUUID(),
  }
  for (const path of ['/auth/sign-up/email', '/auth/sign-in/email']) {
    const res = await request(path, '', body)
    assert.ok(res.status >= 400 && res.status < 500)
    assert.equal(res.headers.get('set-cookie'), null)
  }
})
