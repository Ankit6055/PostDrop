// From a plan of the assistant to a draft and what the API is asked for.
import test from 'node:test'
import assert from 'node:assert/strict'
import { draft } from '../../api/src/media/media.ts'
import { canceled, changesFor, lacking, preferences, rowsOf, toDraft, wordsOf } from '../src/assistant/plan.ts'
import { refuseFile } from '../src/shared/video-file.ts'

const ids = [1, 2, 3].map((n) => `${n}`.repeat(8) + '-1111-4111-8111-111111111111')
const accounts = [
  { id: ids[0], provider: 'instagram', external: 'i', label: '@me' },
  { id: ids[1], provider: 'youtube', external: 'y', label: 'Me' },
]
const at = '2999-01-02T22:00'
const due = new Date(at).getTime()
const make = (rest) => ({
  destinations: [{ account: ids[0], at }, { account: ids[1], at: null }],
  caption: 'Chai',
  title: 'Chai',
  description: '',
  tags: ['chai'],
  visibility: 'public',
  kids: false,
  ai: true,
  paid: false,
  collaborators: ['friend'],
  ...rest,
})
const job = (provider, status, rest) => ({
  id: provider,
  provider,
  external: provider[0],
  label: provider,
  status,
  due,
  version: 1,
  ...rest,
})
const changes = (plan, jobs, unsaved) =>
  changesFor(rowsOf(plan, accounts, jobs), accounts, jobs, unsaved).map((c) => c.kind)

test('a plan becomes a draft the API takes, with its options', () => {
  const d = toDraft(make(), accounts, ids[2])
  assert.deepEqual(draft.parse(d), d)
  assert.deepEqual([d.instagram, d.youtube, d.privacy, d.audience], [true, true, 'public', 'general'])
  assert.deepEqual([d.reel.ai, d.reel.collaborators, d.short.ai, d.short.tags], [true, ['friend'], true, ['chai']])
  const only = toDraft(make({ destinations: [{ account: ids[1], at }], kids: true, visibility: null }), accounts, ids[2])
  assert.deepEqual([only.instagram, only.audience, only.privacy], [false, 'kids', ''])
  assert.equal(toDraft(make({ kids: null }), accounts, ids[2]).audience, '')
})
test('it says what is missing before anything is sent', () => {
  const ask = (plan, jobs = [], problems = {}, now = 0) =>
    lacking(plan, rowsOf(plan, accounts, jobs), problems, now)
  assert.equal(ask(make()), '')
  assert.match(ask(make({ title: ' ', visibility: null, kids: null })), /a title, the visibility, and the audience/)
  // What YouTube would refuse, after Instagram already took its post.
  assert.match(ask(make({ title: 'I <3 chai' })), /Remove </)
  assert.match(ask(make({ description: 'é'.repeat(2501) })), /Shorten/)
  assert.match(ask(make(), [job('instagram', 'failed')], {}, due), /still ahead/)
  assert.match(ask(make({ caption: '#a '.repeat(31) })), /30 hashtags/)
  assert.equal(ask(make(), [], { youtube: 'Too long' }), 'Too long')
  assert.match(ask(make(), [], {}, due), /still ahead/)
  // One that is scheduled for that time may just be starting.
  assert.equal(ask(make(), [job('instagram', 'scheduled')], {}, due), '')
  // Instagram needs none of what YouTube does.
  assert.equal(ask(make({ destinations: [{ account: ids[0], at }], title: '' })), '')
})
test('a time that clocks skip is refused, and those around it are not', (t) => {
  const zone = process.env.TZ
  process.env.TZ = 'America/New_York'
  t.after(() => {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })
  const ask = (at) => {
    const plan = make({ destinations: [{ account: ids[0], at }] })
    return lacking(plan, rowsOf(plan, accounts, []), {}, 0)
  }
  assert.match(ask('2027-03-14T02:30'), /doesn’t exist/)
  for (const at of ['2027-03-14T01:59', '2027-03-14T03:00', '2027-11-07T01:30']) assert.equal(ask(at), '')
})
test('only what differs from what was sent is asked for', () => {
  const both = make({ destinations: [{ account: ids[0], at }, { account: ids[1], at }] })
  assert.deepEqual(changes(both, []), ['post', 'post'])
  const sent = [job('instagram', 'scheduled'), job('youtube', 'scheduled')]
  assert.deepEqual(changes(both, sent), [])
  assert.deepEqual(changes(both, sent, true), ['edit', 'edit'])
  assert.deepEqual(changes(both, [job('instagram', 'scheduled', { outdated: true }), sent[1]]), ['edit'])
  assert.deepEqual(changes(both, [job('instagram', 'scheduled', { due: due + 1 }), sent[1]]), ['edit'])
  assert.deepEqual(changes(both, [job('instagram', 'failed'), job('youtube', 'canceled')]), ['retry', 'retry'])
  // What's out, or on its way, stays as it is.
  for (const status of ['uploading', 'processing', 'published', 'attention'])
    assert.deepEqual(changes(both, [job('instagram', status), sent[1]], false), [])
  const one = make({ destinations: [{ account: ids[1], at }] })
  assert.deepEqual(changes(one, sent), ['cancel'])
  // An account that isn't known here is left alone.
  assert.deepEqual(changes(one, [job('instagram', 'scheduled', { external: 'gone' }), sent[1]]), [])
})
test('a post canceled elsewhere is told from one that is asked for again', () => {
  const rows = rowsOf(make(), accounts, [job('instagram', 'canceled'), job('youtube', 'scheduled')])
  assert.deepEqual(canceled(rows, ids).map((r) => r.account.id), [ids[0]])
  assert.deepEqual(canceled(rows, [ids[1]]), [])
})
test('only the words of a conversation go back', () => {
  const messages = [
    { id: '0', role: 'system', parts: [{ type: 'text', text: 'no' }] },
    { id: '1', role: 'user', parts: [{ type: 'text', text: 'Post it' }] },
    {
      id: '2',
      role: 'assistant',
      parts: [
        { type: 'step-start' },
        { type: 'tool-save_memory', state: 'output-available', output: { text: 'AI' } },
        { type: 'tool-plan_post', state: 'output-error' },
        { type: 'tool-plan_post', state: 'output-available', output: { plan: make(), note: 'No LinkedIn.' } },
      ],
    },
    { id: '3', role: 'assistant', parts: [] },
  ]
  assert.deepEqual(wordsOf(messages), [
    { role: 'user', text: 'Post it' },
    { role: 'assistant', text: '(Saved: AI)\n(Showed a plan.) No LinkedIn.' },
  ])
  const long = Array.from({ length: 30 }, () => messages[1])
  assert.equal(wordsOf(long).length, 20)
})
test('what was chosen by hand can be said as a preference', () => {
  const say = (plan, ...chosen) => preferences(plan, new Set(chosen)).join(' | ')
  assert.equal(say(make()), '')
  assert.equal(
    say(make(), 'visibility', 'kids', 'ai'),
    'YouTube videos are public. | YouTube videos are not made for kids. | Always label videos as made with AI.',
  )
  assert.equal(say(make({ kids: true, ai: false }), 'kids', 'ai'), 'YouTube videos are made for kids. | Don’t label videos as made with AI.')
  assert.equal(say(make({ visibility: null, kids: null }), 'visibility', 'kids'), '')
})
test('a file that can’t be a post is refused at once', () => {
  const file = (name, type, size = 1) => ({ name, type, size })
  assert.equal(refuseFile(file('a.mp4', 'video/mp4')), undefined)
  assert.equal(refuseFile(file('a.MOV', '')), undefined)
  assert.match(refuseFile(file('a.png', 'image/png')), /MP4 or MOV/)
  assert.match(refuseFile(file('a.mp4', 'video/mp4', 0)), /empty/)
  assert.match(refuseFile(file('a.mp4', 'video/mp4', 5 * 1024 ** 3)), /4 GB/)
})
