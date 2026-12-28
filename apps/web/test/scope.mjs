// Which accounts the studio shows, and what that does to posts and drafts.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as fc from 'fast-check'
import { empty, platforms, settle } from '../src/compose/draft.ts'
import {
  aim,
  amend,
  askFor,
  beyond,
  covers,
  has,
  keyOf,
  offer,
  parseScope,
  showsDraft,
  showsJob,
  tidy,
  toggle,
} from '../src/studio/scope.ts'

const holds = (...args) => fc.assert(fc.property(...args))

const account = (provider, id) => ({ provider, id, external: 'x-' + id })
const ig = account('instagram', 'ig')
const [a, b] = ['a', 'b'].map((id) => account('youtube', id))
const all = [ig, a, b]
const only = (...list) => list.map(keyOf)
const pick = ({ provider, id }, custom = null) => ({ provider, id, custom })
const draft = (rest) => ({ ...empty, ...rest })

test('what was chosen is only remembered for the same person', () => {
  const raw = (scope, user = 'me') => JSON.stringify({ user, scope })
  assert.deepEqual(parseScope(raw(only(a)), 'me'), ['youtube:a'])
  assert.deepEqual(parseScope(raw([]), 'me'), [])
  assert.equal(parseScope(raw(only(a), 'other'), 'me'), undefined)
  // Nothing there, not JSON, or written by something else.
  for (const bad of [null, '{', '"x"', '{}', raw('youtube'), raw(null)])
    assert.equal(parseScope(bad, 'me'), undefined, String(bad))
  assert.deepEqual(parseScope(raw(['tiktok:a', 7, 'youtube']), 'me'), ['youtube'])
})

test('accounts that are gone leave, and nothing left means all', () => {
  assert.deepEqual(tidy(only(ig, a), [a, b]), ['youtube:a'])
  assert.deepEqual(tidy(only(ig), [a, b]), [])
  assert.deepEqual(tidy(['instagram'], [a, b]), [])
  // A whole platform stays one, also with a single account left.
  assert.deepEqual(tidy(['youtube'], [ig, a]), ['youtube'])
  // With only YouTube connected, all of YouTube is everything.
  assert.deepEqual(tidy(['youtube'], [a, b]), [])
  assert.deepEqual(tidy(only(a), [a]), [])
  assert.deepEqual(tidy(only(a), []), [])
})

test('ticking adds an account and unticking takes it out', () => {
  assert.deepEqual(toggle(only(a), ig, all), only(ig, a))
  assert.deepEqual(toggle(only(ig, a), a, all), only(ig))
  // From all of them, it's all but one.
  assert.deepEqual(toggle([], b, all), only(ig, a))
  assert.deepEqual(toggle([], ig, all), ['youtube'])
  assert.deepEqual(toggle(only(a), b, all), ['youtube'])
  assert.deepEqual(toggle(['youtube'], b, all), only(a))
  assert.deepEqual(toggle(only(ig, a), b, all), [])
  // The last one stays.
  assert.deepEqual(toggle(only(a), a, all), only(a))
})

const accounts = fc.uniqueArray(
  fc.record({ provider: fc.constantFrom(...platforms), id: fc.uuid() }),
  { selector: (x) => x.id, minLength: 1, maxLength: 7 },
).map((list) => list.map((x) => account(x.provider, x.id)))
test('however it is toggled, exactly the ticked accounts show', () =>
  holds(accounts, fc.array(fc.nat(), { maxLength: 20 }), (list, clicks) => {
    let scope = []
    const ticked = new Set(list.map((x) => x.id))
    for (const n of clicks) {
      const x = list[n % list.length]
      scope = toggle(scope, x, list)
      if (!ticked.delete(x.id)) ticked.add(x.id)
      if (!ticked.size) ticked.add(x.id)
      for (const y of list) assert.equal(has(scope, y), ticked.has(y.id))
      for (const p of platforms)
        assert.equal(
          covers(scope, p),
          !scope.length || list.some((y) => y.provider === p && ticked.has(y.id)),
        )
      assert.equal(scope.length === 0, ticked.size === list.length)
      assert.deepEqual(tidy(scope, list), scope)
    }
  }))

test('posts show with their account, and orphans with their platform', () => {
  const job = (x) => ({ provider: x.provider, external: x.external })
  const gone = { provider: 'youtube', external: '' }
  assert.ok(showsJob([], gone, all))
  assert.ok(showsJob(['youtube'], gone, all))
  assert.ok(!showsJob(only(a), gone, all))
  assert.ok(showsJob(only(a), job(a), all))
  assert.ok(!showsJob(only(a), job(b), all))
  // The same ID on another platform is another account.
  assert.ok(!showsJob(only(a), { provider: 'instagram', external: a.external }, all))
  // Until the accounts are known, nobody can tell.
  assert.ok(!showsJob(only(a), job(a)))
})

test('drafts show with the accounts they go to, or still could', () => {
  const both = draft({ channels: [pick(ig), pick(a)] })
  assert.ok(showsDraft([], both))
  assert.ok(showsDraft(only(ig), both))
  assert.ok(showsDraft(only(a), both))
  assert.ok(!showsDraft(only(b), both))
  assert.ok(showsDraft(['youtube'], both))
  // A platform that's off doesn't count, whatever was chosen for it.
  assert.ok(!showsDraft(only(a), { ...both, youtube: false }))
  // Nothing chosen yet, as in drafts from before there were several.
  assert.ok(showsDraft(only(b), draft({ channels: [pick(ig)] })))
  assert.ok(showsDraft(only(b), draft({ channels: undefined })))
  assert.deepEqual(beyond(only(a), both, all), [ig])
  assert.deepEqual(beyond(only(a), { ...both, instagram: false }, all), [])
  assert.deepEqual(beyond([], both, all), [])
  // The only Instagram account is meant without being named.
  assert.deepEqual(beyond(only(a), draft({ channels: undefined }), all), [ig])
})

test('a new post goes to what is shown', () => {
  assert.equal(aim(empty, [], all), empty)
  const goes = (d) => [d.instagram, d.youtube, d.channels.map((c) => c.id)]
  assert.deepEqual(goes(aim(empty, only(a), all)), [false, true, ['a']])
  assert.deepEqual(goes(aim(empty, only(ig, a), all)), [true, true, ['ig', 'a']])
  // Several of one platform still have to be chosen.
  assert.deepEqual(goes(aim(empty, ['youtube'], all)), [false, true, []])
  // The platform is known before the accounts are.
  assert.deepEqual(goes(aim(empty, only(a))), [false, true, []])
  // Another choice moves it along, but not away from text of its own.
  const moved = aim(aim(empty, only(a), all), only(b), all)
  assert.deepEqual(goes(moved), [false, true, ['b']])
  const own = draft({ channels: [pick(ig, { caption: 'Mine' }), pick(a)] })
  assert.deepEqual(goes(aim(own, only(b), all)), [true, true, ['ig', 'b']])
  assert.deepEqual(
    goes(aim({ ...own, instagram: false }, only(b), all)),
    [false, true, ['ig', 'b']],
  )
  // Off stays off, even when that leaves nothing on.
  const off = draft({ instagram: false })
  assert.deepEqual(goes(aim(off, only(ig, a), all)), [false, true, ['ig', 'a']])
  assert.deepEqual(goes(aim(off, only(ig), all)), [false, false, ['ig']])
  // Beside text for another account, the one shown can be left out.
  const other = draft({ channels: [pick(a, { title: 'Its own' })] })
  assert.deepEqual(goes(aim(other, only(b), all)), [false, true, ['a']])
})
test('a change to what is shown leaves the rest as it was chosen', () => {
  const change = (d, scope, next) => amend(d, aim(d, scope, all), next)
  const chosen = draft({ instagram: false, channels: [pick(ig), pick(a), pick(b)] })
  const titled = change(chosen, only(a), { title: 'New' })
  assert.deepEqual(titled, { ...chosen, title: 'New' })
  // Going somewhere only because it's shown isn't a choice.
  assert.deepEqual(change(empty, only(a), { title: 'New' }), draft({ title: 'New' }))
  const some = tidy([keyOf(ig), 'youtube'], [...all, account('instagram', 'c')])
  assert.deepEqual(change(empty, some, { channels: [pick(ig), pick(a)] }).channels, [pick(a)])
  // With text of its own, it is.
  const own = pick(a, { title: 'Mine' })
  assert.deepEqual(change(empty, only(a), { channels: [own] }).channels, [own])
  // Unticked is unticked, and those out of sight stay.
  assert.deepEqual(change(chosen, ['youtube'], { channels: [pick(b)] }).channels, [
    pick(ig),
    pick(b),
  ])
})
test('switched off and picked stay that way, through any looks and changes', () =>
  holds(
    accounts,
    fc.array(fc.tuple(fc.nat(), fc.boolean(), fc.boolean())),
    fc.subarray(platforms),
    (list, steps, off) => {
      let d = draft(Object.fromEntries(off.map((p) => [p, false])))
      let scope = []
      const chosen = new Map()
      for (const [n, look, custom] of steps) {
        const x = list[n % list.length]
        const seen = aim(d, scope, list)
        for (const p of off) assert.equal(seen[p], false)
        if (look) scope = toggle(scope, x, list)
        else if (has(scope, x)) {
          // Ticks it or unticks it, as the composer does.
          const on = chosen.has(x.id)
          const rest = seen.channels.filter((c) => c.id !== x.id)
          const c = pick(x, custom ? { title: 'Own' } : null)
          // The only one shown has no box to tick.
          if (!on && seen.channels.length > rest.length && !custom) continue
          d = amend(d, seen, { channels: on ? rest : [...rest, c] })
          if (on) chosen.delete(x.id)
          else chosen.set(x.id, c)
        }
        assert.deepEqual(new Map(d.channels.map((c) => [c.id, c])), chosen)
      }
    },
  ))
test('a new post never goes to a hidden account without text of its own', () =>
  holds(accounts, fc.array(fc.nat()), fc.array(fc.nat()), (list, ticks, chosen) => {
    let scope = []
    for (const n of ticks) scope = toggle(scope, list[n % list.length], list)
    if (!scope.length) return
    const channels = [...new Set(chosen.map((n) => list[n % list.length]))].map(
      (x, i) => pick(x, i % 3 ? null : { caption: 'Own' }),
    )
    const next = aim(draft({ channels }), scope, list)
    const sent = settle(next, offer(scope, list, [next], []))
    for (const x of beyond(scope, sent, list))
      assert.ok(channels.find((c) => c.id === x.id)?.custom)
    // Nor does text get lost on the way.
    for (const c of channels.filter((c) => c.custom))
      assert.ok(sent.channels.some((x) => x.id === c.id && x.custom))
    // It stays put once it's there.
    assert.deepEqual(aim(next, scope, list), next)
  }))

test('the composer offers what is shown and where a post already goes', () => {
  const ids = (...rest) => offer(...rest).map((x) => x.id)
  const both = draft({ channels: [pick(ig), pick(a)] })
  assert.deepEqual(ids([], all, [both], []), ['ig', 'a', 'b'])
  assert.deepEqual(ids(only(a), all, [aim(empty, only(a), all)], []), ['a'])
  assert.deepEqual(ids(only(b), all, [both], []), ['ig', 'a', 'b'])
  assert.deepEqual(ids(only(a), all, [{ ...both, instagram: false }], []), ['a'])
  // One that was just unticked can be ticked again.
  assert.deepEqual(
    ids(only(a), all, [draft({ instagram: false, channels: [] }), both], []),
    ['ig', 'a'],
  )
  // It went there before, which matters before sending it again.
  const sent = [{ provider: 'youtube', external: b.external }]
  assert.deepEqual(ids(only(ig), all, [draft({ youtube: false })], sent), ['ig', 'b'])
  // On Instagram, but it doesn't say where.
  assert.deepEqual(ids(only(a), all, [draft({ channels: [pick(a)] })], []), ['ig', 'a'])
})

test('the API is asked for accounts and platforms by their own names', () => {
  assert.equal(askFor([]), '')
  assert.equal(askFor(['instagram', 'youtube:a']), 'in=instagram,a')
})
