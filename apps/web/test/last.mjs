// What a browser keeps of the studio, so that the next visit opens with it: only
// for whoever it belongs to, and not for long.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as last from '../src/shared/last.ts'

const define = (name, value) =>
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
// Like the browser's, whose keys can be listed.
function storage() {
  const hidden = { enumerable: false, configurable: true }
  return Object.defineProperties({}, {
    getItem: { ...hidden, value(key) { return Object.hasOwn(this, key) ? this[key] : null } },
    setItem: {
      ...hidden,
      value(key, value) {
        if (this.full) throw new DOMException('Full', 'QuotaExceededError')
        this[key] = String(value)
      },
    },
    removeItem: { ...hidden, value(key) { delete this[key] } },
    full: { ...hidden, writable: true, value: false },
  })
}
const day = 86400000
const ana = { id: 'ana', name: 'Ana', email: 'ana@example.org', createdAt: '2026-01-01' }
const ben = { ...ana, id: 'ben', name: 'Ben' }

test('the next visit opens with what was there, and only for the same person', () => {
  define('localStorage', storage())
  localStorage.setItem('postdrop-theme', 'light')
  assert.equal(last.lastUser(), undefined)
  // Nobody is known yet, so nothing may be kept.
  last.openLast('ana')
  last.rememberPhoto('x')
  last.keepLast('jobs', '[1]')
  assert.equal(last.lastKept('jobs'), undefined)
  last.rememberUser(ana)
  last.keepLast('jobs', '[1]')

  assert.deepEqual(last.lastUser(), ana)
  // Not before it's known whose studio is open.
  last.openLast('')
  assert.equal(last.lastKept('jobs'), undefined)
  last.openLast('ana')
  assert.deepEqual(last.lastKept('jobs'), [1])
  last.rememberPhoto('data:image/jpeg;base64,x')
  assert.equal(last.lastUser().image, 'data:image/jpeg;base64,x')
  assert.deepEqual(last.lastKept('jobs'), [1])

  // Another tab signs in as someone else. What still arrives here isn't theirs.
  last.rememberUser(ben)
  last.keepLast('posts', '["Ana’s"]')
  assert.equal(last.lastKept('jobs'), undefined)
  last.openLast('ben')
  assert.equal(last.lastKept('jobs'), undefined)
  assert.equal(last.lastKept('posts'), undefined)
  assert.equal(localStorage.getItem('postdrop-theme'), 'light')
})
test('it goes after a week, and with the session', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-01') })
  define('localStorage', storage())
  last.openLast('ana')
  last.rememberUser(ana, new Date(Date.now() + 30 * day))
  last.keepLast('accounts', '{}')
  t.mock.timers.tick(7 * day - 1)
  assert.ok(last.lastUser())
  t.mock.timers.tick(1)
  assert.equal(last.lastUser(), undefined)
  assert.equal(last.lastKept('accounts'), undefined)
  // Coming back later starts over, rather than with what was there then.
  last.rememberUser(ana, new Date(Date.now() + day).toISOString())
  assert.equal(last.lastKept('accounts'), undefined)
  // A session that ends sooner takes it along.
  t.mock.timers.tick(day)
  assert.equal(last.lastUser(), undefined)
})
test('a full, blocked or damaged storage only means waiting for the answers', () => {
  define('localStorage', storage())
  last.openLast('ana')
  last.rememberUser(ana)
  last.keepLast('jobs', '[1]')
  // Too much, or no room. The older copy would be wrong by then.
  last.keepLast('jobs', JSON.stringify('x'.repeat(400000)))
  assert.equal(last.lastKept('jobs'), undefined)
  last.keepLast('jobs', '[1]')
  localStorage.full = true
  last.keepLast('jobs', '[2]')
  last.rememberUser(ben)
  localStorage.full = false
  assert.equal(last.lastUser(), undefined)
  last.rememberUser(ana)
  localStorage.setItem('postdrop-last-jobs', '[1')
  assert.equal(last.lastKept('jobs'), undefined)
  for (const broken of ['{', 'null', '5', '{"user":{}}']) {
    localStorage.setItem('postdrop-last-user', broken)
    assert.equal(last.lastUser(), undefined)
  }
  const blocked = () => {
    throw new DOMException('Blocked', 'SecurityError')
  }
  Object.defineProperty(globalThis, 'localStorage', { get: blocked, configurable: true })
  last.rememberUser(ana)
  last.keepLast('jobs', '[1]')
  last.erase()
  assert.equal(last.lastUser(), undefined)
  assert.equal(last.lastKept('jobs'), undefined)
})
// The last one, since a page that signed out keeps nothing until it's loaded again.
test('nothing is kept any more after signing out', () => {
  define('localStorage', storage())
  last.openLast('ana')
  last.rememberUser(ana)
  last.keepLast('posts', '[]')
  last.stopKeeping()
  // Answers that were on their way change nothing any more.
  last.rememberUser(ana)
  last.keepLast('posts', '[]')
  last.rememberPhoto('x')
  assert.deepEqual(Object.keys(localStorage), [])
})
