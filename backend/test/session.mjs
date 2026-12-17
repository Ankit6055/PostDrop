import assert from 'node:assert/strict'
import test from 'node:test'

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
export async function creator() {
  const credentials = {
    email: crypto.randomUUID() + '@example.org',
    password: crypto.randomUUID(),
  }
  const res = await request('/auth/sign-up/email', '', {
    name: 'Creator',
    ...credentials,
  })
  assert.equal(res.status, 200)
  return {
    credentials,
    id: (await res.json()).user.id,
    cookie: res.headers.get('set-cookie').split(';')[0],
  }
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
  const login = await request('/auth/sign-in/email', '', a.credentials)
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie').split(';')[0]
  for (let i = 0; i < 2; i++)
    assert.equal((await (await request('/me', cookie)).json()).user.id, a.id)
})
